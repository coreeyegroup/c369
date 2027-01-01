/**
 * Awards, adjustments, corrections, month closing and the Member's earnings (0.28.0, DEC-39, build plan Phase 5).
 * - A sale is calculated when its eligibility (DEC-34) becomes eligible, once per eligibility row, one at a time under a
 *   lock. The calculation and its facts are kept; what each Member gets is written as append-only entries.
 * - When the sale changes later (refund, cancellation, lost chargeback, corrected credit) it is worked out again with
 *   the same plan, line and limits, and only the difference is written, in the current month. Totals never go below zero.
 * - A hold changes nothing already awarded; it stops payment, which is Phase 6.
 * - Corrections by a person and month closing each need two people, neither being the Member concerned.
 * Must never: award without an eligible, credited sale; change or delete an entry; use a draft plan or a preview; or
 *   pay, queue or promise a payment. Entries from test payments are marked and can never be payable.
 * Consumers: CommissionController, the sweep timer.
 */
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { PlanConfigSchema, depthWords, describePlan, type AdjustmentRow, type CalculationTrace, type EarningEntry, type EarningsDesk, type MemberEarnings, type MemberTerms, type MonthRow, type PlanResult } from '@c369/contracts';
import { CatalogService } from '../catalog/catalog.service';
import { audit } from '../common/audit';
import { CONFIG, type Config } from '../config';
import { DatabaseService } from '../db/database.service';
import type { Principal, RequestMeta } from '../identity/identity.service';
import { inr, totalsOf } from '../payments/books';
import { todayIst } from '../payments/money';
import { AttributionService } from '../programme/attribution.service';
import { findMember, loadProgrammeSettings } from '../programme/programme.common';
import { gatherFacts, inputFor, resolvePlan, type Facts } from './commission.facts';
import { COMMISSION_RULE, calculatePlan } from './engine';

/** One writer at a time, so monthly limits and sums are exact. */
export const COMMISSION_LOCK = `SELECT pg_advisory_xact_lock(hashtextextended('c369.commission', 0))`;
const thisMonth = () => todayIst().slice(0, 7);
const ELIG = `JOIN LATERAL (SELECT * FROM attribution_eligibility x WHERE x.booking_id = bc.booking_id ORDER BY x.id DESC LIMIT 1) e ON true`;
const DUE = `SELECT bc.booking_id, e.at, e.id FROM booking_commission bc ${ELIG}
  LEFT JOIN LATERAL (SELECT * FROM commission_calculation x WHERE x.booking_id = bc.booking_id ORDER BY x.id DESC LIMIT 1) k ON true
  WHERE bc.outcome = 'plan' AND ((k.id IS NULL AND e.state = 'eligible') OR (k.id IS NOT NULL AND e.id > k.eligibility_id AND e.state <> 'held'))`;

