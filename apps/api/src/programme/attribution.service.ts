/**
 * Attribution and eligibility (0.24.0, DEC-34, build plan Phase 4).
 * - At checkout, in the checkout's own transaction, each booking line is credited to at most one Member under rule
 *   priority-v1: a valid Member ID or share code the customer gave (code), then the shared link frozen at the hold
 *   (link, 0.21.0), then, when switched on, the Member of the same customer's earlier booking within N days (repeat);
 *   otherwise it is unattributed. Every candidate is recorded with why it won or lost; candidates naming different
 *   Members mark a conflict. The result is frozen (append-only, version 1).
 * - A correction is requested by one person with a reason and decided by another who is neither Member involved; an
 *   approved correction adds version n+1. Earlier versions stay.
 * - Eligibility (eligibility-v1, ./eligibility.ts) is worked out from booking, payment, refund, chargeback, delivery
 *   and hold records, and a history row is appended whenever it changes: at checkout, on reads and in a sweep.
 * - Compliance holds on a Member or a booking hold its credit.
 * Must never: change a price or a booking, create money, points or an award (Phase 5 reads these rows), credit two
 *   Members for one line, credit a suspended Member, or show a Member a customer's name, contact or traveller list.
 * Consumers: BookingService.checkout (attribute), ProgrammeController (Member sales, staff desk), sweep timer.
 */
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import { ATTRIBUTION_RULE, ELIGIBILITY_RULE, type AttributionRow, type EligibilityState, type HoldRow, type MemberSales, type ProgrammeSettings } from '@c369/contracts';
import { audit } from '../common/audit';
import { every } from '../common/jobs';
import { CONFIG, type Config } from '../config';
import { DatabaseService } from '../db/database.service';
import type { Principal, RequestMeta } from '../identity/identity.service';
import { TOTALS } from '../payments/books';
import { todayIst } from '../payments/money';
import { workOutEligibility } from './eligibility';
import { ACTIVE_MEMBER, findMember, initials, istMonth, loadProgrammeSettings, memberActive } from './programme.common';

type Q = Pool | PoolClient;
interface Candidate {
  source: 'code' | 'link' | 'repeat';
  memberId: string | null;
  memberCode?: string | null;
  valid: boolean;
  outcome: string;
  note?: string;
}

const CURRENT = `SELECT DISTINCT ON (booking_id, line_key) * FROM sale_attribution ORDER BY booking_id, line_key, version_no DESC`;
const LATEST_ELIG = `SELECT DISTINCT ON (booking_id, line_key) * FROM attribution_eligibility ORDER BY booking_id, line_key, id DESC`;

