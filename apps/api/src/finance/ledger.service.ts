/**
 * The ledger (0.29.0, DEC-40): posts evidence on a timer and before every view, compares the books with the records they came
 * from, takes two-person journals and supplier entries, closes months, and exports.
 * Must never: post a person's journal to what Members, Freelancers or payouts are owed, close a month with something
 *   unposted or an unnamed difference, or let one person both write and post.
 * Consumers: FinanceController, OpsService (the checks), the ledger timer.
 */
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { BalanceRow, DraftRow, FinanceCheck, JournalRow, LedgerDesk, PeriodRow, SupplierEntryRow } from '@c369/contracts';
import { CommissionService } from '../commission/commission.service';
import { audit } from '../common/audit';
import { every } from '../common/jobs';
import { CONFIG, type Config } from '../config';
import { DatabaseService } from '../db/database.service';
import { AccessService } from '../identity/access.service';
import type { Principal, RequestMeta } from '../identity/identity.service';
import { AttributionService } from '../programme/attribution.service';
import { LEDGER_LOCK, csv, rupees, thisMonth, waitingRow, type Q } from './finance.common';
import { postPending } from './ledger.posting';

const MAX_EXPORT = 200_000;
const PAID = `('submitted', 'processed', 'settled')`;

@Injectable()
export class LedgerService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(AccessService) private readonly access: AccessService,
    @Inject(AttributionService) private readonly attribution: AttributionService,
    @Inject(CommissionService) private readonly commission: CommissionService,
  ) {}

  onModuleInit(): void {
    this.timer = every(this.db.pool, 'ledger', this.cfg.payments.sweepSeconds, () => this.sweep());
  }
  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Posts everything that has no journal yet; returns how many journals were written. */
  async sweep(): Promise<number> {
    let n = 0;
    for (let k = -1; k !== 0; n += k) k = await this.db.tx((c) => postPending(c));
    return n;
  }

  /* ---------- Checks ---------- */

  /** Compares the ledger with the records it came from. An empty list of differences is the reconciled state. */
  async checks(): Promise<FinanceCheck[]> {
    const q = this.db.pool;
    const out: FinanceCheck[] = [];
    try {
      await this.sweep();
    } catch (e) {
      console.error(JSON.stringify({ level: 'error', msg: 'ledger posting failed', error: (e as Error).message }));
      out.push({ key: 'unposted', level: 'difference', what: 'Some records could not be written to the ledger', action: 'Ask the developer to look at the server log; nothing is lost and it is tried again every minute', amount: null });
    }
    // One consistent view for both sides of every comparison.
    const c = await q.connect();
    const one = async (sql: string) => (await c.query(sql)).rows[0] as { n: string; amount: string | null };
    const add = async (sql: string, key: string, level: FinanceCheck['level'], what: (n: number) => string, action: string) => {
      const r = await one(sql);
      if (Number(r.n)) out.push({ key, level, what: what(Number(r.n)), action, amount: r.amount === null ? null : Number(r.amount) });
    };
    try {
      await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      await add(`SELECT count(*) AS n, sum(d) AS amount FROM (SELECT abs(sum(debit - credit)) AS d FROM journal_line GROUP BY journal_id HAVING sum(debit) <> sum(credit)) x`, 'balance', 'difference', (n) => `${n} ledger entries do not balance`, 'The database refuses this, so the data was changed from outside. Treat it as an incident');
      for (const [key, who, accounts, earned, programme] of [
        ['members', 'Members', `('member_payable', 'member_recovery')`, 'SELECT member_id AS party, test, amount FROM commission_entry', 'member'],
        ['freelancers', 'Freelancers', `('freelancer_payable')`, `SELECT freelancer_id, test, fee FROM work_assignment WHERE status = 'approved'`, 'freelancer'],
      ] as const)
        await add(
          `SELECT count(*) AS n, sum(abs(d)) AS amount FROM (
             SELECT party, test, sum(n) AS d FROM (
               SELECT party, test, amount AS n FROM (${earned}) e (party, test, amount)
               UNION ALL SELECT i.user_id, b.test, -i.gross FROM payout_item i JOIN payout_batch b ON b.id = i.batch_id WHERE b.programme = '${programme}' AND i.status IN ${PAID}
               UNION ALL SELECT l.party_id, j.test, l.debit - l.credit FROM journal_line l JOIN journal j ON j.id = l.journal_id WHERE l.account IN ${accounts}) x
             GROUP BY 1, 2 HAVING sum(n) <> 0) y`,
          key, 'difference', (n) => `What we owe ${n} ${who} differs from their earnings less payouts`, 'Export the ledger and compare it with their statements',
        );
      await add(
        `SELECT count(*) AS n, sum(abs(d)) AS amount FROM (SELECT test, sum(n) AS d FROM (
           SELECT b.test, i.net AS n FROM payout_item i JOIN payout_batch b ON b.id = i.batch_id WHERE i.status IN ('submitted', 'processed')
           UNION ALL SELECT j.test, l.debit - l.credit FROM journal_line l JOIN journal j ON j.id = l.journal_id WHERE l.account = 'payout_clearing') x GROUP BY 1 HAVING sum(n) <> 0) y`,
        'payouts_open', 'difference', () => 'Payouts on their way differ from the ledger', 'Import the bank statement and compare each open payout',
      );
      await add(`SELECT count(*) AS n, sum(amount) AS amount FROM payout_bank_line WHERE match_status <> 'matched' AND resolved_at IS NULL`, 'bank_lines', 'difference', (n) => `${n} payout lines on the bank statement do not fit our records`, 'Open Payouts, find out what happened and write it down');
      await add(`SELECT count(*) AS n, sum(amount) AS amount FROM settlement_line WHERE match_status <> 'matched' AND resolved_at IS NULL`, 'settlements', 'difference', (n) => `${n} settlement lines from the payment company do not fit our payments`, 'Open Payouts, compare with the payment company and write it down');
      await add(`SELECT count(*) AS n, sum(amount) AS amount FROM refund WHERE status = 'failed'`, 'refunds_failed', 'alert', (n) => `${n} refunds failed`, 'Open the booking desk and send them again');
      await add(
        `SELECT count(*) AS n, sum(p.captured_amount) AS amount FROM payment p WHERE p.status = 'captured' AND p.provider <> 'offline' AND p.captured_at < now() - interval '3 days'
           AND NOT EXISTS (SELECT 1 FROM settlement_line s WHERE s.provider = p.provider AND s.kind = 'payment' AND s.provider_payment_id = p.provider_payment_id)`,
        'unsettled', 'waiting', (n) => `${n} payments older than 3 days are not settled by the payment company`, 'Import settlements on the Payments page',
      );
      await add(`SELECT count(*) AS n, sum(net) AS amount FROM payout_item WHERE status = 'submitted' AND submitted_at < now() - interval '1 day'`, 'payouts_silent', 'alert', (n) => `${n} payouts have had no answer for over a day`, 'Ask the payout company with the payout’s key; do not pay again by hand');
      await add(`SELECT count(*) AS n, sum(net) AS amount FROM payout_item WHERE status = 'processed' AND processed_at < now() - interval '3 days'`, 'payouts_unconfirmed', 'waiting', (n) => `${n} payouts are not on the bank statement after 3 days`, 'Import the bank statement');
      await add(`SELECT count(*) AS n, sum(l.debit - l.credit) AS amount FROM (SELECT party_id, j.test, sum(l.debit - l.credit) AS debit, 0 AS credit FROM journal_line l JOIN journal j ON j.id = l.journal_id WHERE l.account = 'member_recovery' GROUP BY 1, 2 HAVING sum(l.debit - l.credit) > 0) l`, 'recoveries', 'waiting', (n) => `${n} Members were paid for sales that later went back`, 'It is taken from their next commissions');
    } finally {
      await c.query('ROLLBACK').catch(() => undefined);
      c.release();
    }
    return out;
  }

  /* ---------- The desk ---------- */

  async desk(month: string): Promise<Omit<LedgerDesk, 'ops'>> {
    await this.attribution.refreshAll();
    await this.commission.sweep();
    const checks = await this.checks();
    const q = this.db.pool;
    const months = await LedgerService.months(q);
    const shown = /^\d{4}-\d{2}$/.test(month) ? month : (months[0]?.month ?? thisMonth());
    const supplierEntries = await q.query(
      `SELECT s.*, to_char(s.dated, 'YYYY-MM-DD') AS day, u.name, b.reference AS booking, r.display_name AS by_name FROM supplier_entry s JOIN supplier u ON u.id = s.supplier_id JOIN app_user r ON r.id = s.recorded_by LEFT JOIN booking b ON b.id = s.booking_id
        ORDER BY (s.status = 'recorded') DESC, s.recorded_at DESC LIMIT 200`,
    );
    const suppliers = await q.query(
      `SELECT u.id, u.name, coalesce(sum(CASE s.kind WHEN 'bill' THEN s.amount ELSE -s.amount END) FILTER (WHERE NOT s.test), 0) AS owed, coalesce(sum(CASE s.kind WHEN 'bill' THEN s.amount ELSE -s.amount END) FILTER (WHERE s.test), 0) AS test_owed
         FROM supplier u LEFT JOIN supplier_entry s ON s.supplier_id = u.id AND s.status = 'verified' GROUP BY u.id ORDER BY u.name`,
    );
    const drafts = await q.query(`SELECT d.*, p.display_name FROM journal_draft d JOIN app_user p ON p.id = d.prepared_by ORDER BY (d.status = 'prepared') DESC, d.prepared_at DESC LIMIT 50`);
    return {
      checks, balances: await LedgerService.balances(q), journals: await LedgerService.journals(q, shown), month: shown, months,
      drafts: drafts.rows.map((d): DraftRow => ({ id: d.id, memo: d.memo, total: Number(d.total), test: d.test, status: d.status, preparedBy: d.display_name, preparedById: d.prepared_by, lines: d.lines })),
      supplierEntries: supplierEntries.rows.map((s): SupplierEntryRow => ({
        id: s.id, supplier: s.name, kind: s.kind, amount: Number(s.amount), reference: s.reference, dated: s.day, bookingReference: s.booking, test: s.test, status: s.status, recordedBy: s.by_name, recordedById: s.recorded_by, note: s.note,
      })),
      suppliers: suppliers.rows.map((s) => ({ id: s.id, name: s.name, owed: Number(s.owed), testOwed: Number(s.test_owed) })),
    };
  }

  /** Assets and costs count debits up; the rest count credits up. */
  private static async balances(q: Q, month: string | null = null): Promise<BalanceRow[]> {
    const { rows } = await q.query(
      `SELECT a.code, a.no, a.name, a.kind, (CASE WHEN a.kind IN ('asset', 'expense') THEN 1 ELSE -1 END) * coalesce(x.r, 0) AS r, (CASE WHEN a.kind IN ('asset', 'expense') THEN 1 ELSE -1 END) * coalesce(x.t, 0) AS t
         FROM ledger_account a LEFT JOIN (
           SELECT l.account, sum(l.debit - l.credit) FILTER (WHERE NOT j.test) AS r, sum(l.debit - l.credit) FILTER (WHERE j.test) AS t FROM journal_line l JOIN journal j ON j.id = l.journal_id WHERE $1::text IS NULL OR j.month = $1 GROUP BY 1) x ON x.account = a.code
        ORDER BY a.no`,
      [month],
    );
    return rows.map((r) => ({ account: r.code, no: r.no, name: r.name, kind: r.kind, balance: Number(r.r), testBalance: Number(r.t) }));
  }

  private static async journals(q: Q, month: string): Promise<JournalRow[]> {
    const { rows } = await q.query(
      `SELECT j.*, (SELECT jsonb_agg(jsonb_build_object('account', a.name, 'party', u.display_name, 'debit', l.debit, 'credit', l.credit) ORDER BY l.id) FROM journal_line l JOIN ledger_account a ON a.code = l.account LEFT JOIN app_user u ON u.id = l.party_id WHERE l.journal_id = j.id) AS lines
         FROM journal j WHERE j.month = $1 ORDER BY j.id DESC LIMIT 300`,
      [month],
    );
    return rows.map((r) => ({ id: String(r.id), at: r.occurred_at.toISOString(), month: r.month, source: r.source_type, memo: r.memo, test: r.test, lines: r.lines }));
  }

  private static async months(q: Q): Promise<PeriodRow[]> {
    const { rows } = await q.query(
      `SELECT m.month, m.n, p.id, p.status, p.requested_by, p.open_items, p.note, r.display_name AS asked, d.display_name AS decided FROM (SELECT month, count(*)::int AS n FROM journal GROUP BY month) m
         LEFT JOIN ledger_period p ON p.month = m.month AND p.status IN ('requested', 'closed') LEFT JOIN app_user r ON r.id = p.requested_by LEFT JOIN app_user d ON d.id = p.decided_by ORDER BY m.month DESC`,
    );
    const now = thisMonth();
    return rows.map((r) => ({
      month: r.month, journals: r.n, over: r.month < now,
      close: r.id ? { id: r.id, status: r.status, requestedBy: r.asked, requestedById: r.requested_by, decidedBy: r.decided, openItems: r.open_items, note: r.note } : null,
    }));
  }

  /* ---------- Journals by a person ---------- */

  async draft(by: Principal, input: { memo: string; test: boolean; lines: { account: string; debit: number; credit: number }[] }, meta: RequestMeta): Promise<{ id: string }> {
    const total = input.lines.reduce((n, l) => n + l.debit, 0);
    return this.db.tx(async (c) => {
      const { rows } = await c.query('INSERT INTO journal_draft (memo, lines, total, test, prepared_by) VALUES ($1, $2, $3, $4, $5) RETURNING id', [input.memo, JSON.stringify(input.lines), total, input.test, by.id]);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'ledger.journal_prepared', entityType: 'journal_draft', entityId: rows[0].id, requestId: meta.requestId, reason: input.memo, details: { total, test: input.test } });
      return { id: rows[0].id };
    });
  }

  private async mayPost(by: Principal, amount: number): Promise<void> {
    const ok = await this.access.checkAmount(by.id, 'ledger.journal.post', amount);
    if (!ok.allowed) throw new ForbiddenException(ok.reason ?? 'Above your limit.');
  }

  async decideDraft(by: Principal, id: string, approve: boolean, note: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const d = await waitingRow(c, 'SELECT * FROM journal_draft WHERE id = $1 FOR UPDATE', id, 'prepared', 'prepared_by', by.id);
      if (approve) await this.mayPost(by, Number(d.total));
      await c.query(`UPDATE journal_draft SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4 WHERE id = $1`, [id, approve ? 'posted' : 'rejected', by.id, note]);
      if (approve) {
        await c.query(LEDGER_LOCK);
        const j = (await c.query(`INSERT INTO journal (source_type, source_id, source_key, occurred_at, month, test, memo, draft_id) VALUES ('manual', $1, 'manual:' || $1, now(), $2, $3, $4, $1::uuid) RETURNING id`, [id, thisMonth(), d.test, d.memo])).rows[0].id;
        for (const l of d.lines) await c.query('INSERT INTO journal_line (journal_id, account, debit, credit) VALUES ($1, $2, $3, $4)', [j, l.account, l.debit, l.credit]);
      }
      await audit(c, { actorType: 'user', actorId: by.id, action: approve ? 'ledger.journal_posted' : 'ledger.journal_rejected', entityType: 'journal_draft', entityId: id, requestId: meta.requestId, reason: note, details: { total: Number(d.total) } });
    });
  }

  /* ---------- Supplier bills and payments ---------- */

  async supplierEntry(by: Principal, input: { supplierId: string; kind: string; amount: number; reference: string; dated: string; bookingReference: string; note: string }, meta: RequestMeta): Promise<{ id: string }> {
    return this.db.tx(async (c) => {
      if (!(await c.query('SELECT 1 FROM supplier WHERE id = $1', [input.supplierId])).rowCount) throw new BadRequestException('Choose a supplier.');
      let booking: { id: string; test: boolean } | null = null;
      if (input.bookingReference) {
        booking = (await c.query(`SELECT b.id, EXISTS (SELECT 1 FROM payment p WHERE p.booking_id = b.id AND p.status = 'captured' AND p.provider = 'sandbox') AS test FROM booking b WHERE b.reference = $1`, [input.bookingReference])).rows[0];
        if (!booking) throw new BadRequestException('No booking has this reference.');
      }
      const { rows } = await c.query(
        `INSERT INTO supplier_entry (supplier_id, booking_id, kind, amount, reference, dated, note, test, recorded_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (supplier_id, kind, lower(reference)) WHERE status <> 'rejected' DO NOTHING RETURNING id`,
        [input.supplierId, booking?.id ?? null, input.kind, input.amount, input.reference, input.dated, input.note, booking?.test ?? false, by.id],
      );
      if (!rows[0]) throw new ConflictException('This supplier already has an entry with this reference.');
      await audit(c, { actorType: 'user', actorId: by.id, action: 'supplier_entry.recorded', entityType: 'supplier_entry', entityId: rows[0].id, requestId: meta.requestId, details: { kind: input.kind, amount: input.amount, reference: input.reference } });
      return { id: rows[0].id };
    });
  }

  async decideSupplierEntry(by: Principal, id: string, approve: boolean, note: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const s = await waitingRow(c, 'SELECT * FROM supplier_entry WHERE id = $1 FOR UPDATE', id, 'recorded', 'recorded_by', by.id);
      if (approve) await this.mayPost(by, Number(s.amount));
      await c.query(`UPDATE supplier_entry SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4 WHERE id = $1`, [id, approve ? 'verified' : 'rejected', by.id, note]);
      await audit(c, { actorType: 'user', actorId: by.id, action: approve ? 'supplier_entry.verified' : 'supplier_entry.rejected', entityType: 'supplier_entry', entityId: id, requestId: meta.requestId, reason: note, details: { amount: Number(s.amount) } });
    });
  }

  /* ---------- Closing a month ---------- */

  private static async monthTotals(c: PoolClient, month: string): Promise<Record<string, [number, number]>> {
    return Object.fromEntries((await LedgerService.balances(c, month)).filter((b) => b.balance || b.testBalance).map((b) => [b.account, [b.balance, b.testBalance]]));
  }

  async requestClose(by: Principal, month: string, note: string, meta: RequestMeta): Promise<{ id: string }> {
    if (month >= thisMonth()) throw new BadRequestException('A month can be closed once it is over.');
    await this.attribution.refreshAll();
    await this.commission.sweep();
    const open = (await this.checks()).filter((k) => k.level === 'difference');
    if (open.some((k) => k.key === 'unposted')) throw new ConflictException('Some records are not in the ledger yet. Closing waits for them.');
    if (open.length && note.length < 3) throw new BadRequestException(`There are ${open.length} open differences. Explain them in the note; they are carried forward by name.`);
    return this.db.tx(async (c) => {
      await c.query(LEDGER_LOCK);
      const earlier = await c.query(`SELECT min(month) AS m FROM journal j WHERE j.month < $1 AND NOT EXISTS (SELECT 1 FROM ledger_period p WHERE p.month = j.month AND p.status = 'closed')`, [month]);
      if (earlier.rows[0].m) throw new ConflictException(`Close ${earlier.rows[0].m} first.`);
      const com = await c.query(`SELECT 1 FROM commission_entry e WHERE e.month <= $1 AND NOT EXISTS (SELECT 1 FROM commission_month_close k WHERE k.month = e.month AND k.status = 'closed') LIMIT 1`, [month]);
      if (com.rowCount) throw new ConflictException('Close the commission month first (Commissions, Earnings).');
      const totals = await LedgerService.monthTotals(c, month);
      if (!Object.keys(totals).length) throw new BadRequestException('Nothing was recorded in that month.');
      const { rows } = await c.query(
        `INSERT INTO ledger_period (month, totals, open_items, note, requested_by) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (month) WHERE status IN ('requested', 'closed') DO NOTHING RETURNING id`,
        [month, JSON.stringify(totals), JSON.stringify(open), note, by.id],
      );
      if (!rows[0]) throw new ConflictException('This month is already closed or waiting to be closed.');
      await audit(c, { actorType: 'user', actorId: by.id, action: 'ledger.close_requested', entityType: 'ledger_period', entityId: month, requestId: meta.requestId, reason: note || null, details: { differences: open.length } });
      return { id: rows[0].id };
    });
  }

  async decideClose(by: Principal, id: string, approve: boolean, note: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      await c.query(LEDGER_LOCK);
      const p = await waitingRow(c, 'SELECT * FROM ledger_period WHERE id = $1 FOR UPDATE', id, 'requested', 'requested_by', by.id);
      if (approve) {
        const now = await LedgerService.monthTotals(c, p.month);
        const same = Object.keys(now).length === Object.keys(p.totals).length && Object.entries(now).every(([k, v]) => p.totals[k]?.[0] === v[0] && p.totals[k]?.[1] === v[1]);
        if (!same) throw new ConflictException('The figures changed since closing was asked. Turn this down and ask again.');
      }
      await c.query(`UPDATE ledger_period SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4 WHERE id = $1`, [id, approve ? 'closed' : 'rejected', by.id, note]);
      await audit(c, { actorType: 'user', actorId: by.id, action: approve ? 'ledger.month_closed' : 'ledger.close_rejected', entityType: 'ledger_period', entityId: p.month, requestId: meta.requestId, reason: note, details: { openItems: p.open_items.length } });
    });
  }

  /* ---------- Exports ---------- */

  private tooMany(rows: unknown[]): void {
    if (rows.length > MAX_EXPORT) throw new BadRequestException('That is too much for one file. Choose a shorter time.');
  }

  async exportLedger(by: Principal, month: string, meta: RequestMeta): Promise<Buffer> {
    await this.sweep();
    return this.db.tx(async (c) => {
      const { rows } = await c.query(
        `SELECT j.id, to_char(j.occurred_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, j.month, j.source_type, j.memo, j.test, a.no, a.name, u.display_name, u.member_code, l.debit, l.credit
           FROM journal j JOIN journal_line l ON l.journal_id = j.id JOIN ledger_account a ON a.code = l.account LEFT JOIN app_user u ON u.id = l.party_id WHERE j.month = $1 ORDER BY j.id, l.id LIMIT ${MAX_EXPORT + 1}`,
        [month],
      );
      this.tooMany(rows);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'ledger.exported', entityType: 'ledger_period', entityId: month, requestId: meta.requestId, details: { lines: rows.length } });
      return csv([
        ['Journal', 'Date', 'Finance month', 'Source', 'Memo', 'Money', 'Account number', 'Account', 'Person', 'Member ID', 'Debit', 'Credit'],
        ...rows.map((r) => [Number(r.id), r.day, r.month, r.source_type, r.memo, r.test ? 'test' : 'real', r.no, r.name, r.display_name, r.member_code, rupees(r.debit), rupees(r.credit)]),
      ]);
    });
  }

  async exportAudit(by: Principal, from: string, to: string, meta: RequestMeta): Promise<Buffer> {
    return this.db.tx(async (c) => {
      const { rows } = await c.query(
        `SELECT e.*, u.display_name FROM audit_event e LEFT JOIN app_user u ON u.id::text = e.actor_id WHERE e.occurred_at >= $1::date::timestamp AT TIME ZONE 'Asia/Kolkata' AND e.occurred_at < ($2::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata' ORDER BY e.id LIMIT ${MAX_EXPORT + 1}`,
        [from, to],
      );
      this.tooMany(rows);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'audit.exported', entityType: 'audit_event', requestId: meta.requestId, details: { from, to, rows: rows.length } });
      return csv([
        ['Number', 'Time (UTC)', 'Who', 'Person', 'Action', 'On', 'Which', 'Reason', 'Details'],
        ...rows.map((r) => [Number(r.id), r.occurred_at.toISOString(), r.actor_type, r.display_name, r.action, r.entity_type, r.entity_id, r.reason, JSON.stringify(r.details)]),
      ]);
    });
  }
}