@Injectable()
export class CommissionService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(AttributionService) private readonly attribution: AttributionService,
    @Inject(CatalogService) private readonly catalog: CatalogService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.sweep().catch((e) => console.error(JSON.stringify({ level: 'error', msg: 'commission sweep failed', error: (e as Error).message }))), this.cfg.payments.sweepSeconds * 1000);
    this.timer.unref();
  }
  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /* ---------- Calculating ---------- */

  /** Calculates every sale whose eligibility changed since it was last worked out; returns how many were. */
  async sweep(page = 1000): Promise<number> {
    let n = 0;
    // Page by page through all of them: sales that wait (no costs yet) stay due and must not hold up the ones behind them.
    for (let after = '0', more = true; more; ) {
      const { rows } = await this.db.pool.query(`${DUE} AND e.id > $1 ORDER BY e.id LIMIT $2`, [after, page]);
      for (const r of rows) {
        try {
          if (await this.db.tx((c) => CommissionService.calculate(c, r.booking_id))) n++;
        } catch (e) {
          // One sale that cannot be worked out must not stop the others; it is tried again and stays in the log.
          console.error(JSON.stringify({ level: 'error', msg: 'commission calculation failed', booking: r.booking_id, error: (e as Error).message }));
        }
      }
      more = rows.length === page;
      if (more) after = rows[rows.length - 1].id;
    }
    return n;
  }

  private static async calculate(c: PoolClient, bookingId: string): Promise<boolean> {
    await c.query(COMMISSION_LOCK);
    const due = await c.query(`SELECT 1 FROM (${DUE}) d WHERE d.booking_id = $1`, [bookingId]); // again, now alone
    if (!due.rowCount) return false;
    const { rows } = await c.query(
      `SELECT bc.version_id, v.config, v.plan_id, e.id AS eligibility_id, e.state, e.reason, e.basis, e.member_id, e.attribution_version,
              EXISTS (SELECT 1 FROM payment p WHERE p.booking_id = bc.booking_id AND p.status = 'captured' AND p.provider = 'sandbox') AS test
         FROM booking_commission bc JOIN commission_plan_version v ON v.id = bc.version_id ${ELIG} WHERE bc.booking_id = $1`,
      [bookingId],
    );
    const b = rows[0];
    const month = thisMonth();
    const config = PlanConfigSchema.parse(b.config);

    const old = await c.query(`SELECT facts FROM commission_calculation WHERE booking_id = $1 AND attribution_version = $2 AND facts ? 'members' ORDER BY id LIMIT 1`, [bookingId, b.attribution_version]);
    let facts: Facts | null = old.rows[0]?.facts ?? null;
    const counts = b.member_id && b.state !== 'not_eligible' && (facts || b.state === 'eligible');
    if (counts && !facts) {
      facts = await gatherFacts(c, bookingId, b.member_id, config, b.plan_id, await loadProgrammeSettings(c), month);
      if (!facts) return false; // no approved costs yet: listed for the team, tried again once they are approved
    }
    const input = counts ? await inputFor(c, bookingId, facts!, Number(b.basis)) : null;
    const result: PlanResult = input ? calculatePlan(config, input) : { contribution: 0, budget: 0, total: 0, companyKeeps: 0, lines: [], note: b.reason };

    const calc = await c.query(
      `INSERT INTO commission_calculation (booking_id, version_id, eligibility_id, attribution_version, member_id, month, facts, result, contribution, rule, test) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [bookingId, b.version_id, b.eligibility_id, b.attribution_version, b.member_id, month, JSON.stringify(facts && counts ? facts : {}), JSON.stringify(result), result.contribution, COMMISSION_RULE, b.test],
    );
    const calcId = calc.rows[0].id;

    // Write only the difference between what the plan gives now and what was written before.
    type Key = { component: string; slot: number; member: string };
    const name = (k: Key) => `${k.component}|${k.slot}|${k.member}`;
    const posted = await c.query(`SELECT component, slot, member_id AS member, sum(amount) AS n FROM commission_entry WHERE booking_id = $1 GROUP BY 1, 2, 3`, [bookingId]);
    const before = new Map(posted.rows.map((r) => [name(r), { ...(r as Key), n: Number(r.n) }]));
    const target = new Map(result.lines.filter((l) => l.paid > 0).map((l) => [name({ component: l.component, slot: l.slot, member: l.memberId! }), { component: l.component, slot: l.slot, member: l.memberId!, n: l.paid, rule: l.rule }]));
    const moved = [...before.values()].some((x) => x.component === 'depth' && x.slot === 0 && x.n !== 0 && x.member !== b.member_id);
    const why = !counts ? b.reason : moved ? 'The sale was credited to another Member' : `Worked out again on ${inr(Number(b.basis))} kept from the sale`;
    const write = (k: Key, amount: number, kind: string, reason: string) =>
      c.query(`INSERT INTO commission_entry (booking_id, calculation_id, member_id, kind, component, slot, amount, month, reason, test) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`, [bookingId, calcId, k.member, kind, k.component, k.slot, amount, month, reason, b.test]);
    const sums = new Map<string, number>();
    for (const key of new Set([...target.keys(), ...[...before.keys()].filter((k) => !k.startsWith('manual|'))])) {
      const t = target.get(key);
      const p = before.get(key);
      const delta = (t?.n ?? 0) - (p?.n ?? 0);
      const k = (t ?? p)!;
      sums.set(k.member, (sums.get(k.member) ?? 0) + (t?.n ?? 0));
      if (delta) await write(k, delta, p ? 'adjustment' : 'award', p ? why : t!.rule);
    }
    // Corrections by a person go with the sale they were made on: gone when the sale no longer counts or the Member has no
    // part in it any more, never leaving a Member below zero, and all together within what the budget leaves.
    const party = new Set(counts ? [b.member_id, ...result.lines.map((l) => l.memberId)] : []);
    const manual = [...before.values()].filter((x) => x.component === 'manual' && x.n !== 0).map((m) => ({ m, keep: party.has(m.member) ? Math.max(m.n, -(sums.get(m.member) ?? 0)) : 0 }));
    const given = manual.reduce((x, { keep }) => x + Math.max(0, keep), 0);
    const room = Math.max(0, result.budget - result.total - manual.reduce((x, { keep }) => x + Math.min(0, keep), 0));
    for (const { m, keep } of manual) {
      const now = keep > 0 && given > room ? Number((BigInt(keep) * BigInt(room)) / BigInt(given)) : keep;
      if (now !== m.n) await write(m, now - m.n, 'adjustment', why);
    }
    await audit(c, { actorType: 'system', action: 'commission.calculated', entityType: 'booking', entityId: bookingId, details: { calculation: Number(calcId), total: result.total, state: b.state, rule: COMMISSION_RULE } });
    return true;
  }

  private async refresh(memberId?: string): Promise<void> {
    await this.attribution.refreshAll(memberId);
    await this.sweep();
  }

  /* ---------- Staff: earnings ---------- */

  async desk(month: string): Promise<EarningsDesk> {
    await this.refresh();
    const q = this.db.pool;
    const sums = await q.query(
      `SELECT month, sum(amount) AS total, coalesce(sum(amount) FILTER (WHERE kind = 'award'), 0) AS awards, coalesce(sum(amount) FILTER (WHERE test), 0) AS test, count(DISTINCT member_id)::int AS members FROM commission_entry GROUP BY month ORDER BY month DESC`,
    );
    const closes = await q.query(
      `SELECT c.*, r.display_name AS requested_name, d.display_name AS decided_name FROM commission_month_close c JOIN app_user r ON r.id = c.requested_by LEFT JOIN app_user d ON d.id = c.decided_by WHERE c.status IN ('requested', 'closed')`,
    );
    const now = thisMonth();
    const months: MonthRow[] = sums.rows.map((r) => {
      const k = closes.rows.find((x) => x.month === r.month);
      return {
        month: r.month, awards: Number(r.awards), adjustments: Number(r.total) - Number(r.awards), total: Number(r.total), test: Number(r.test), members: r.members, over: r.month < now,
        close: k ? { id: k.id, status: k.status, requestedBy: k.requested_name, requestedById: k.requested_by, decidedBy: k.decided_name ?? null } : null,
      };
    });
    const entries = await q.query(
      `SELECT e.*, u.display_name, u.member_code, b.reference, v.title FROM commission_entry e JOIN app_user u ON u.id = e.member_id JOIN booking b ON b.id = e.booking_id JOIN tour_version v ON v.id = b.version_id
        WHERE e.month = $1 ORDER BY e.id DESC LIMIT 500`,
      [/^\d{4}-\d{2}$/.test(month) ? month : (months[0]?.month ?? now)],
    );
    const attention = await q.query(
      `SELECT bc.booking_id, b.reference, v.title, bc.outcome FROM booking_commission bc ${ELIG} JOIN booking b ON b.id = bc.booking_id JOIN tour_version v ON v.id = b.version_id
        WHERE e.state = 'eligible' AND NOT EXISTS (SELECT 1 FROM commission_calculation k WHERE k.booking_id = bc.booking_id) AND bc.outcome IN ('plan', 'review') ORDER BY e.at LIMIT 200`,
    );
    const adj = await q.query(
      `SELECT a.*, u.display_name, u.member_code, b.reference, r.display_name AS requested_name FROM commission_adjustment a JOIN app_user u ON u.id = a.member_id JOIN booking b ON b.id = a.booking_id JOIN app_user r ON r.id = a.requested_by
        ORDER BY (a.status = 'requested') DESC, a.requested_at DESC LIMIT 100`,
    );
    return {
      months,
      entries: entries.rows.map((r): EarningEntry => ({
        id: String(r.id), at: r.at.toISOString(), month: r.month, kind: r.kind, member: r.display_name, memberCode: r.member_code, bookingId: r.booking_id, reference: r.reference, tourTitle: r.title,
        component: r.component, slot: r.slot, amount: Number(r.amount), reason: r.reason, test: r.test,
      })),
      adjustments: adj.rows.map((r): AdjustmentRow => ({
        id: r.id, reference: r.reference, member: r.display_name, memberCode: r.member_code, amount: Number(r.amount), reason: r.reason, status: r.status, requestedBy: r.requested_name, requestedById: r.requested_by,
        requestedAt: r.requested_at.toISOString(), decisionNote: r.decision_note,
      })),
      attention: attention.rows.map((r) => ({
        bookingId: r.booking_id, reference: r.reference, tourTitle: r.title, why: r.outcome === 'plan' ? 'The tour has no approved costs, so what the company keeps is unknown' : 'More than one plan applied when it was booked, so none was used',
      })),
    };
  }

  /** Every calculation of one booking, newest first, with names instead of ids. */
  async trace(bookingId: string): Promise<CalculationTrace[]> {
    const { rows } = await this.db.pool.query(
      `SELECT k.*, p.name, v.version_no, e.state FROM commission_calculation k JOIN commission_plan_version v ON v.id = k.version_id JOIN commission_plan p ON p.id = v.plan_id JOIN attribution_eligibility e ON e.id = k.eligibility_id
        WHERE k.booking_id = $1 ORDER BY k.id DESC`,
      [bookingId],
    );
    const names = await memberNames(this.db.pool, rows.flatMap((r) => r.result.lines.map((l: { memberId: string | null }) => l.memberId)));
    return rows.map((r) => ({
      at: r.at.toISOString(), planLabel: `${r.name}, version ${r.version_no}`, attributionVersion: r.attribution_version, state: r.state, test: r.test,
      result: withNames(r.result, names),
    }));
  }

  /* ---------- Staff: corrections ---------- */

  /** What can still be given (the rest of the booking budget) and taken back (what the Member has) on one booking. */
  private static async room(c: PoolClient, bookingId: string, memberId: string): Promise<{ give: number; take: number }> {
    const last = await c.query(`SELECT result FROM commission_calculation WHERE booking_id = $1 ORDER BY id DESC LIMIT 1`, [bookingId]);
    const sum = await c.query(`SELECT coalesce(sum(amount), 0) AS total, coalesce(sum(amount) FILTER (WHERE member_id = $2), 0) AS mine FROM commission_entry WHERE booking_id = $1`, [bookingId, memberId]);
    return { give: Math.max(0, Number(last.rows[0]?.result.budget ?? 0) - Number(sum.rows[0].total)), take: Number(sum.rows[0].mine) };
  }
  private static fits(amount: number, room: { give: number; take: number }): void {
    if (amount > room.give) throw new BadRequestException(`Only ${inr(room.give)} of this booking's award budget is left.`);
    if (-amount > room.take) throw new BadRequestException(`The Member has ${inr(room.take)} from this booking; you cannot take back more.`);
  }

  async requestAdjustment(by: Principal, input: { bookingReference: string; memberCode: string; amount: number; reason: string }, meta: RequestMeta): Promise<string> {
    return this.db.tx(async (c) => {
      const b = (await c.query(`SELECT b.id FROM booking b JOIN booking_commission bc ON bc.booking_id = b.id WHERE b.reference = $1`, [input.bookingReference])).rows[0];
      if (!b) throw new NotFoundException('No booking with a commission record has that reference.');
      const m = await findMember(c, input.memberCode, true);
      if (!m) throw new NotFoundException('No Member has that Member ID.');
      if (m.id === by.id) throw new ForbiddenException('You cannot correct your own earnings.');
      const party = await c.query(
        `SELECT 1 FROM commission_calculation k WHERE k.booking_id = $1 AND (k.member_id = $2 OR EXISTS (SELECT 1 FROM jsonb_array_elements(k.result -> 'lines') l WHERE l ->> 'memberId' = $2::text))`,
        [b.id, m.id],
      );
      if (!party.rowCount) throw new BadRequestException('That Member has no part in this sale. Correct the credit on the Members desk first.');
      CommissionService.fits(input.amount, await CommissionService.room(c, b.id, m.id));
      const { rows } = await c.query('INSERT INTO commission_adjustment (booking_id, member_id, amount, reason, requested_by) VALUES ($1, $2, $3, $4, $5) RETURNING id', [b.id, m.id, input.amount, input.reason, by.id]);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'commission.adjustment_requested', entityType: 'booking', entityId: b.id, requestId: meta.requestId, reason: input.reason, details: { member: m.id, amount: input.amount } });
      return rows[0].id as string;
    });
  }

  async decideAdjustment(by: Principal, id: string, approve: boolean, note: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      await c.query(COMMISSION_LOCK);
      const a = (await c.query('SELECT * FROM commission_adjustment WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!a) throw new NotFoundException('Correction not found.');
      if (a.status !== 'requested') throw new ConflictException('This correction is already decided.');
      if (a.requested_by === by.id || a.member_id === by.id) throw new ForbiddenException('Someone other than the person who asked, and other than the Member, must decide.');
      if (approve) CommissionService.fits(Number(a.amount), await CommissionService.room(c, a.booking_id, a.member_id));
      await c.query(`UPDATE commission_adjustment SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4 WHERE id = $1`, [id, approve ? 'approved' : 'rejected', by.id, note]);
      if (approve)
        await c.query(
          `INSERT INTO commission_entry (booking_id, adjustment_id, member_id, kind, component, slot, amount, month, reason, test)
           VALUES ($1, $2, $3, 'manual', 'manual', 0, $4, $5, $6, coalesce((SELECT test FROM commission_calculation WHERE booking_id = $1 ORDER BY id DESC LIMIT 1), false))`,
          [a.booking_id, id, a.member_id, a.amount, thisMonth(), a.reason],
        );
      await audit(c, { actorType: 'user', actorId: by.id, action: approve ? 'commission.adjustment_approved' : 'commission.adjustment_rejected', entityType: 'booking', entityId: a.booking_id, requestId: meta.requestId, reason: note, details: { adjustment: id, member: a.member_id, amount: Number(a.amount) } });
    });
  }

  /* ---------- Staff: closing a month ---------- */

  private static async totals(c: PoolClient, month: string): Promise<{ total: number; members: Record<string, number> }> {
    const { rows } = await c.query(`SELECT member_id, sum(amount) AS n FROM commission_entry WHERE month = $1 GROUP BY member_id ORDER BY member_id`, [month]);
    return { total: rows.reduce((n, r) => n + Number(r.n), 0), members: Object.fromEntries(rows.map((r) => [r.member_id, Number(r.n)])) };
  }

  async requestClose(by: Principal, month: string, meta: RequestMeta): Promise<string> {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException('Name a month like 2027-01.');
    if (month >= thisMonth()) throw new BadRequestException('A month can be closed once it is over.');
    return this.db.tx(async (c) => {
      const totals = await CommissionService.totals(c, month);
      if (!Object.keys(totals.members).length) throw new BadRequestException('Nothing was recorded in that month.');
      const { rows } = await c.query(`INSERT INTO commission_month_close (month, totals, requested_by) VALUES ($1, $2, $3) ON CONFLICT (month) WHERE status IN ('requested', 'closed') DO NOTHING RETURNING id`, [month, JSON.stringify(totals), by.id]);
      if (!rows[0]) throw new ConflictException('This month is already closed or waiting to be closed.');
      await audit(c, { actorType: 'user', actorId: by.id, action: 'commission.close_requested', entityType: 'commission_month', entityId: month, requestId: meta.requestId, details: { total: totals.total } });
      return rows[0].id as string;
    });
  }

  async decideClose(by: Principal, id: string, approve: boolean, note: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const k = (await c.query('SELECT * FROM commission_month_close WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!k) throw new NotFoundException('Not found.');
      if (k.status !== 'requested') throw new ConflictException('This is already decided.');
      if (k.requested_by === by.id) throw new ForbiddenException('Someone other than the person who asked must close the month.');
      if (approve && (await CommissionService.totals(c, k.month)).total !== k.totals.total) throw new ConflictException('The totals changed since closing was asked. Ask again.');
      await c.query(`UPDATE commission_month_close SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4 WHERE id = $1`, [id, approve ? 'closed' : 'rejected', by.id, note]);
      await audit(c, { actorType: 'user', actorId: by.id, action: approve ? 'commission.month_closed' : 'commission.close_rejected', entityType: 'commission_month', entityId: k.month, requestId: meta.requestId, reason: note, details: { total: k.totals.total } });
    });
  }

  /* ---------- The Member ---------- */

  async memberEarnings(user: Principal): Promise<MemberEarnings> {
    if (!user.roles.includes('member')) throw new ForbiddenException('This is for Members.');
    await this.refresh(user.id);
    const q = this.db.pool;
    const { rows } = await q.query(
      `SELECT e.*, v.title, (SELECT a.id FROM sale_attribution a WHERE a.booking_id = e.booking_id ORDER BY a.version_no DESC LIMIT 1) AS sale_id,
              (SELECT a.member_id FROM sale_attribution a WHERE a.booking_id = e.booking_id ORDER BY a.version_no DESC LIMIT 1) AS seller
         FROM commission_entry e JOIN booking b ON b.id = e.booking_id JOIN tour_version v ON v.id = b.version_id WHERE e.member_id = $1 ORDER BY e.id DESC`,
      [user.id],
    );
    const closed = new Set((await q.query(`SELECT month FROM commission_month_close WHERE status = 'closed'`)).rows.map((r) => r.month));
    const earned: Record<string, number> = {};
    for (const r of rows) if (r.seller === user.id) earned[r.sale_id] = (earned[r.sale_id] ?? 0) + Number(r.amount);
    const months = [...new Set(rows.map((r) => r.month as string))].map((month) => {
      const list = rows.filter((r) => r.month === month);
      const awards = list.filter((r) => r.kind === 'award').reduce((n, r) => n + Number(r.amount), 0);
      const total = list.reduce((n, r) => n + Number(r.amount), 0);
      return {
        month, closed: closed.has(month), awards, adjustments: total - awards, total,
        entries: list.map((r) => ({
          id: String(r.id), date: todayIst(r.at), tourTitle: r.title, amount: Number(r.amount), test: r.test, reason: r.reason,
          what: r.component === 'manual' ? 'Correction by our team' : r.component === 'repeat' ? 'Repeat booking by your customer' : depthWords(r.slot),
        })),
      };
    });
    return { months, earned, estimates: await this.estimates(user.id), total: rows.reduce((n, r) => n + Number(r.amount), 0) };
  }

  /** What each not yet eligible sale of this Member would give them, if it is paid in full and travelled. */
  private async estimates(memberId: string): Promise<Record<string, number>> {
    const q = this.db.pool;
    const s = await loadProgrammeSettings(q);
    const out: Record<string, number> = {};
    if (!s.earnings_estimates) return out;
    const { rows } = await q.query(
      `SELECT bc.booking_id, a.id AS sale_id, v.config, v.plan_id FROM booking_commission bc JOIN commission_plan_version v ON v.id = bc.version_id ${ELIG}
         JOIN LATERAL (SELECT id FROM sale_attribution x WHERE x.booking_id = bc.booking_id ORDER BY version_no DESC LIMIT 1) a ON true
        WHERE e.member_id = $1 AND e.state = 'estimated' AND NOT EXISTS (SELECT 1 FROM commission_calculation k WHERE k.booking_id = bc.booking_id) ORDER BY bc.frozen_at DESC LIMIT 200`,
      [memberId],
    );
    for (const r of rows) {
      const config = PlanConfigSchema.parse(r.config);
      const f = await gatherFacts(q, r.booking_id, memberId, config, r.plan_id, s, thisMonth());
      if (!f) continue;
      const result = calculatePlan(config, await inputFor(q, r.booking_id, f, (await totalsOf(q, r.booking_id)).value));
      out[r.sale_id] = result.lines.filter((l) => l.memberId === memberId).reduce((n, l) => n + l.paid, 0);
    }
    return out;
  }

  /** The published terms of each tour on sale, in words. */
  async memberTerms(user: Principal): Promise<MemberTerms> {
    if (!user.roles.includes('member')) throw new ForbiddenException('This is for Members.');
    const out: MemberTerms = [];
    for (const t of await this.catalog.publicList()) {
      const p = (await this.db.pool.query('SELECT id FROM tour_package WHERE code = $1', [t.code])).rows[0];
      const r = await resolvePlan(this.db.pool, { departureId: null, packageId: p.id, category: t.version.category });
      const v = r.versionId ? (await this.db.pool.query('SELECT v.config, p.name FROM commission_plan_version v JOIN commission_plan p ON p.id = v.plan_id WHERE v.id = $1', [r.versionId])).rows[0] : null;
      out.push({ tourTitle: t.version.title, code: t.code, plan: v?.name ?? null, rules: v ? describePlan(PlanConfigSchema.parse(v.config)) : [] });
    }
    return out;
  }
}

/** Names and Member IDs for the staff screens. */
export async function memberNames(q: { query: (t: string, v: unknown[]) => Promise<{ rows: any[] }> }, ids: (string | null)[]): Promise<Map<string, string>> {
  const { rows } = await q.query('SELECT id, display_name, member_code FROM app_user WHERE id = ANY($1)', [[...new Set(ids.filter(Boolean))]]);
  return new Map(rows.map((r) => [r.id, r.member_code ? `${r.display_name} (${r.member_code})` : r.display_name]));
}
export const withNames = (r: PlanResult, names: Map<string, string>): PlanResult => ({ ...r, lines: r.lines.map((l) => ({ ...l, ...(l.memberId ? { memberName: names.get(l.memberId) ?? 'Member' } : {}) })) });
