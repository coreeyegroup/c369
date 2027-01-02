/**
 * Payout batches (0.29.0, DEC-40, build plan Phase 6): prepared by one person, approved by a second, released by a third,
 * sent to the payout company, and settled only when the bank statement shows them.
 * - Preparing takes exactly the earnings that are payable now; an earning sits in one live payout at most.
 * - At release every payee is checked again. A new hold, changed bank details or a smaller amount leaves that person out; the
 *   amount never grows after approval.
 * - Each payout is sent with its own id as the key. When no answer came we ask first, then send again with the same key.
 *   Only the company's own "no" makes it failed; then, or when the bank returns it, the earnings are free to be paid again,
 *   but not to the same account until someone allows it.
 * Must never: send real money through a provider that is not live, mix test and real money, let anyone approve or release a
 *   batch they prepared or are paid in, or guess what happened to a payment.
 * Consumers: FinanceController, the payout timer.
 */
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { BankLineRow, PayoutBatchRow, PayoutDesk, PayoutItemRow, PayoutProgramme } from '@c369/contracts';
import { COMMISSION_LOCK, CommissionService } from '../commission/commission.service';
import { audit } from '../common/audit';
import { every } from '../common/jobs';
import { CONFIG, type Config } from '../config';
import { DatabaseService } from '../db/database.service';
import { AccessService } from '../identity/access.service';
import type { Principal, RequestMeta } from '../identity/identity.service';
import { inr } from '../payments/books';
import { AttributionService } from '../programme/attribution.service';
import { PAYOUT_LOCK, iso, loadFinanceSettings, waitingRow, type Q } from './finance.common';
import { loadPayables } from './payables';
import { PayeeService } from './payee.service';
import { PAYOUT_PROVIDER, type PayoutProvider, type PayoutResult, type StatementLine } from './payout.provider';

const BATCH = 'SELECT * FROM payout_batch WHERE id = $1 FOR UPDATE';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

