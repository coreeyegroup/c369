/**
 * Payments (0.23.0, DEC-33, build plan Phase 3).
 * - The server fixes every amount (deposit, full, balance) from the booking's value and what was paid; the client
 *   only picks an option. One open online payment per booking; a new one closes the older order.
 * - Provider events are verified over the raw body, stored as evidence, and processed once per event id (advisory
 *   lock + unique key). State only moves forward: a capture is never undone by a late "failed", a repeat or a delayed
 *   event changes nothing, and a capture for a booking that is no longer live never revives it: the money is
 *   recorded, flagged for a person and a refund is requested. Seats are never touched here, so a late capture
 *   cannot oversell a departure.
 * - When the Customer returns from the payment page, the result is asked from the provider (server to server); the
 *   return address itself proves nothing. Open orders past their time are queried before they are closed.
 * - Offline payments (bank transfer, UPI, cash, cheque) are recorded by one person and count only after a second
 *   person verifies them.
 * - Reconciliation imports the provider's settlement lines and matches them to payments and refunds.
 * Payment state is separate from supplier confirmation (booking.status) and delivery (booking.fulfillment).
 * Must never: accept an amount from the client, count an unverified or uncaptured payment, store card or bank
 * numbers, or run with a live provider (none is wired; AGENTS.md §4 rule 7).
 * Consumers: PaymentController, BookingService (money on every booking view).
 */
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { BookingMoney } from '@c369/contracts';
import { audit } from '../common/audit';
import { CONFIG, type Config } from '../config';
import { DatabaseService } from '../db/database.service';
import type { Principal, RequestMeta } from '../identity/identity.service';
import { inScope } from '../identity/policy';
import { NotifyService } from '../notify/notify.service';
import { loadBookingSettings } from '../catalog/catalog.service';
import { inr, refundable, totalsOf } from './books';
import { DocumentService } from './document.service';
import { creditOf, dueOf, netPaid, payOptions, todayIst } from './money';
import { PAYMENT_PROVIDER, type PaymentProvider, type ProviderEvent } from './provider';
import { RefundService } from './refund.service';
import { SandboxProvider } from './sandbox.provider';

const sha = (s: string) => createHash('sha256').update(s).digest();
export type Proof = { user?: Principal; token?: string; email?: string };
const LIVE = ['confirmed', 'pending_confirmation'];

/** The money panel of one booking (also used by BookingService.load). */
export async function moneyOf(q: Pool | PoolClient, bookingId: string, cfg: Config): Promise<BookingMoney> {
  const s = await loadBookingSettings(q);
  const { rows } = await q.query(`SELECT b.status, to_char(d.start_date, 'YYYY-MM-DD') AS start_date FROM booking b JOIN departure d ON d.id = b.departure_id WHERE b.id = $1`, [bookingId]);
  const b = rows[0];
  const t = await totalsOf(q, bookingId);
  const today = todayIst();
  const o = payOptions(t, { depositPercent: s.deposit_percent, startDate: b.start_date, balanceDueDays: s.balance_due_days, today });
  let closedReason: string | null = null;
  if (cfg.payments.provider === 'off') closedReason = 'Online payment is not open yet. Our team will send you bank transfer details.';
  else if (!s.online_payments) closedReason = 'Online payment is switched off for now. Our team will send you payment details.';
  else if (b.status === 'pending_confirmation' && !s.pay_before_confirmation) closedReason = 'You can pay once we confirm your booking.';
  else if (!LIVE.includes(b.status)) closedReason = dueOf(t) > 0 ? 'This booking is not open for payment.' : null;
  else if (b.start_date < today) closedReason = dueOf(t) > 0 ? 'The trip has started; please contact us to settle the balance.' : null;
  return {
    value: t.value, paid: t.paid, refunded: t.refunded, disputed: t.disputed, due: dueOf(t), credit: creditOf(t), depositAmount: o.deposit, balanceDueDate: o.balanceDueDate,
    options: closedReason ? [] : o.options, closedReason, sandbox: cfg.payments.provider === 'sandbox',
  };
}