@Injectable()
export class AttributionService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(CONFIG) private readonly cfg: Config,
  ) {}

  onModuleInit(): void {
    this.timer = every(this.db.pool, 'eligibility', this.cfg.payments.sweepSeconds, () => this.refreshAll());
  }
  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /* ---------- At checkout ---------- */

  /**
   * Credits the booking's tour line, once, inside the checkout transaction. A Member code that names no active Member
   * is refused (the customer can correct or clear it) while the checkout switch is on.
   */
  static async attribute(c: PoolClient, bookingId: string, customerId: string | null, memberCode: string, s: ProgrammeSettings): Promise<void> {
    const done = await c.query(`SELECT 1 FROM sale_attribution WHERE booking_id = $1 AND line_key = 'tour'`, [bookingId]);
    if (done.rowCount) return;
    const cands: Candidate[] = [];
    if (memberCode.trim()) {
      if (s.checkout_member_code) {
        const m = await findMember(c, memberCode);
        if (!m) throw new BadRequestException('We could not find a Member with that ID. Check it, or leave the box empty.');
        cands.push({ source: 'code', memberId: m.id, memberCode: m.memberId, valid: true, outcome: '' });
      } else cands.push({ source: 'code', memberId: null, memberCode: memberCode.trim().slice(0, 20), valid: false, outcome: 'ignored', note: 'Member IDs at checkout are switched off' });
    }
    const link = await c.query('SELECT member_id, opened_at FROM booking_share WHERE booking_id = $1', [bookingId]);
    if (link.rows[0]) {
      const active = await memberActive(c, link.rows[0].member_id);
      cands.push({ source: 'link', memberId: link.rows[0].member_id, valid: active, outcome: active ? '' : 'ignored', note: active ? `opened ${link.rows[0].opened_at.toISOString()}` : 'the Member is no longer active' });
    }
    if (s.repeat_customer_days > 0) {
      const me = await c.query('SELECT customer_id, lookup_hash FROM booking WHERE id = $1', [bookingId]);
      const { customer_id: cust, lookup_hash: hash } = me.rows[0];
      if (cust || hash) {
        const prev = await c.query(
          `SELECT a.member_id, b.reference FROM (${CURRENT}) a JOIN booking b ON b.id = a.booking_id JOIN app_user u ON u.id = a.member_id
            WHERE a.booking_id <> $1 AND a.member_id IS NOT NULL AND NOT a.self_purchase AND b.status NOT IN ('held', 'hold_expired')
              AND (($2::uuid IS NOT NULL AND b.customer_id = $2) OR ($3::bytea IS NOT NULL AND b.lookup_hash = $3))
              AND b.created_at >= now() - make_interval(days => $4) AND ${ACTIVE_MEMBER}
            ORDER BY b.created_at DESC LIMIT 1`,
          [bookingId, cust, hash, s.repeat_customer_days],
        );
        if (prev.rows[0]) cands.push({ source: 'repeat', memberId: prev.rows[0].member_id, valid: true, outcome: '', note: `earlier booking ${prev.rows[0].reference}` });
      }
    }
    const valid = cands.filter((x) => x.valid);
    const winner = valid[0] ?? null;
    for (const x of cands) if (x.valid) x.outcome = x === winner ? 'won' : x.memberId === winner?.memberId ? 'same Member' : 'lost on priority';
    const conflict = new Set(valid.map((x) => x.memberId)).size > 1;
    const self = !!winner && !!customerId && winner.memberId === customerId;
    await c.query(
      `INSERT INTO sale_attribution (booking_id, line_key, version_no, member_id, source, rule, candidates, conflict, self_purchase) VALUES ($1, 'tour', 1, $2, $3, $4, $5, $6, $7)`,
      [bookingId, winner?.memberId ?? null, winner?.source ?? 'none', ATTRIBUTION_RULE, JSON.stringify(cands), conflict, self],
    );
    await audit(c, { actorType: 'system', action: 'attribution.decided', entityType: 'booking', entityId: bookingId, details: { source: winner?.source ?? 'none', conflict, self, candidates: cands.length } });
    if (winner) await AttributionService.refreshOne(c, bookingId, s);
  }

  /* ---------- Eligibility ---------- */

  /** What each booking's credited line should say now, and whether that differs from its last row. One query for any number. */
  private static async workOut(q: Q, bookingIds: string[], s: ProgrammeSettings, today: string) {
    const { rows } = await q.query(
      `SELECT b.id, a.version_no, a.member_id, a.self_purchase, b.status, b.fulfillment, to_char(d.end_date, 'YYYY-MM-DD') AS end_date, ${TOTALS},
              (SELECT count(*)::int FROM payment_dispute x WHERE x.booking_id = b.id AND x.status = 'open') AS open_disputes,
              ARRAY(SELECT h.reason FROM programme_hold h WHERE h.released_at IS NULL AND (h.booking_id = b.id OR h.member_id = a.member_id) ORDER BY h.placed_at) AS holds,
              EXISTS (SELECT 1 FROM app_user u WHERE u.id = a.member_id AND ${ACTIVE_MEMBER}) AS member_active,
              e.state AS last_state, e.reason AS last_reason, e.basis AS last_basis, e.attribution_version AS last_version, e.member_id AS last_member
         FROM unnest($1::uuid[]) AS want (id)
         JOIN booking b ON b.id = want.id JOIN departure d ON d.id = b.departure_id
         JOIN LATERAL (SELECT * FROM sale_attribution x WHERE x.booking_id = b.id AND x.line_key = 'tour' ORDER BY x.version_no DESC LIMIT 1) a ON true
         LEFT JOIN LATERAL (SELECT * FROM attribution_eligibility x WHERE x.booking_id = b.id AND x.line_key = 'tour' ORDER BY x.id DESC LIMIT 1) e ON true`,
      [bookingIds],
    );
    return rows.map((a) => {
      const line = { bookingId: a.id as string, version: a.version_no as number, memberId: a.member_id as string | null };
      // Unattributed (or corrected to nobody): close an earlier credit once.
      if (!a.member_id) return { ...line, state: 'not_eligible', reason: 'No Member is credited', basis: 0, evidence: {}, changed: !!a.last_member };
      const input = {
        selfPurchase: a.self_purchase, selfPurchaseCounts: s.self_purchase_counts, bookingStatus: a.status, fulfillment: a.fulfillment, endDate: a.end_date, today,
        holdDays: s.eligibility_hold_days, value: Number(a.value), paid: Number(a.paid), refunded: Number(a.refunded), disputed: Number(a.disputed), openDisputes: a.open_disputes, holds: a.holds as string[],
        memberActive: a.member_active as boolean,
      };
      const r = workOutEligibility(input);
      return {
        ...line, state: r.state, reason: r.reason, basis: r.basis, evidence: { ...input, eligibleFrom: r.eligibleFrom },
        changed: !(a.last_state === r.state && a.last_reason === r.reason && Number(a.last_basis) === r.basis && a.last_version === a.version_no),
      };
    });
  }

  /** Works out the current eligibility of one booking's credited line and appends a row if it changed. */
  static async refreshOne(q: Q, bookingId: string, s: ProgrammeSettings, today = todayIst()): Promise<void> {
    for (const r of await AttributionService.workOut(q, [bookingId], s, today))
      if (r.changed)
        await q.query(
          `INSERT INTO attribution_eligibility (booking_id, attribution_version, member_id, state, reason, basis, evidence, rule) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [r.bookingId, r.version, r.memberId, r.state, r.reason, r.basis, JSON.stringify(r.evidence), ELIGIBILITY_RULE],
        );
  }

  /** Refreshes every credited line that is not settled for good (all but cancelled, older than a year after the trip). */
  async refreshAll(memberId?: string): Promise<number> {
    const s = await loadProgrammeSettings(this.db.pool);
    const { rows } = await this.db.pool.query(
      `SELECT a.booking_id FROM (${CURRENT}) a JOIN booking b ON b.id = a.booking_id JOIN departure d ON d.id = b.departure_id
        WHERE ($1::uuid IS NULL OR a.member_id = $1 OR EXISTS (SELECT 1 FROM attribution_eligibility e WHERE e.booking_id = a.booking_id AND e.member_id = $1))
          AND d.end_date >= (now() AT TIME ZONE 'Asia/Kolkata')::date - 400`,
      [memberId ?? null],
    );
    // Compared a thousand at a time; only the few that changed are written, each after a fresh look.
    for (let i = 0; i < rows.length; i += 1000)
      for (const r of await AttributionService.workOut(this.db.pool, rows.slice(i, i + 1000).map((x) => x.booking_id), s, todayIst()))
        if (r.changed) await AttributionService.refreshOne(this.db.pool, r.bookingId, s);
    return rows.length;
  }

  /* ---------- Member view ---------- */

  async memberSales(user: Principal): Promise<MemberSales> {
    if (!user.roles.includes('member')) throw new ForbiddenException('This is for Members.');
    await this.refreshAll(user.id);
    const s = await loadProgrammeSettings(this.db.pool);
    const { rows } = await this.db.pool.query(
      `SELECT a.id, a.source, a.decided_at, a.self_purchase, b.status, b.seats, b.contact_name, v.title,
              to_char(d.start_date, 'YYYY-MM-DD') AS start_date, to_char(d.end_date, 'YYYY-MM-DD') AS end_date,
              e.state, e.reason, e.basis,
              (SELECT min(x.at) FROM attribution_eligibility x WHERE x.booking_id = a.booking_id AND x.member_id = $1 AND x.state = 'eligible') AS eligible_since
         FROM (${CURRENT}) a JOIN booking b ON b.id = a.booking_id JOIN departure d ON d.id = b.departure_id JOIN tour_version v ON v.id = b.version_id
         LEFT JOIN (${LATEST_ELIG}) e ON e.booking_id = a.booking_id AND e.line_key = a.line_key
        WHERE a.member_id = $1 ORDER BY a.decided_at DESC`,
      [user.id],
    );
    const sales = rows.map((r) => ({
      id: r.id, tourTitle: r.title, startDate: r.start_date, endDate: r.end_date, travellers: r.seats, customer: initials(r.contact_name), bookingStatus: r.status,
      source: r.source, creditedAt: r.decided_at.toISOString(), selfPurchase: r.self_purchase, state: (r.state ?? 'estimated') as EligibilityState,
      reason: r.reason ?? 'Waiting for the booking to be confirmed', basis: Number(r.basis ?? 0), eligibleSince: r.eligible_since ? r.eligible_since.toISOString() : null,
    }));
    const bucket = (list: typeof sales, st: EligibilityState) => ({ count: list.filter((x) => x.state === st).length, basis: list.filter((x) => x.state === st).reduce((n, x) => n + x.basis, 0) });
    const months = [...new Set(sales.map((x) => istMonth(x.creditedAt)))].sort().reverse();
    return {
      sales,
      summary: { estimated: bucket(sales, 'estimated'), eligible: bucket(sales, 'eligible'), held: bucket(sales, 'held'), not_eligible: bucket(sales, 'not_eligible') },
      statements: months.map((m) => {
        const list = sales.filter((x) => istMonth(x.creditedAt) === m);
        return { month: m, credited: list.length, estimated: bucket(list, 'estimated'), eligible: bucket(list, 'eligible'), held: bucket(list, 'held'), notEligible: bucket(list, 'not_eligible') };
      }),
      holdDays: s.eligibility_hold_days,
    };
  }

  /* ---------- Staff desk ---------- */

  async staffList(filter: string, q = ''): Promise<AttributionRow[]> {
    await this.refreshAll();
    const where =
      filter === 'conflict' ? 'a.conflict' : filter === 'unattributed' ? 'a.member_id IS NULL' : filter === 'corrections' ? 'c.id IS NOT NULL'
        : ['estimated', 'eligible', 'held', 'not_eligible'].includes(filter) ? `e.state = '${filter}'` : 'true';
    const { rows } = await this.db.pool.query(
      `SELECT a.*, b.reference, b.status AS booking_status, b.total, v.title, to_char(d.start_date, 'YYYY-MM-DD') AS start_date, to_char(d.end_date, 'YYYY-MM-DD') AS end_date,
              m.display_name AS member_name, m.member_code, e.state, e.reason AS state_reason, e.basis,
              c.id AS c_id, c.reason AS c_reason, c.requested_by AS c_by_id, rq.display_name AS c_by, c.requested_at AS c_at, tm.display_name AS c_to
         FROM (${CURRENT}) a JOIN booking b ON b.id = a.booking_id JOIN departure d ON d.id = b.departure_id JOIN tour_version v ON v.id = b.version_id
         LEFT JOIN app_user m ON m.id = a.member_id
         LEFT JOIN (${LATEST_ELIG}) e ON e.booking_id = a.booking_id AND e.line_key = a.line_key
         LEFT JOIN attribution_correction c ON c.booking_id = a.booking_id AND c.line_key = a.line_key AND c.status = 'requested'
         LEFT JOIN app_user rq ON rq.id = c.requested_by LEFT JOIN app_user tm ON tm.id = c.to_member
        WHERE ${where} AND ($1 = '' OR b.reference ILIKE $1 OR m.member_code ILIKE $1 OR m.display_name ILIKE $1)
        ORDER BY a.decided_at DESC LIMIT 300`,
      [q ? `%${q}%` : ''],
    );
    const hist = rows.length
      ? await this.db.pool.query(
          `SELECT a.booking_id, a.version_no, a.source, a.decided_at, u.display_name FROM sale_attribution a LEFT JOIN app_user u ON u.id = a.member_id WHERE a.booking_id = ANY($1) ORDER BY a.version_no`,
          [rows.map((r) => r.booking_id)],
        )
      : { rows: [] as any[] };
    return rows.map((r) => ({
      bookingId: r.booking_id, reference: r.reference, tourTitle: r.title, startDate: r.start_date, endDate: r.end_date, bookingStatus: r.booking_status, value: Number(r.total),
      member: r.member_id ? { id: r.member_id, name: r.member_name, memberId: r.member_code } : null,
      source: r.source, rule: r.rule, conflict: r.conflict, selfPurchase: r.self_purchase, versionNo: r.version_no, decidedAt: r.decided_at.toISOString(),
      candidates: r.candidates, state: r.state ?? null, reason: r.state_reason ?? null, basis: r.basis === null || r.basis === undefined ? null : Number(r.basis),
      correction: r.c_id ? { id: r.c_id, toName: r.c_to ?? null, reason: r.c_reason, requestedBy: r.c_by, requestedById: r.c_by_id, requestedAt: r.c_at.toISOString() } : null,
      history: hist.rows.filter((h) => h.booking_id === r.booking_id).map((h) => ({ versionNo: h.version_no, memberName: h.display_name ?? null, source: h.source, decidedAt: h.decided_at.toISOString() })),
    }));
  }

  /** Asks for a booking's credit to move to another Member (or to nobody: empty code). */
  async requestCorrection(by: Principal, bookingId: string, input: { toMemberCode: string; reason: string; disputeId?: string }, meta: RequestMeta): Promise<string> {
    return this.db.tx(async (c) => {
      const cur = await c.query(`SELECT member_id FROM sale_attribution WHERE booking_id = $1 AND line_key = 'tour' ORDER BY version_no DESC LIMIT 1`, [bookingId]);
      if (!cur.rows[0]) throw new NotFoundException('This booking has no credit record (it was never checked out).');
      let to: string | null = null;
      if (input.toMemberCode) {
        const m = await findMember(c, input.toMemberCode);
        if (!m) throw new BadRequestException('No active Member has that Member ID or code.');
        to = m.id;
      }
      if ((cur.rows[0].member_id ?? null) === to) throw new BadRequestException('The booking is already credited that way.');
      const r = await c.query(
        `INSERT INTO attribution_correction (booking_id, from_member, to_member, reason, dispute_id, requested_by) VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (booking_id, line_key) WHERE status = 'requested' DO NOTHING RETURNING id`,
        [bookingId, cur.rows[0].member_id, to, input.reason, input.disputeId ?? null, by.id],
      );
      if (!r.rowCount) throw new ConflictException('A correction for this booking is already waiting for a decision.');
      await audit(c, { actorType: 'user', actorId: by.id, action: 'attribution.correction_requested', entityType: 'booking', entityId: bookingId, requestId: meta.requestId, reason: input.reason, details: { from: cur.rows[0].member_id, to } });
      return r.rows[0].id as string;
    });
  }

  async decideCorrection(by: Principal, id: string, approve: boolean, note: string, meta: RequestMeta): Promise<void> {
    const s = await loadProgrammeSettings(this.db.pool);
    await this.db.tx(async (c) => {
      const { rows } = await c.query('SELECT * FROM attribution_correction WHERE id = $1 FOR UPDATE', [id]);
      const k = rows[0];
      if (!k) throw new NotFoundException('Correction not found.');
      if (k.status !== 'requested') throw new ConflictException('This correction is already decided.');
      if (k.requested_by === by.id) throw new ForbiddenException('Someone other than the person who asked must decide a correction.');
      if (k.from_member === by.id || k.to_member === by.id) throw new ForbiddenException('You cannot decide a correction that involves your own credit.');
      await c.query(`UPDATE attribution_correction SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4 WHERE id = $1`, [id, approve ? 'approved' : 'rejected', by.id, note]);
      if (approve) {
        const cur = await c.query(`SELECT version_no, member_id FROM sale_attribution WHERE booking_id = $1 AND line_key = $2 ORDER BY version_no DESC LIMIT 1 FOR UPDATE`, [k.booking_id, k.line_key]);
        if ((cur.rows[0].member_id ?? null) !== (k.from_member ?? null)) throw new ConflictException('The credit changed since this correction was asked; ask again.');
        const cust = await c.query('SELECT customer_id FROM booking WHERE id = $1', [k.booking_id]);
        await c.query(
          `INSERT INTO sale_attribution (booking_id, line_key, version_no, member_id, source, rule, candidates, self_purchase, correction_id) VALUES ($1, $2, $3, $4, 'correction', $5, $6, $7, $8)`,
          [k.booking_id, k.line_key, cur.rows[0].version_no + 1, k.to_member, `correction approved: ${note}`.slice(0, 300),
            JSON.stringify([{ source: 'correction', memberId: k.to_member, valid: true, outcome: 'won', note: k.reason }]), !!k.to_member && k.to_member === cust.rows[0].customer_id, id],
        );
        if (k.dispute_id) await c.query(`UPDATE programme_dispute SET status = 'answered', answer = coalesce(answer, $2), answered_by = coalesce(answered_by, $3), answered_at = coalesce(answered_at, now()) WHERE id = $1 AND raised_by <> $3`, [k.dispute_id, 'The credit was corrected.', by.id]);
        await AttributionService.refreshOne(c, k.booking_id, s);
      }
      await audit(c, { actorType: 'user', actorId: by.id, action: approve ? 'attribution.corrected' : 'attribution.correction_rejected', entityType: 'booking', entityId: k.booking_id, requestId: meta.requestId, reason: note, details: { correction: id, from: k.from_member, to: k.to_member } });
    });
  }

  /* ---------- Compliance holds ---------- */

  async holds(): Promise<HoldRow[]> {
    const { rows } = await this.db.pool.query(
      `SELECT h.id, h.reason, h.placed_at, m.display_name AS member_name, m.member_code, b.reference, p.display_name AS placed_by
         FROM programme_hold h LEFT JOIN app_user m ON m.id = h.member_id LEFT JOIN booking b ON b.id = h.booking_id JOIN app_user p ON p.id = h.placed_by
        WHERE h.released_at IS NULL ORDER BY h.placed_at DESC`,
    );
    return rows.map((r) => ({ id: r.id, memberName: r.member_name ?? null, memberId: r.member_code ?? null, bookingReference: r.reference ?? null, reason: r.reason, placedBy: r.placed_by, placedAt: r.placed_at.toISOString() }));
  }

  async placeHold(by: Principal, input: { memberCode: string; bookingReference: string; reason: string }, meta: RequestMeta): Promise<string> {
    if (!input.memberCode && !input.bookingReference) throw new BadRequestException('Name a Member ID or a booking reference.');
    const s = await loadProgrammeSettings(this.db.pool);
    return this.db.tx(async (c) => {
      let memberId: string | null = null;
      let bookingId: string | null = null;
      if (input.memberCode) {
        const m = await findMember(c, input.memberCode, true);
        if (!m) throw new NotFoundException('No Member has that Member ID.');
        memberId = m.id;
      }
      if (input.bookingReference) {
        const b = await c.query('SELECT id FROM booking WHERE reference = $1', [input.bookingReference.toUpperCase()]);
        if (!b.rows[0]) throw new NotFoundException('No booking has that reference.');
        bookingId = b.rows[0].id;
      }
      const { rows } = await c.query('INSERT INTO programme_hold (member_id, booking_id, reason, placed_by) VALUES ($1, $2, $3, $4) RETURNING id', [memberId, bookingId, input.reason, by.id]);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'programme.hold_placed', entityType: 'programme_hold', entityId: rows[0].id, requestId: meta.requestId, reason: input.reason, details: { memberId, bookingId } });
      const affected = await c.query(`SELECT a.booking_id FROM (${CURRENT}) a WHERE a.booking_id = $1 OR a.member_id = $2`, [bookingId, memberId]);
      for (const r of affected.rows) await AttributionService.refreshOne(c, r.booking_id, s);
      return rows[0].id as string;
    });
  }

  async releaseHold(by: Principal, id: string, note: string, meta: RequestMeta): Promise<void> {
    const s = await loadProgrammeSettings(this.db.pool);
    await this.db.tx(async (c) => {
      const { rows } = await c.query(`UPDATE programme_hold SET released_by = $2, released_at = now(), release_note = $3 WHERE id = $1 AND released_at IS NULL RETURNING member_id, booking_id`, [id, by.id, note]);
      if (!rows[0]) throw new NotFoundException('Hold not found or already released.');
      await audit(c, { actorType: 'user', actorId: by.id, action: 'programme.hold_released', entityType: 'programme_hold', entityId: id, requestId: meta.requestId, reason: note });
      const affected = await c.query(`SELECT a.booking_id FROM (${CURRENT}) a WHERE a.booking_id = $1 OR a.member_id = $2`, [rows[0].booking_id, rows[0].member_id]);
      for (const r of affected.rows) await AttributionService.refreshOne(c, r.booking_id, s);
    });
  }
}