@Injectable()
export class PayoutService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(PAYOUT_PROVIDER) private readonly provider: PayoutProvider,
    @Inject(AccessService) private readonly access: AccessService,
    @Inject(PayeeService) private readonly payees: PayeeService,
    @Inject(AttributionService) private readonly attribution: AttributionService,
    @Inject(CommissionService) private readonly commission: CommissionService,
  ) {}

  onModuleInit(): void {
    this.timer = every(this.db.pool, 'payouts', this.cfg.payments.sweepSeconds, () => this.processDue());
  }
  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Brings eligibility and commissions up to date, so a refund made a moment ago is already taken off. */
  private async refresh(): Promise<void> {
    await this.attribution.refreshAll();
    await this.commission.sweep();
  }

  /* ---------- Prepare, approve, release ---------- */

  async prepare(by: Principal, input: { programme: PayoutProgramme; test: boolean; note: string }, meta: RequestMeta): Promise<{ id: string; number: string; paid: number; leftOut: number }> {
    if (this.provider.name === 'off') throw new ConflictException('Payouts are off on this server.');
    if (!input.test && !this.provider.live) throw new ConflictException('Real payouts are not open: no live payout company is connected. That needs the owner’s approval first.');
    if (input.test && this.provider.live) throw new ConflictException('Test earnings are never paid through a live payout company.');
    await this.refresh();
    return this.db.tx(async (c) => {
      await c.query(COMMISSION_LOCK);
      await c.query(PAYOUT_LOCK);
      const s = await loadFinanceSettings(c);
      const bps = input.programme === 'member' ? s.withholding_member_bps : s.withholding_freelancer_bps;
      if (bps === null && !input.test) throw new ConflictException('Set the tax to withhold first, as your CA decides (0% is a decision too).');
      const all = (await loadPayables(c, input.programme, s)).filter((p) => p.test === input.test);
      const pay = all.filter((p) => !p.blocked);
      if (!pay.length) throw new ConflictException('Nobody can be paid now. The list shows why for each person.');
      if (pay.some((p) => p.userId === by.id)) throw new ForbiddenException('You would be paid in this batch, so someone else must prepare it.');
      const batch = (await c.query(
        `INSERT INTO payout_batch (number, programme, test, provider, note, prepared_by) VALUES ('PAY-' || lpad(nextval('payout_batch_seq')::text, 4, '0'), $1, $2, $3, $4, $5) RETURNING id, number`,
        [input.programme, input.test, this.provider.name, input.note, by.id],
      )).rows[0];
      for (const p of pay) {
        if (p.sources.reduce((n, x) => n + x.amount, 0) !== p.amount) throw new Error(`payout sources do not add up for ${p.userId}`);
        const withheld = Number((BigInt(p.amount) * BigInt(bps ?? 0) + 5000n) / 10000n); // half up, in whole paise
        const item = (await c.query(
          `INSERT INTO payout_item (batch_id, user_id, account_id, gross, withholding_bps, withheld, net) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
          [batch.id, p.userId, p.accountId, p.amount, bps ?? 0, withheld, p.amount - withheld],
        )).rows[0].id;
        const [col, type] = input.programme === 'member' ? ['commission_entry_id', 'bigint'] : ['work_assignment_id', 'uuid'];
        await c.query(`INSERT INTO payout_source (item_id, ${col}, amount) SELECT $1, x.id, x.n FROM unnest($2::${type}[], $3::bigint[]) AS x (id, n)`, [item, p.sources.map((x) => x.id), p.sources.map((x) => x.amount)]);
      }
      const total = pay.reduce((n, p) => n + p.amount, 0);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'payout.prepared', entityType: 'payout_batch', entityId: batch.id, requestId: meta.requestId, reason: input.note, details: { number: batch.number, programme: input.programme, test: input.test, people: pay.length, total } });
      return { id: batch.id, number: batch.number, paid: pay.length, leftOut: all.length - pay.length };
    });
  }

  private static async gross(c: PoolClient, id: string): Promise<{ total: number; people: string[] }> {
    const { rows } = await c.query('SELECT user_id, gross FROM payout_item WHERE batch_id = $1', [id]);
    return { total: rows.reduce((n, r) => n + Number(r.gross), 0), people: rows.map((r) => r.user_id) };
  }
  private async mayMove(c: PoolClient, by: Principal, id: string, permission: string): Promise<number> {
    const { total, people } = await PayoutService.gross(c, id);
    if (people.includes(by.id)) throw new ForbiddenException('You are paid in this batch, so someone else must do this.');
    const ok = await this.access.checkAmount(by.id, permission, total);
    if (!ok.allowed) throw new ForbiddenException(ok.reason ?? 'Above your limit.');
    return total;
  }
  private static async drop(c: PoolClient, id: string, reason: string): Promise<void> {
    await c.query(`UPDATE payout_source SET active = false WHERE active AND item_id = $1`, [id]);
    await c.query(`UPDATE payout_item SET status = 'skipped', reason = $2 WHERE id = $1`, [id, reason]);
  }
  private static async dropAll(c: PoolClient, batchId: string, reason: string): Promise<void> {
    for (const r of (await c.query('SELECT id FROM payout_item WHERE batch_id = $1', [batchId])).rows) await PayoutService.drop(c, r.id, reason);
  }

  async decide(by: Principal, id: string, approve: boolean, note: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const b = await waitingRow(c, BATCH, id, 'prepared', 'prepared_by', by.id);
      const total = approve ? await this.mayMove(c, by, id, 'payouts.batch.approve') : 0;
      await c.query(`UPDATE payout_batch SET status = $2, approved_by = $3, approved_at = now(), approval_note = $4 WHERE id = $1`, [id, approve ? 'approved' : 'rejected', by.id, note]);
      if (!approve) await PayoutService.dropAll(c, id, 'The batch was turned down');
      await audit(c, { actorType: 'user', actorId: by.id, action: approve ? 'payout.approved' : 'payout.rejected', entityType: 'payout_batch', entityId: id, requestId: meta.requestId, reason: note, details: { number: b.number, total } });
    });
  }

  /** Takes a batch back before release; its earnings are free again. */
  async withdraw(by: Principal, id: string, note: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const b = (await c.query(BATCH, [id])).rows[0];
      if (!b) throw new NotFoundException('Not found.');
      if (!['prepared', 'approved'].includes(b.status)) throw new ConflictException('This batch can no longer be withdrawn.');
      await c.query(`UPDATE payout_batch SET status = 'cancelled' WHERE id = $1`, [id]);
      await PayoutService.dropAll(c, id, 'The batch was withdrawn');
      await audit(c, { actorType: 'user', actorId: by.id, action: 'payout.withdrawn', entityType: 'payout_batch', entityId: id, requestId: meta.requestId, reason: note, details: { number: b.number } });
    });
  }

  async release(by: Principal, id: string, note: string, meta: RequestMeta): Promise<{ sent: number; leftOut: number }> {
    await this.refresh();
    const out = await this.db.tx(async (c) => {
      await c.query(COMMISSION_LOCK);
      await c.query(PAYOUT_LOCK);
      const b = (await c.query(BATCH, [id])).rows[0];
      if (!b) throw new NotFoundException('Not found.');
      if (b.status !== 'approved') throw new ConflictException(b.status === 'prepared' ? 'This batch is not approved yet.' : 'This batch is already finished or sent.');
      if (b.prepared_by === by.id || b.approved_by === by.id) throw new ForbiddenException('A third person must release it: not who prepared or approved it.');
      if (b.provider !== this.provider.name || (!b.test && !this.provider.live)) throw new ConflictException('The payout company has changed since this batch was prepared. Withdraw it and prepare it again.');
      const total = await this.mayMove(c, by, id, 'payouts.batch.release');
      await c.query(`UPDATE payout_batch SET status = 'released', released_by = $2, released_at = now() WHERE id = $1`, [id, by.id]);
      const now = new Map((await loadPayables(c, b.programme, await loadFinanceSettings(c), { batchId: id })).filter((p) => p.test === b.test).map((p) => [p.userId, p]));
      const items = (await c.query(
        `SELECT i.id, i.user_id, i.account_id, i.gross, ARRAY(SELECT coalesce(s.commission_entry_id::text, s.work_assignment_id::text) FROM payout_source s WHERE s.item_id = i.id) AS sources FROM payout_item i WHERE i.batch_id = $1`,
        [id],
      )).rows;
      const sent: string[] = [];
      for (const i of items) {
        const p = now.get(i.user_id);
        const free = new Set(p?.sources.map((x) => x.id)); // the very earnings that were approved, not newer ones in their place
        const why = !p || p.amount < Number(i.gross) ? `Less is payable now (${inr(Math.max(0, p?.amount ?? 0))})`
          : !i.sources.every((x: string) => free.has(x)) ? 'An approved sale is held or changed'
          : (p.blocked ?? (p.accountId !== i.account_id ? 'The bank details changed after approval' : null));
        if (why) await PayoutService.drop(c, i.id, why);
        else sent.push(i.id);
      }
      await c.query(`UPDATE payout_item SET status = 'submitted', submitted_at = now(), next_attempt_at = now() WHERE id = ANY($1)`, [sent]);
      await c.query(`INSERT INTO payout_event (item_id, kind) SELECT unnest($1::uuid[]), 'sent'`, [sent]);
      await PayoutService.finish(c, id);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'payout.released', entityType: 'payout_batch', entityId: id, requestId: meta.requestId, reason: note, details: { number: b.number, approved: total, sent: sent.length, leftOut: items.length - sent.length } });
      return { sent: sent.length, leftOut: items.length - sent.length };
    });
    await this.processDue(5000); // the first ones now; the timer sends the rest
    return out;
  }

  /* ---------- Sending ---------- */

  /** Sends what is due, one by one, until done or ms have passed. */
  async processDue(ms = 50_000): Promise<number> {
    const until = Date.now() + ms;
    const { rows } = await this.db.pool.query(
      `SELECT i.id FROM payout_item i JOIN payout_batch b ON b.id = i.batch_id WHERE i.status = 'submitted' AND i.next_attempt_at <= now() AND b.provider = $1 ORDER BY i.next_attempt_at LIMIT 2000`,
      [this.provider.name],
    );
    let n = 0;
    for (const r of rows) {
      if (Date.now() > until) break;
      await this.execute(r.id);
      n++;
    }
    return n;
  }

  private async execute(id: string): Promise<void> {
    const i = await this.db.tx(async (c) => {
      const r = (await c.query(
        `SELECT i.*, a.holder_name, a.number_sealed, a.ifsc, b.number FROM payout_item i JOIN payee_account a ON a.id = i.account_id JOIN payout_batch b ON b.id = i.batch_id
          WHERE i.id = $1 AND i.status = 'submitted' AND i.next_attempt_at <= now() FOR UPDATE OF i SKIP LOCKED`,
        [id],
      )).rows[0];
      if (r) await c.query(`UPDATE payout_item SET attempts = attempts + 1, next_attempt_at = now() + make_interval(mins => least(60, power(2, least(attempts, 6))::int)) WHERE id = $1`, [id]);
      return r;
    });
    if (!i) return;
    let res: PayoutResult;
    try {
      res = i.attempts > 0 ? await this.provider.fetch(id) : { status: 'unknown', ref: null };
      if (res.status === 'unknown') res = await this.provider.send({ key: id, amount: Number(i.net), holder: i.holder_name, accountNumber: this.payees.accountNumber(i.number_sealed), ifsc: i.ifsc, narration: `LinkUp369 ${i.number}` });
    } catch (e) {
      res = { status: 'unknown', ref: null, error: (e as Error).message };
    }
    await this.db.tx(async (c) => {
      const open = (await c.query(`SELECT batch_id FROM payout_item WHERE id = $1 AND status = 'submitted' FOR UPDATE`, [id])).rows[0];
      if (!open) return; // the bank statement was faster
      if (res.status === 'processed') {
        await c.query(`UPDATE payout_item SET status = 'processed', processed_at = now(), provider_ref = $2, last_error = NULL WHERE id = $1`, [id, res.ref]);
        await PayoutService.event(c, id, 'processed', { ref: res.ref });
      } else if (res.status === 'failed') {
        await c.query(`UPDATE payout_item SET status = 'failed', reason = $2, provider_ref = $3, last_error = NULL WHERE id = $1`, [id, res.error ?? 'Refused by the payout company', res.ref]);
        await PayoutService.event(c, id, 'failed', { error: res.error ?? '' });
        await c.query('UPDATE payout_source SET active = false WHERE active AND item_id = $1', [id]);
        await PayoutService.finish(c, open.batch_id);
      } else {
        await c.query(`UPDATE payout_item SET last_error = $2, provider_ref = coalesce($3, provider_ref) WHERE id = $1`, [id, (res.error ?? `The payout company says ${res.status}`).slice(0, 300), res.ref]);
      }
    });
  }

  private static event(c: PoolClient, id: string, kind: string, details: Record<string, unknown>) {
    return c.query('INSERT INTO payout_event (item_id, kind, details) VALUES ($1, $2, $3)', [id, kind, JSON.stringify(details)]);
  }
  private static finish(c: PoolClient, batchId: string) {
    return c.query(`UPDATE payout_batch SET status = 'closed', closed_at = now() WHERE id = $1 AND status = 'released' AND NOT EXISTS (SELECT 1 FROM payout_item WHERE batch_id = $1 AND status IN ('waiting', 'submitted', 'processed'))`, [batchId]);
  }

  /* ---------- The bank statement ---------- */

  async importStatement(by: Principal, from: string, to: string, meta: RequestMeta): Promise<{ lines: number; matched: number; problems: number; known: number }> {
    const lines = (await this.provider.statement(from, to)).sort((a, b) => Number(a.kind === 'return') - Number(b.kind === 'return'));
    const n = { lines: lines.length, matched: 0, problems: 0, known: 0 };
    await this.db.tx(async (c) => {
      await c.query(PAYOUT_LOCK);
      for (const l of lines) {
        const seen = await c.query('SELECT 1 FROM payout_bank_line WHERE provider = $1 AND line_id = $2', [this.provider.name, l.lineId]);
        if (seen.rowCount) n.known++;
        else if (await this.match(c, l, by.id)) n.matched++;
        else n.problems++;
      }
      await audit(c, { actorType: 'user', actorId: by.id, action: 'payout.statement_imported', entityType: 'payout_bank_line', requestId: meta.requestId, details: { from, to, ...n } });
    });
    return n;
  }

  private async match(c: PoolClient, l: StatementLine, by: string): Promise<boolean> {
    const i = UUID.test(l.key) ? (await c.query(`SELECT i.id, i.batch_id, i.status, i.net FROM payout_item i JOIN payout_batch b ON b.id = i.batch_id WHERE i.id = $1 AND b.provider = $2 FOR UPDATE OF i`, [l.key, this.provider.name])).rows[0] : null;
    const problem = !i ? 'No payout of ours has this key'
      : Number(i.net) !== l.amount ? `Ours is ${inr(Number(i.net))}, the bank shows ${inr(l.amount)}`
      : l.kind === 'payout' && !['submitted', 'processed'].includes(i.status) ? (['settled', 'returned'].includes(i.status) ? 'The bank shows this payout twice' : 'The bank paid a payout we hold as not paid')
      : l.kind === 'return' && i.status !== 'settled' ? 'The bank returned a payout we do not hold as paid'
      : null;
    await c.query(
      `INSERT INTO payout_bank_line (provider, line_id, kind, payout_key, bank_ref, amount, booked_on, match_status, item_id, note, imported_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [this.provider.name, l.lineId, l.kind, l.key, l.bankRef, l.amount, l.bookedOn, !problem ? 'matched' : i ? 'mismatch' : 'unknown', i?.id ?? null, problem ?? '', by],
    );
    if (problem) return false;
    if (l.kind === 'payout') {
      await c.query(`UPDATE payout_item SET status = 'settled', settled_at = now(), bank_ref = $2, last_error = NULL WHERE id = $1`, [i.id, l.bankRef]);
      await PayoutService.event(c, i.id, 'settled', { bankRef: l.bankRef, bookedOn: l.bookedOn });
      await PayoutService.finish(c, i.batch_id);
    } else {
      await c.query(`UPDATE payout_item SET status = 'returned', reason = 'The bank sent it back' WHERE id = $1`, [i.id]);
      await PayoutService.event(c, i.id, 'returned', { bankRef: l.bankRef, bookedOn: l.bookedOn });
      await c.query('UPDATE payout_source SET active = false WHERE active AND item_id = $1', [i.id]);
    }
    return true;
  }

  /** A person explains a line that did not fit, after dealing with it. */
  async resolve(by: Principal, of: string, id: string, note: string, meta: RequestMeta): Promise<void> {
    const table = of === 'payout' ? 'payout_bank_line' : of === 'settlement' ? 'settlement_line' : null;
    if (!table) throw new BadRequestException('Unknown kind of line.');
    await this.db.tx(async (c) => {
      const r = await c.query(`UPDATE ${table} SET resolved_by = $2, resolved_at = now(), resolution = $3 WHERE id = $1 AND match_status <> 'matched' AND resolved_at IS NULL`, [id, by.id, note]);
      if (!r.rowCount) throw new ConflictException('This line is already dealt with.');
      await audit(c, { actorType: 'user', actorId: by.id, action: `${of}.line_resolved`, entityType: table, entityId: id, requestId: meta.requestId, reason: note });
    });
  }

  /** Allows paying the same account again after a payout failed or came back. */
  async allowRetry(by: Principal, itemId: string, note: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const r = await c.query(`UPDATE payout_item SET retry_by = $2, retry_note = $3 WHERE id = $1 AND status IN ('failed', 'returned') AND retry_by IS NULL AND user_id <> $2`, [itemId, by.id, note]);
      if (!r.rowCount) throw new ConflictException('This payout does not wait for that.');
      await audit(c, { actorType: 'user', actorId: by.id, action: 'payout.retry_allowed', entityType: 'payout_item', entityId: itemId, requestId: meta.requestId, reason: note });
    });
  }

  /* ---------- The desk ---------- */

  async desk(by: Principal): Promise<PayoutDesk> {
    const q = this.db.pool;
    const settings = await loadFinanceSettings(q);
    const sees = by.permissions.includes('payouts.read');
    if (sees) await this.refresh();
    return {
      provider: this.provider.name, live: this.provider.live, settings,
      payables: sees ? [...(await loadPayables(q, 'member', settings)), ...(await loadPayables(q, 'freelancer', settings))].map(({ accountId: _a, last4: _l, sources: _s, ...p }) => p) : [],
      batches: sees ? await PayoutService.batches(q) : [],
      problems: sees ? await PayoutService.problems(q) : [],
      accounts: by.permissions.includes('members.kyc.approve') ? await this.payees.accounts() : null,
    };
  }

  private static async batches(q: Q): Promise<PayoutBatchRow[]> {
    const { rows } = await q.query(
      `SELECT b.*, p.display_name AS prepared_name, a.display_name AS approved_name, r.display_name AS released_name FROM payout_batch b JOIN app_user p ON p.id = b.prepared_by LEFT JOIN app_user a ON a.id = b.approved_by LEFT JOIN app_user r ON r.id = b.released_by
        ORDER BY b.status IN ('prepared', 'approved', 'released') DESC, b.prepared_at DESC LIMIT 50`,
    );
    const items = (await q.query(
      `SELECT i.*, u.display_name, u.member_code, a.last4, a.ifsc FROM payout_item i JOIN app_user u ON u.id = i.user_id JOIN payee_account a ON a.id = i.account_id WHERE i.batch_id = ANY($1) ORDER BY i.gross DESC, u.display_name`,
      [rows.map((r) => r.id)],
    )).rows;
    const of = new Map<string, PayoutItemRow[]>(rows.map((r) => [r.id, []]));
    for (const i of items) {
      of.get(i.batch_id)!.push({
        id: i.id, userId: i.user_id, name: i.display_name, memberCode: i.member_code, accountLast4: i.last4, ifsc: i.ifsc, gross: Number(i.gross), withheld: Number(i.withheld), net: Number(i.net), status: i.status, reason: i.reason, bankRef: i.bank_ref,
        lastError: i.last_error, submittedAt: iso(i.submitted_at), settledAt: iso(i.settled_at), retryAllowed: i.retry_by !== null,
      });
    }
    return rows.map((b) => {
      const list = of.get(b.id)!;
      const sum = (k: 'gross' | 'withheld' | 'net') => list.reduce((n, i) => n + i[k], 0);
      return {
        id: b.id, number: b.number, programme: b.programme, test: b.test, status: b.status, note: b.note, preparedBy: b.prepared_name, preparedById: b.prepared_by, preparedAt: b.prepared_at.toISOString(), approvedBy: b.approved_name, approvedById: b.approved_by,
        approvalNote: b.approval_note, releasedBy: b.released_name, releasedAt: iso(b.released_at), gross: sum('gross'), withheld: sum('withheld'), net: sum('net'), items: list,
      };
    });
  }

  private static async problems(q: Q): Promise<BankLineRow[]> {
    const { rows } = await q.query(
      `SELECT l.id, 'payout' AS of, l.kind, l.bank_ref, l.amount, to_char(l.booked_on, 'YYYY-MM-DD') AS day, l.note, u.display_name FROM payout_bank_line l LEFT JOIN payout_item i ON i.id = l.item_id LEFT JOIN app_user u ON u.id = i.user_id WHERE l.match_status <> 'matched' AND l.resolved_at IS NULL
       UNION ALL
       SELECT s.id, 'settlement', s.kind, s.settlement_id, s.amount, to_char(s.settled_on, 'YYYY-MM-DD'), s.note, NULL FROM settlement_line s WHERE s.match_status <> 'matched' AND s.resolved_at IS NULL
       ORDER BY day LIMIT 200`,
    );
    return rows.map((r) => ({ id: r.id, of: r.of, kind: r.kind, bankRef: r.bank_ref, amount: Number(r.amount), bookedOn: r.day, note: r.note, payee: r.display_name }));
  }
}