@Injectable()
export class PaymentService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private sweeping = false;
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @Inject(NotifyService) private readonly notify: NotifyService,
    @Inject(DocumentService) private readonly docs: DocumentService,
    @Inject(RefundService) private readonly refunds: RefundService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.sweep().catch((e) => console.error(JSON.stringify({ level: 'error', msg: 'payment sweep failed', error: (e as Error).message }))), this.cfg.payments.sweepSeconds * 1000);
    this.timer.unref();
  }
  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  get sandbox(): SandboxProvider | null {
    return this.provider instanceof SandboxProvider ? this.provider : null;
  }

  /* ---------- Who may pay: the Customer, the guest-token holder, or the guest by checkout email ---------- */

  async bookingFor(ref: string, proof: Proof): Promise<{ id: string; reference: string }> {
    const { rows } = await this.db.pool.query('SELECT id, reference, customer_id::text, guest_token_hash, lookup_hash FROM booking WHERE reference = $1', [ref.trim().toUpperCase()]);
    const b = rows[0];
    const hidden = new NotFoundException('Booking not found.');
    if (!b) throw hidden;
    const own = proof.user && b.customer_id === proof.user.id;
    const guest = !b.customer_id && proof.token && b.guest_token_hash?.length === 32 && timingSafeEqual(b.guest_token_hash, sha(proof.token));
    const byEmail = proof.email && b.lookup_hash?.length === 32 && timingSafeEqual(b.lookup_hash, sha(proof.email.trim().toLowerCase()));
    const staff = proof.user?.permissions.includes('bookings.read') && inScope(proof.user.scopes['bookings.read'], proof.user.id, { ownerId: b.customer_id });
    if (!own && !guest && !byEmail && !staff) throw hidden;
    return { id: b.id, reference: b.reference };
  }

  /* ---------- Online payment ---------- */

  async start(ref: string, proof: Proof, option: 'deposit' | 'full' | 'balance'): Promise<{ paymentId: string; checkoutUrl: string; amount: number }> {
    if (this.cfg.payments.provider === 'off') throw new ServiceUnavailableException('Online payment is not open yet. Our team will send you bank transfer details.');
    const b = await this.bookingFor(ref, proof);
    const s = await loadBookingSettings(this.db.pool);
    const old: string[] = [];
    const created = await this.db.tx(async (c) => {
      await c.query('SELECT 1 FROM booking WHERE id = $1 FOR UPDATE', [b.id]);
      const m = await moneyOf(c, b.id, this.cfg);
      if (m.closedReason) throw new ConflictException(m.closedReason);
      const pick = m.options.find((o) => o.option === option);
      if (!pick) throw new ConflictException(m.due === 0 ? 'Nothing is due on this booking.' : 'That payment option is not offered now. Refresh the page.');
      const prev = await c.query(`UPDATE payment SET status = 'expired', updated_at = now() WHERE booking_id = $1 AND status = 'created' RETURNING provider_order_id`, [b.id]);
      for (const r of prev.rows) if (r.provider_order_id) old.push(r.provider_order_id);
      const { rows } = await c.query(
        `INSERT INTO payment (booking_id, purpose, method, amount, provider, status, expires_at, created_by) VALUES ($1, $2, 'online', $3, $4, 'created', now() + make_interval(mins => $5), $6) RETURNING id, expires_at`,
        [b.id, option, pick.amount, this.provider.name, s.payment_minutes, proof.user?.id ?? null],
      );
      return { id: rows[0].id as string, expiresAt: rows[0].expires_at as Date, amount: pick.amount };
    });
    for (const o of old) await this.provider.cancelOrder(o).catch(() => undefined);
    try {
      const order = await this.provider.createOrder({ amount: created.amount, currency: 'INR', receipt: created.id, expiresAt: created.expiresAt, returnUrl: `${this.cfg.publicUrl}/booking/${b.reference}` });
      await this.db.pool.query('UPDATE payment SET provider_order_id = $2, updated_at = now() WHERE id = $1', [created.id, order.orderId]);
      return { paymentId: created.id, checkoutUrl: order.checkoutUrl, amount: created.amount };
    } catch (e) {
      await this.db.pool.query(`UPDATE payment SET status = 'failed', note = $2, updated_at = now() WHERE id = $1`, [created.id, `Could not open the payment page: ${String((e as Error).message).slice(0, 200)}`]);
      throw new ServiceUnavailableException('The payment page could not be opened. Please try again in a few minutes.');
    }
  }

  /** The sandbox page reads its order (amount and booking) to show the tester. */
  async sandboxOrder(orderId: string): Promise<{ orderId: string; amount: number; reference: string; status: string; tourTitle: string }> {
    if (!this.sandbox) throw new NotFoundException('Not found.');
    const { rows } = await this.db.pool.query(
      `SELECT p.amount, b.reference, t.status, v.title FROM payment p JOIN booking b ON b.id = p.booking_id JOIN tour_version v ON v.id = b.version_id
         JOIN sandbox_txn t ON t.id = p.provider_order_id WHERE p.provider = 'sandbox' AND p.provider_order_id = $1`,
      [orderId],
    );
    if (!rows[0]) throw new NotFoundException('This test payment page does not exist.');
    return { orderId, amount: Number(rows[0].amount), reference: rows[0].reference, status: rows[0].status, tourTitle: rows[0].title };
  }

  /** The tester's choice on the sandbox page, delivered through the same webhook path a provider uses. */
  async sandboxPay(orderId: string, outcome: 'success' | 'failure' | 'abandon'): Promise<{ reference: string; outcome: string }> {
    const sb = this.sandbox;
    if (!sb) throw new NotFoundException('Not found.');
    const order = await this.sandboxOrder(orderId);
    const ev = await sb.simulate(orderId, outcome);
    if (ev) await this.webhook(Buffer.from(ev.raw), { 'x-c369-signature': ev.signature });
    return { reference: order.reference, outcome: ev ? outcome : 'abandon' };
  }

  /** Called by the provider (and the sandbox). Returns what happened; a bad signature is kept as evidence and refused. */
  async webhook(raw: Buffer, headers: Record<string, string | string[] | undefined>): Promise<{ ok: boolean; outcome: string }> {
    const e = this.provider.verifyEvent(raw, headers);
    if (!e) {
      let payload: unknown = { raw: raw.toString('utf8').slice(0, 4000) };
      try {
        payload = JSON.parse(raw.toString('utf8'));
      } catch {
        /* kept as text */
      }
      await this.db.pool.query(
        `INSERT INTO payment_event (provider, event_id, event_type, provider_order_id, payload, signature, signature_ok, source, outcome) VALUES ($1, NULL, 'unverified', NULL, $2, $3, false, 'webhook', 'rejected_signature')`,
        [this.provider.name, JSON.stringify(payload), String(headers['x-c369-signature'] ?? '').slice(0, 200)],
      );
      return { ok: false, outcome: 'rejected_signature' };
    }
    return { ok: true, outcome: await this.apply(e, 'webhook', String(headers['x-c369-signature'] ?? '')) };
  }

  /** Applies one verified event exactly once. */
  async apply(e: ProviderEvent, source: 'webhook' | 'query' | 'return', signature = ''): Promise<string> {
    const after: (() => Promise<void>)[] = [];
    const outcome = await this.db.tx(async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${this.provider.name}:${e.id}`]);
      const seen = await c.query('SELECT outcome FROM payment_event WHERE provider = $1 AND event_id = $2', [this.provider.name, e.id]);
      if (seen.rows[0]) return `duplicate:${seen.rows[0].outcome}`;
      const outcome = await this.process(c, e, after);
      await c.query(
        `INSERT INTO payment_event (provider, event_id, event_type, provider_order_id, payload, signature, signature_ok, source, outcome) VALUES ($1, $2, $3, $4, $5, $6, true, $7, $8)`,
        [this.provider.name, e.id, e.type, e.orderId, JSON.stringify(e), signature || null, source, outcome],
      );
      return outcome;
    });
    for (const f of after) await f().catch(() => undefined);
    return outcome;
  }

  private async process(c: PoolClient, e: ProviderEvent, after: (() => Promise<void>)[]): Promise<string> {
    if (e.type.startsWith('refund.')) return this.refunds.applyProviderEvent(c, e);
    if (e.type.startsWith('dispute.')) return this.dispute(c, e);
    const { rows } = await c.query('SELECT * FROM payment WHERE provider = $1 AND provider_order_id = $2 FOR UPDATE', [this.provider.name, e.orderId]);
    const p = rows[0];
    if (!p) return 'unknown_order';
    if (e.type === 'payment.failed') {
      if (p.status !== 'created' && p.status !== 'expired') return `ignored_${p.status}`;
      await c.query(`UPDATE payment SET status = 'failed', updated_at = now() WHERE id = $1`, [p.id]);
      return 'failed';
    }
    // payment.captured
    if (p.status === 'captured') return 'already_captured';
    if (e.currency !== 'INR') {
      await c.query('UPDATE payment SET review = $2, updated_at = now() WHERE id = $1', [p.id, `Provider reported ${e.currency}, expected INR; not counted.`]);
      return 'currency_mismatch';
    }
    if (!Number.isSafeInteger(e.amount) || e.amount <= 0) return 'bad_amount';
    const b = (await c.query('SELECT id, status, reference FROM booking WHERE id = $1 FOR UPDATE', [p.booking_id])).rows[0];
    const reviews: string[] = [];
    if (e.amount !== Number(p.amount)) reviews.push(`Captured ${inr(e.amount)}, expected ${inr(Number(p.amount))}.`);
    if (p.status === 'expired' || p.status === 'failed') reviews.push(`Paid after the payment page was ${p.status}.`);
    await c.query(
      `UPDATE payment SET status = 'captured', captured_amount = $2, provider_payment_id = $3, captured_at = now(), review = $4, updated_at = now() WHERE id = $1`,
      [p.id, e.amount, e.paymentId, reviews.join(' ') || null],
    );
    let outcome = 'captured';
    if (!LIVE.includes(b.status)) {
      // Late capture: the booking stays as it is (no seats taken back); the money goes back after approval.
      await c.query('UPDATE payment SET review = $2 WHERE id = $1', [p.id, [...reviews, `Paid after the booking was ${b.status.replace('_', ' ')}: refund requested.`].join(' ')]);
      await RefundService.insertRequest(c, { bookingId: b.id, paymentId: p.id, amount: e.amount, kind: 'late_capture', reason: `Payment captured after the booking was ${b.status.replace('_', ' ')}`, by: null, provider: p.provider });
      outcome = 'late_capture';
    } else {
      const t = await totalsOf(c, b.id);
      const extra = Math.min(creditOf(t), e.amount);
      if (extra > 0) {
        await c.query('UPDATE payment SET review = $2 WHERE id = $1', [p.id, [...reviews, `Paid ${inr(extra)} more than was due: refund requested.`].join(' ')]);
        await RefundService.insertRequest(c, { bookingId: b.id, paymentId: p.id, amount: extra, kind: 'overpayment', reason: 'Paid more than was due', by: null, provider: p.provider });
        outcome = 'captured_overpaid';
      } else if (reviews.length) outcome = 'captured_review';
    }
    await this.afterCapture(c, b.id, p.id, null);
    return outcome;
  }

  /** Receipt, Customer message and, when due, the voucher. Same for online and verified offline payments. */
  private async afterCapture(c: PoolClient, bookingId: string, paymentId: string, by: string | null): Promise<void> {
    const number = await this.docs.receipt(c, paymentId, by);
    const t = await totalsOf(c, bookingId);
    const amount = (await c.query('SELECT captured_amount FROM payment WHERE id = $1', [paymentId])).rows[0].captured_amount;
    const lines = [`Amount: ${inr(Number(amount))}${number ? `\nReceipt: ${number}` : ''}`, dueOf(t) > 0 ? `Still to pay: ${inr(dueOf(t))}.` : 'Your booking is fully paid.'];
    await this.notify.enqueue(c, bookingId, 'payment_received', { key: paymentId, lines });
    const v = await this.docs.voucher(c, bookingId, by);
    if (v) await this.notify.enqueue(c, bookingId, 'voucher_ready', { key: v, lines: [`Voucher: ${v}`] });
  }

  private async dispute(c: PoolClient, e: ProviderEvent): Promise<string> {
    if (!e.disputeId || !e.paymentId) return 'bad_dispute';
    const p = (await c.query('SELECT id, booking_id FROM payment WHERE provider = $1 AND provider_payment_id = $2', [this.provider.name, e.paymentId])).rows[0];
    if (!p) return 'unknown_payment';
    if (e.type === 'dispute.created') {
      const r = await c.query(`INSERT INTO payment_dispute (payment_id, booking_id, provider_dispute_id, amount, reason) VALUES ($1, $2, $3, $4, 'Raised by the card holder''s bank') ON CONFLICT (provider_dispute_id) DO NOTHING`, [p.id, p.booking_id, e.disputeId, e.amount]);
      return r.rowCount ? 'dispute_opened' : 'dispute_known';
    }
    const status = e.type === 'dispute.won' ? 'won' : 'lost';
    const r = await c.query(`UPDATE payment_dispute SET status = $2, closed_at = now(), note = 'Closed by the provider' WHERE provider_dispute_id = $1 AND status = 'open'`, [e.disputeId, status]);
    return r.rowCount ? `dispute_${status}` : 'dispute_unchanged';
  }

  /** After the payment page: ask the provider (never trust the return address). */
  async verifyReturn(ref: string, proof: Proof, paymentId: string): Promise<{ status: string }> {
    const b = await this.bookingFor(ref, proof);
    const { rows } = await this.db.pool.query('SELECT status, provider_order_id FROM payment WHERE id = $1 AND booking_id = $2', [paymentId, b.id]);
    if (!rows[0]) throw new NotFoundException('Payment not found.');
    if (rows[0].status === 'created' && rows[0].provider_order_id) await this.query(rows[0].provider_order_id, 'return');
    const now = await this.db.pool.query('SELECT status FROM payment WHERE id = $1', [paymentId]);
    return { status: now.rows[0].status };
  }

  /** Asks the provider about one order and applies the answer as an event (once per order and outcome). */
  private async query(orderId: string, source: 'query' | 'return'): Promise<string> {
    const st = await this.provider.fetchOrder(orderId);
    if (st.status === 'paid') return this.apply({ id: `query:${orderId}:paid`, type: 'payment.captured', orderId, paymentId: st.paymentId, refundId: null, disputeId: null, amount: st.amount, currency: st.currency, createdAt: new Date().toISOString() }, source);
    if (st.status === 'failed') return this.apply({ id: `query:${orderId}:failed`, type: 'payment.failed', orderId, paymentId: null, refundId: null, disputeId: null, amount: st.amount, currency: st.currency, createdAt: new Date().toISOString() }, source);
    return st.status;
  }

  /* ---------- Offline payments (two people) ---------- */

  async recordManual(by: Principal, bookingId: string, input: { amount: number; method: 'bank_transfer' | 'upi' | 'cash' | 'cheque'; evidenceRef: string; note: string }, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const b = (await c.query('SELECT status FROM booking WHERE id = $1 FOR UPDATE', [bookingId])).rows[0];
      if (!b) throw new NotFoundException('Booking not found.');
      const { rows } = await c.query(
        `INSERT INTO payment (booking_id, purpose, method, amount, provider, status, evidence_ref, note, created_by) VALUES ($1, 'balance', $2, $3, 'offline', 'unverified', $4, $5, $6) RETURNING id`,
        [bookingId, input.method, input.amount, input.evidenceRef, input.note, by.id],
      );
      await audit(c, { actorType: 'user', actorId: by.id, action: 'payment.recorded', entityType: 'payment', entityId: rows[0].id, requestId: meta.requestId, details: { bookingId, amount: input.amount, method: input.method } });
    });
  }

  async verifyManual(by: Principal, paymentId: string, approve: boolean, note: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const p = (await c.query(`SELECT * FROM payment WHERE id = $1 FOR UPDATE`, [paymentId])).rows[0];
      if (!p || p.provider !== 'offline') throw new NotFoundException('Payment not found.');
      if (p.status !== 'unverified') throw new ConflictException('This payment is already decided.');
      if (p.created_by === by.id) throw new ConflictException('Someone else must verify a payment you recorded.');
      const b = (await c.query('SELECT status FROM booking WHERE id = $1 FOR UPDATE', [p.booking_id])).rows[0];
      if (!approve) {
        await c.query(`UPDATE payment SET status = 'rejected', verified_by = $2, note = coalesce(note, '') || $3, updated_at = now() WHERE id = $1`, [paymentId, by.id, `\nNot verified: ${note}`]);
      } else {
        const t = await totalsOf(c, p.booking_id);
        const reviews: string[] = [];
        await c.query(`UPDATE payment SET status = 'captured', captured_amount = amount, captured_at = now(), verified_by = $2, updated_at = now() WHERE id = $1`, [paymentId, by.id]);
        if (!LIVE.includes(b.status)) reviews.push(`Received after the booking was ${b.status.replace('_', ' ')}.`);
        const over = Math.min(Number(p.amount), Math.max(0, netPaid(t) + Number(p.amount) - t.value));
        if (over > 0) reviews.push(`${inr(over)} more than was due.`);
        if (reviews.length) await c.query('UPDATE payment SET review = $2 WHERE id = $1', [paymentId, `${reviews.join(' ')} Refund to be requested if the Customer wants it back.`]);
        await this.afterCapture(c, p.booking_id, paymentId, by.id);
      }
      await audit(c, { actorType: 'user', actorId: by.id, action: approve ? 'payment.verified' : 'payment.rejected', entityType: 'payment', entityId: paymentId, requestId: meta.requestId, reason: note, details: { bookingId: p.booking_id, amount: Number(p.amount) } });
    });
  }

  /** The booking a payment, dispute or refund belongs to (for scope checks); null when there is none. */
  async bookingOf(table: 'payment' | 'payment_dispute' | 'refund', id: string): Promise<string | null> {
    const { rows } = await this.db.pool.query(`SELECT booking_id::text FROM ${table} WHERE id = $1`, [id]);
    return rows[0]?.booking_id ?? null;
  }

  /** A person has looked at a flagged payment (the note says what was done). */
  async markReviewed(by: Principal, paymentId: string, note: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const r = await c.query(`UPDATE payment SET reviewed_by = $2, reviewed_at = now(), note = coalesce(note, '') || $3 WHERE id = $1 AND review IS NOT NULL AND reviewed_at IS NULL RETURNING booking_id`, [paymentId, by.id, `\nReviewed: ${note}`]);
      if (!r.rowCount) throw new ConflictException('Nothing to review on this payment.');
      await audit(c, { actorType: 'user', actorId: by.id, action: 'payment.reviewed', entityType: 'payment', entityId: paymentId, requestId: meta.requestId, reason: note });
    });
  }

  async closeDispute(by: Principal, disputeId: string, outcome: 'won' | 'lost', note: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const r = await c.query(`UPDATE payment_dispute SET status = $2, closed_at = now(), closed_by = $3, note = $4 WHERE id = $1 AND status = 'open' RETURNING booking_id`, [disputeId, outcome, by.id, note]);
      if (!r.rowCount) throw new ConflictException('This dispute is already closed.');
      await audit(c, { actorType: 'user', actorId: by.id, action: `dispute.${outcome}`, entityType: 'payment_dispute', entityId: disputeId, requestId: meta.requestId, reason: note });
    });
  }

  /** Sandbox only: a chargeback on a captured payment, to rehearse the desk's handling. */
  async sandboxDispute(by: Principal, paymentId: string): Promise<string> {
    const sb = this.sandbox;
    if (!sb) throw new NotFoundException('Not found.');
    const p = (await this.db.pool.query(`SELECT provider_order_id, provider_payment_id, captured_amount FROM payment WHERE id = $1 AND status = 'captured' AND provider = 'sandbox'`, [paymentId])).rows[0];
    if (!p) throw new NotFoundException('Captured sandbox payment not found.');
    const ev = await sb.simulateDispute(p.provider_order_id, p.provider_payment_id, Number(p.captured_amount));
    void by;
    return (await this.webhook(Buffer.from(ev.raw), { 'x-c369-signature': ev.signature })).outcome;
  }

  /* ---------- Background work ---------- */

  /** Open orders past their time (queried first), refunds to send or check, balance reminders. */
  async sweep(): Promise<void> {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      const open = await this.db.pool.query(`SELECT id, provider_order_id FROM payment WHERE status = 'created' AND expires_at <= now() AND provider = $1 LIMIT 50`, [this.provider.name]);
      for (const p of open.rows) {
        const result = p.provider_order_id ? await this.query(p.provider_order_id, 'query').catch(() => 'unknown') : 'created';
        if (result === 'created' || result === 'expired') {
          if (p.provider_order_id) await this.provider.cancelOrder(p.provider_order_id).catch(() => undefined);
          await this.db.pool.query(`UPDATE payment SET status = 'expired', updated_at = now() WHERE id = $1 AND status = 'created'`, [p.id]);
        }
      }
      await this.refunds.processDue();
      await this.balanceReminders();
    } finally {
      this.sweeping = false;
    }
  }

  /** One reminder per booking and due date, balance_reminder_days before the balance falls due. */
  async balanceReminders(): Promise<number> {
    const s = await loadBookingSettings(this.db.pool);
    if (s.deposit_percent === 0) return 0;
    const { rows } = await this.db.pool.query(
      `SELECT b.id, to_char(d.start_date - $1::int, 'YYYY-MM-DD') AS due_on FROM booking b JOIN departure d ON d.id = b.departure_id
        WHERE b.status = 'confirmed' AND d.start_date - $1::int - $2::int <= (now() AT TIME ZONE 'Asia/Kolkata')::date AND d.start_date >= (now() AT TIME ZONE 'Asia/Kolkata')::date
          AND EXISTS (SELECT 1 FROM payment p WHERE p.booking_id = b.id AND p.status = 'captured')`,
      [s.balance_due_days, s.balance_reminder_days],
    );
    let n = 0;
    for (const r of rows) {
      const t = await totalsOf(this.db.pool, r.id);
      if (dueOf(t) <= 0) continue;
      await this.db.tx(async (c) => {
        if (await this.notify.enqueue(c, r.id, 'balance_due', { key: r.due_on, lines: [`Balance to pay: ${inr(dueOf(t))}, due by ${r.due_on}.`, 'You can pay it online from your booking page.'] })) n++;
      });
    }
    return n;
  }

  /* ---------- Reconciliation and exceptions ---------- */

  async reconcile(by: Principal, from: string, to: string, meta: RequestMeta) {
    if (from > to) throw new BadRequestException('"from" must be on or before "to".');
    const lines = await this.provider.settlements(from, to);
    const counts = { lines: lines.length, matched: 0, mismatch: 0, unknown: 0, alreadyImported: 0, unsettled: 0 };
    await this.db.tx(async (c) => {
      for (const l of lines) {
        let status: 'matched' | 'mismatch' | 'unknown' = 'unknown';
        let paymentId: string | null = null;
        let refundId: string | null = null;
        let note = '';
        if (l.kind === 'payment') {
          const p = (await c.query(`SELECT id, captured_amount, status FROM payment WHERE provider = $1 AND provider_payment_id = $2`, [this.provider.name, l.paymentId])).rows[0];
          if (p) {
            paymentId = p.id;
            status = p.status === 'captured' && Number(p.captured_amount) === l.amount ? 'matched' : 'mismatch';
            if (status === 'mismatch') note = `Ours: ${p.status} ${inr(Number(p.captured_amount ?? 0))}; provider: ${inr(l.amount)}`;
          } else note = 'No payment of ours has this id';
        } else if (l.kind === 'refund') {
          const r = (await c.query(`SELECT id, amount, status FROM refund WHERE provider = $1 AND provider_refund_id = $2`, [this.provider.name, l.refundId])).rows[0];
          if (r) {
            refundId = r.id;
            status = r.status === 'succeeded' && Number(r.amount) === l.amount ? 'matched' : 'mismatch';
            if (status === 'mismatch') note = `Ours: ${r.status} ${inr(Number(r.amount))}; provider: ${inr(l.amount)}`;
          } else note = 'No refund of ours has this id';
        }
        const ins = await c.query(
          `INSERT INTO settlement_line (provider, settlement_id, kind, provider_payment_id, provider_refund_id, amount, fee, tax, settled_on, match_status, payment_id, refund_id, note, imported_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) ON CONFLICT DO NOTHING`,
          [this.provider.name, l.settlementId, l.kind, l.paymentId, l.refundId, l.amount, l.fee, l.tax, l.settledOn, status, paymentId, refundId, note, by.id],
        );
        if (!ins.rowCount) counts.alreadyImported++;
        else counts[status]++;
      }
      const uns = await c.query(
        `SELECT count(*)::int AS n FROM payment p WHERE p.provider = $1 AND p.status = 'captured' AND (p.captured_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
            AND NOT EXISTS (SELECT 1 FROM settlement_line s WHERE s.provider = p.provider AND s.kind = 'payment' AND s.provider_payment_id = p.provider_payment_id)`,
        [this.provider.name, from, to],
      );
      counts.unsettled = uns.rows[0].n;
      await c.query('INSERT INTO reconciliation_run (provider, from_date, to_date, counts, run_by) VALUES ($1, $2, $3, $4, $5)', [this.provider.name, from, to, JSON.stringify(counts), by.id]);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'payments.reconciled', entityType: 'reconciliation_run', requestId: meta.requestId, details: { from, to, ...counts } });
    });
    return { counts, lines: await this.settlementLines(from, to) };
  }

  async settlementLines(from: string, to: string) {
    const { rows } = await this.db.pool.query(
      `SELECT s.*, to_char(s.settled_on, 'YYYY-MM-DD') AS day, b.reference FROM settlement_line s LEFT JOIN payment p ON p.id = s.payment_id LEFT JOIN refund r ON r.id = s.refund_id
         LEFT JOIN booking b ON b.id = coalesce(p.booking_id, r.booking_id) WHERE s.settled_on BETWEEN $1::date AND $2::date ORDER BY s.settled_on, s.imported_at`,
      [from, to],
    );
    return rows.map((r) => ({ id: r.id, settlementId: r.settlement_id, kind: r.kind, providerPaymentId: r.provider_payment_id, providerRefundId: r.provider_refund_id, amount: Number(r.amount), fee: Number(r.fee), tax: Number(r.tax), settledOn: r.day, matchStatus: r.match_status, reference: r.reference, note: r.note }));
  }

  async runs() {
    const { rows } = await this.db.pool.query(`SELECT r.*, to_char(r.from_date, 'YYYY-MM-DD') AS f, to_char(r.to_date, 'YYYY-MM-DD') AS t, u.display_name FROM reconciliation_run r LEFT JOIN app_user u ON u.id = r.run_by ORDER BY r.at DESC LIMIT 20`);
    return rows.map((r) => ({ id: r.id, from: r.f, to: r.t, counts: r.counts, by: r.display_name, at: r.at.toISOString() }));
  }

  /** Everything a person must look at, each with the reason and the action. */
  async exceptions(by: Principal) {
    const s = await loadBookingSettings(this.db.pool);
    const all = ['payments.read', 'bookings.read', 'refunds.approve', 'bookings.cancel.approve'].some((p) => (by.scopes[p] ?? []).includes('all'));
    const out: { kind: string; bookingId: string; reference: string; amount: number | null; reason: string; action: string; at: string; id: string }[] = [];
    const add = (rows: Record<string, any>[], kind: string, reason: (r: Record<string, any>) => string, action: string) => {
      for (const r of rows) out.push({ kind, id: r.id, bookingId: r.booking_id, reference: r.reference, amount: r.amount === null || r.amount === undefined ? null : Number(r.amount), reason: reason(r), action, at: (r.at as Date).toISOString() });
    };
    const q = (sql: string, params: unknown[] = []) => this.db.pool.query(sql, params).then((r) => r.rows.filter((x) => all || x.customer_id === by.id));
    add(await q(`SELECT p.id, p.booking_id, b.reference, b.customer_id::text, coalesce(p.captured_amount, p.amount) AS amount, p.review, p.updated_at AS at FROM payment p JOIN booking b ON b.id = p.booking_id WHERE p.review IS NOT NULL AND p.reviewed_at IS NULL`), 'payment_review', (r) => r.review, 'Check the payment and mark it reviewed');
    add(await q(`SELECT p.id, p.booking_id, b.reference, b.customer_id::text, p.amount, p.created_at AS at FROM payment p JOIN booking b ON b.id = p.booking_id WHERE p.status = 'created' AND p.expires_at < now() - interval '5 minutes'`), 'payment_unknown', () => 'Online payment result not known yet; the provider is asked again automatically', 'Wait, or check with the provider');
    add(await q(`SELECT p.id, p.booking_id, b.reference, b.customer_id::text, p.amount, p.created_at AS at FROM payment p JOIN booking b ON b.id = p.booking_id WHERE p.status = 'unverified'`), 'payment_unverified', () => 'Offline payment recorded; a second person must verify it against the bank statement', 'Verify or reject');
    add(await q(`SELECT r.id, r.booking_id, b.reference, b.customer_id::text, r.amount, r.reason, r.kind, r.created_at AS at FROM refund r JOIN booking b ON b.id = r.booking_id WHERE r.status = 'requested'`), 'refund_requested', (r) => `Refund waiting for approval (${r.kind.replace('_', ' ')}): ${r.reason}`, 'Approve or reject (not your own request)');
    add(await q(`SELECT r.id, r.booking_id, b.reference, b.customer_id::text, r.amount, r.last_error, r.created_at AS at FROM refund r JOIN booking b ON b.id = r.booking_id WHERE r.status = 'failed' OR (r.status = 'processing' AND r.created_at < now() - interval '1 day') OR (r.status = 'approved' AND r.provider = 'offline')`), 'refund_stuck', (r) => r.last_error ? `Refund failed: ${r.last_error}` : 'Refund approved but not finished (offline refund to pay, or provider slow)', 'Pay it and record the bank reference, or check with the provider');
    add(await q(`SELECT c.id, c.booking_id, b.reference, b.customer_id::text, c.refund_estimate AS amount, c.reason, c.requested_via, c.created_at AS at FROM cancellation_request c JOIN booking b ON b.id = c.booking_id WHERE c.status = 'requested'`), 'cancellation_requested', (r) => `Cancellation asked by the ${r.requested_via}: ${r.reason}`, 'Approve or reject (a second person)');
    add(await q(`SELECT d.id, d.booking_id, b.reference, b.customer_id::text, d.amount, d.reason, d.opened_at AS at FROM payment_dispute d JOIN booking b ON b.id = d.booking_id WHERE d.status = 'open'`), 'dispute_open', () => 'Chargeback raised by the card holder\'s bank', 'Send evidence to the provider; record the outcome');
    add(await q(`SELECT b.id, b.id AS booking_id, b.reference, b.customer_id::text, NULL AS amount, b.updated_at AS at FROM booking b WHERE b.status = 'pending_confirmation' AND b.updated_at < now() - make_interval(hours => $1)`, [s.stale_confirmation_hours]), 'stale_confirmation', () => `Waiting for supplier confirmation longer than ${s.stale_confirmation_hours} hours`, 'Chase the supplier, then confirm or mark not available');
    const overdue = await q(`SELECT b.id, b.id AS booking_id, b.reference, b.customer_id::text, d.start_date - $1::int AS due_on, now() AS at FROM booking b JOIN departure d ON d.id = b.departure_id WHERE b.status = 'confirmed' AND d.start_date - $1::int < (now() AT TIME ZONE 'Asia/Kolkata')::date AND b.fulfillment = 'not_started'`, [s.balance_due_days]);
    for (const r of overdue) {
      const due = dueOf(await totalsOf(this.db.pool, r.id));
      if (due > 0) add([{ ...r, amount: due }], 'balance_overdue', () => 'Balance not paid by its due date', 'Contact the Customer; record a payment or cancel with the policy');
    }
    add(await q(`SELECT s.id, coalesce(p.booking_id, r.booking_id) AS booking_id, b.reference, b.customer_id::text, s.amount, s.note, s.imported_at AS at FROM settlement_line s LEFT JOIN payment p ON p.id = s.payment_id LEFT JOIN refund r ON r.id = s.refund_id LEFT JOIN booking b ON b.id = coalesce(p.booking_id, r.booking_id) WHERE s.match_status <> 'matched'`), 'settlement_mismatch', (r) => `Settlement does not match: ${r.note}`, 'Compare with the provider dashboard');
    return out.sort((a, b) => a.at.localeCompare(b.at));
  }

  /** Recent payments (finance view). */
  async recent(by: Principal) {
    const all = (by.scopes['payments.read'] ?? []).includes('all');
    const { rows } = await this.db.pool.query(
      `SELECT p.*, b.reference, b.customer_id::text FROM payment p JOIN booking b ON b.id = p.booking_id WHERE $1 OR b.customer_id = $2 ORDER BY p.created_at DESC LIMIT 200`,
      [all, by.id],
    );
    return rows.map((p) => ({ id: p.id, bookingId: p.booking_id, reference: p.reference, purpose: p.purpose, method: p.method, amount: Number(p.amount), capturedAmount: p.captured_amount === null ? null : Number(p.captured_amount), status: p.status, provider: p.provider, providerPaymentId: p.provider_payment_id, evidenceRef: p.evidence_ref, review: p.review, reviewed: Boolean(p.reviewed_at), createdAt: p.created_at.toISOString(), capturedAt: p.captured_at?.toISOString() ?? null, createdBy: p.created_by }));
  }

  /** Used by RefundService and the desk to explain what each payment can still give back. */
  refundable(bookingId: string) {
    return refundable(this.db.pool, bookingId);
  }
}
