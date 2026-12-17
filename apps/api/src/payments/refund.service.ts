/**
 * Cancellations of confirmed bookings and refunds (0.23.0, DEC-33, build plan Phase 3).
 * - A cancellation (the whole booking, or some travellers) is asked for by the Customer or the desk with the
 *   policy estimate, and decided by a different person holding bookings.cancel.approve. When it releases a refund the
 *   decider also needs refunds.approve within their amount limit (above the Owner threshold only the Owner approves,
 *   DEC-16). The calculation is redone on the day of the decision from the policy frozen on the booking and stored
 *   with its inputs and rule. An override needs its own reason.
 * - Approving releases seats and rooms at once, marks travellers cancelled, lowers the booking's value by an
 *   amendment, issues a credit note when an invoice exists, and creates one refund per payment (newest first).
 * - Other refunds (not available after payment, late capture, overpayment, goodwill, amendment) are requested and
 *   then approved by another person. Approved online refunds go to the provider with our refund id as the
 *   idempotency key; an unknown answer is asked again before any retry. Offline refunds are paid by finance and
 *   closed with the bank reference.
 * Must never: refund more than a payment can still give back, let a person approve their own request, act on a
 *   draft as if it were approved, or move seats for a booking that is not live.
 * Consumers: PaymentController, PaymentService (events, sweep), BookingService (not available / cancel after payment).
 */
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { CancellationCalc } from '@c369/contracts';
import { audit } from '../common/audit';
import { DatabaseService } from '../db/database.service';
import { AccessService } from '../identity/access.service';
import type { Principal, RequestMeta } from '../identity/identity.service';
import { inScope } from '../identity/policy';
import { NotifyService } from '../notify/notify.service';
import { loadBookingSettings } from '../catalog/catalog.service';
import { WaitlistOffers } from '../aftercare/waitlist.offers';
import { allocate, amend, inr, refundable, totalsOf } from './books';
import { DocumentService } from './document.service';
import { cancellationCalc, todayIst, travellerShare } from './money';
import { PAYMENT_PROVIDER, type PaymentProvider, type ProviderEvent } from './provider';

/** Any of these permissions lets a person reach a booking's money, within that permission's scope. */
const STAFF_MONEY_PERMS = ['bookings.read', 'bookings.update', 'payments.read', 'payments.record', 'refunds.request', 'refunds.approve', 'bookings.cancel.approve'];
type Kind = 'adult' | 'child_bed' | 'child_no_bed' | 'infant';
type CancelInput = { scope: 'full' | 'travellers'; positions: number[]; roomsReleased?: number; shareValue?: number; cause: 'customer' | 'operator' | 'supplier' | 'force_majeure'; reason: string; overrideRefund?: number; overrideReason?: string };

@Injectable()
export class RefundService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @Inject(NotifyService) private readonly notify: NotifyService,
    @Inject(DocumentService) private readonly docs: DocumentService,
    @Inject(AccessService) private readonly access: AccessService,
    @Inject(WaitlistOffers) private readonly offers: WaitlistOffers,
  ) {}

  /** Writes a refund request (or an approved refund when approvedBy is given) in the caller's transaction. */
  static async insertRequest(c: PoolClient, r: { bookingId: string; paymentId: string; amount: number; kind: string; reason: string; by: string | null; provider: string; cancellationId?: string; calc?: unknown; approvedBy?: string }): Promise<string> {
    const { rows } = await c.query(
      `INSERT INTO refund (booking_id, payment_id, cancellation_id, kind, amount, reason, calc, status, requested_by, approved_by, decided_at, provider, next_attempt_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, CASE WHEN $10::uuid IS NULL THEN NULL ELSE now() END, $11, CASE WHEN $10::uuid IS NULL THEN NULL ELSE now() END) RETURNING id`,
      [r.bookingId, r.paymentId, r.cancellationId ?? null, r.kind, r.amount, r.reason, JSON.stringify(r.calc ?? {}), r.approvedBy ? 'approved' : 'requested', r.by, r.approvedBy ?? null, r.provider],
    );
    return rows[0].id;
  }

  /** Staff record checks: the booking is within the person's bookings.read scope. */
  async staffBooking(by: Principal, bookingId: string) {
    const { rows } = await this.db.pool.query('SELECT id, customer_id::text, reference, status FROM booking WHERE id = $1', [bookingId]);
    const scopes = STAFF_MONEY_PERMS.flatMap((p) => by.scopes[p] ?? []);
    if (!rows[0] || !inScope(scopes, by.id, { ownerId: rows[0].customer_id })) throw new NotFoundException('Booking not found.');
    return rows[0];
  }

  /* ---------- Cancellation estimate and requests ---------- */

  /** The policy calculation for a cancellation today. */
  async estimate(q: PoolClient | DatabaseService['pool'], bookingId: string, input: Pick<CancelInput, 'scope' | 'positions' | 'shareValue' | 'cause'>, capped?: boolean): Promise<{ calc: CancellationCalc; seats: number; kinds: Kind[] }> {
    const { rows } = await q.query(
      `SELECT b.status, b.policy, b.lines, b.seats, b.version_id, q.request, to_char(d.start_date, 'YYYY-MM-DD') AS start_date FROM booking b JOIN departure d ON d.id = b.departure_id JOIN quote q ON q.id = b.quote_id WHERE b.id = $1`,
      [bookingId],
    );
    const b = rows[0];
    if (!b) throw new NotFoundException('Booking not found.');
    const s = await loadBookingSettings(q);
    const totals = await totalsOf(q, bookingId);
    const tr = await q.query(`SELECT position, kind, status FROM booking_traveller WHERE booking_id = $1 ORDER BY position`, [bookingId]);
    const active = tr.rows.filter((t) => t.status === 'active');
    let base = totals.value;
    let kinds: Kind[] = active.map((t) => t.kind);
    if (input.scope === 'travellers') {
      const chosen = active.filter((t) => input.positions.includes(t.position));
      if (!input.positions.length || chosen.length !== new Set(input.positions).size) throw new BadRequestException('Choose travellers who are still on the booking.');
      if (chosen.length === active.length) throw new BadRequestException('That is every traveller: cancel the whole booking instead.');
      kinds = chosen.map((t) => t.kind);
      const party = { adult: b.request.adults, child_bed: b.request.childrenBed ?? 0, child_no_bed: b.request.childrenNoBed ?? 0, infant: b.request.infants ?? 0 };
      // Per-person add-ons changed after booking (0.23.0 aftercare) belong to each paying traveller too.
      const addons = (await q.query('SELECT addons FROM tour_version WHERE id = $1', [b.version_id])).rows[0]?.addons as { code: string; per: string }[] | undefined;
      const perPerson = new Set((addons ?? []).filter((a) => a.per === 'person').map((a) => a.code));
      const hist = await q.query(`SELECT kind, details FROM booking_amendment WHERE booking_id = $1 AND kind IN ('addon_added', 'addon_removed')`, [bookingId]);
      const extra = hist.rows.filter((h) => perPerson.has(h.details.code)).reduce((sum, h) => sum + (h.kind === 'addon_added' ? 1 : -1) * Number(h.details.unit), 0);
      base = Math.min(totals.value, input.shareValue ?? travellerShare(b.lines, party, kinds, extra));
    }
    const calc = cancellationCalc({ tiers: b.policy.cancellation ?? [], startDate: b.start_date, today: todayIst(), base, totals, capped: capped ?? s.cancellation_charge_capped, cause: input.cause, full: input.scope === 'full' });
    const infantsTakeSeat = s.infant_takes_seat;
    const seats = input.scope === 'full' ? b.seats : kinds.filter((k) => k !== 'infant' || infantsTakeSeat).length;
    return { calc, seats, kinds };
  }

  private async open(c: PoolClient, bookingId: string, input: CancelInput, by: string | null, via: 'customer' | 'staff'): Promise<string> {
    const st = (await c.query('SELECT status FROM booking WHERE id = $1 FOR UPDATE', [bookingId])).rows[0]?.status;
    if (st !== 'confirmed' && st !== 'pending_confirmation') throw new ConflictException('Only a live booking can be cancelled this way.');
    const dup = await c.query(`SELECT 1 FROM cancellation_request WHERE booking_id = $1 AND status = 'requested'`, [bookingId]);
    if (dup.rowCount) throw new ConflictException('A cancellation request is already waiting for this booking.');
    if ((input.overrideRefund === undefined) !== (input.overrideReason === undefined)) throw new BadRequestException('A different refund needs its reason.');
    const { calc } = await this.estimate(c, bookingId, input);
    if (input.overrideRefund !== undefined && input.overrideRefund > calc.paidAvailable) throw new BadRequestException(`The refund cannot be more than what was paid (${inr(calc.paidAvailable)}).`);
    const { rows } = await c.query(
      `INSERT INTO cancellation_request (booking_id, scope, positions, rooms_released, share_value, cause, reason, requested_by, requested_via, calc, refund_estimate, override_refund, override_reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
      [bookingId, input.scope, input.scope === 'full' ? [] : input.positions, input.roomsReleased ?? 0, input.scope === 'full' ? null : calc.base, input.cause, input.reason, by, via, JSON.stringify(calc), calc.refund, input.overrideRefund ?? null, input.overrideReason ?? null],
    );
    await this.notify.enqueue(c, bookingId, 'cancellation_requested', { key: rows[0].id, lines: [`Estimated refund under your booking's cancellation policy: ${inr(input.overrideRefund ?? calc.refund)} (cancellation charge ${inr(calc.charge)}).`] });
    return rows[0].id;
  }

  /** The Customer asks to cancel (whole booking or some travellers). Always for the Customer's own cause. */
  async requestByCustomer(bookingId: string, user: Principal | undefined, input: { scope: 'full' | 'travellers'; positions: number[]; reason: string }): Promise<void> {
    await this.db.tx((c) => this.open(c, bookingId, { ...input, cause: 'customer' }, user?.id ?? null, 'customer'));
  }

  async requestByStaff(by: Principal, bookingId: string, input: CancelInput, meta: RequestMeta): Promise<string> {
    await this.staffBooking(by, bookingId);
    return this.db.tx(async (c) => {
      const id = await this.open(c, bookingId, input, by.id, 'staff');
      await audit(c, { actorType: 'user', actorId: by.id, action: 'cancellation.requested', entityType: 'booking', entityId: bookingId, requestId: meta.requestId, reason: input.reason, details: { scope: input.scope, positions: input.positions, cause: input.cause, override: input.overrideRefund ?? null } });
      return id;
    });
  }

  async withdraw(bookingId: string, note: string, by: string | null): Promise<void> {
    const r = await this.db.pool.query(`UPDATE cancellation_request SET status = 'withdrawn', decided_by = NULL, decided_at = now(), decision_note = $2 WHERE booking_id = $1 AND status = 'requested'`, [bookingId, note]);
    if (!r.rowCount) throw new ConflictException('No cancellation request is waiting.');
    void by;
  }

  /** A second person decides. Approval carries out the cancellation and approves the refund it releases. */
  async decideCancellation(by: Principal, id: string, approve: boolean, note: string, meta: RequestMeta): Promise<void> {
    const pre = (await this.db.pool.query('SELECT booking_id, requested_by::text FROM cancellation_request WHERE id = $1', [id])).rows[0];
    if (!pre) throw new NotFoundException('Cancellation request not found.');
    await this.staffBooking(by, pre.booking_id);
    if (pre.requested_by === by.id) throw new ForbiddenException('Someone else must decide a cancellation you asked for.');
    let departureId: string | null = null;
    await this.db.tx(async (c) => {
      const r = (await c.query('SELECT * FROM cancellation_request WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (r.status !== 'requested') throw new ConflictException(`This request is already ${r.status}.`);
      if (!approve) {
        await c.query(`UPDATE cancellation_request SET status = 'rejected', decided_by = $2, decided_at = now(), decision_note = $3 WHERE id = $1`, [id, by.id, note]);
        await this.notify.enqueue(c, r.booking_id, 'cancellation_declined', { key: id, lines: [note] });
        await audit(c, { actorType: 'user', actorId: by.id, action: 'cancellation.rejected', entityType: 'cancellation_request', entityId: id, requestId: meta.requestId, reason: note });
        return;
      }
      const b = (await c.query('SELECT id, status, departure_id, seats, rooms FROM booking WHERE id = $1 FOR UPDATE', [r.booking_id])).rows[0];
      if (b.status !== 'confirmed' && b.status !== 'pending_confirmation') throw new ConflictException(`The booking is ${b.status.replace('_', ' ')} now.`);
      const { calc, seats } = await this.estimate(c, b.id, { scope: r.scope, positions: r.positions, shareValue: r.share_value === null ? undefined : Number(r.share_value), cause: r.cause });
      const refundAmount = r.override_refund === null ? calc.refund : Math.min(Number(r.override_refund), calc.paidAvailable);
      if (refundAmount > 0) {
        if (!by.permissions.includes('refunds.approve')) throw new ForbiddenException(`This cancellation refunds ${inr(refundAmount)}: approving it also needs the refund approval permission.`);
        const ok = await this.access.checkAmount(by.id, 'refunds.approve', refundAmount);
        if (!ok.allowed) throw new ForbiddenException(ok.reason ?? 'Above your approval limit.');
      }
      const full = r.scope === 'full';
      const rooms = full ? b.rooms : Math.min(Number(r.rooms_released), b.rooms);
      const seatsFreed = Math.min(seats, b.seats);
      await c.query('UPDATE departure SET seats_booked = seats_booked - $2, rooms_booked = rooms_booked - $3 WHERE id = $1', [b.departure_id, seatsFreed, rooms]);
      if (full) {
        await c.query(`UPDATE booking SET status = 'cancelled', updated_at = now() WHERE id = $1`, [b.id]);
        await c.query(`UPDATE booking_traveller SET status = 'cancelled', changed_at = now() WHERE booking_id = $1 AND status = 'active'`, [b.id]);
        await c.query('INSERT INTO booking_event (booking_id, from_status, to_status, actor_id, reason) VALUES ($1, $2, $3, $4, $5)', [b.id, b.status, 'cancelled', by.id, `Cancellation approved: ${r.reason}`]);
        await c.query(`UPDATE booking_supplier SET status = 'cancelled', updated_at = now(), updated_by = $2 WHERE booking_id = $1 AND status IN ('requested', 'confirmed')`, [b.id, by.id]);
        await c.query(`UPDATE booking_document SET status = 'superseded', superseded_at = now() WHERE booking_id = $1 AND kind = 'voucher' AND status = 'issued'`, [b.id]);
      } else {
        await c.query(`UPDATE booking SET seats = seats - $2, rooms = rooms - $3, updated_at = now() WHERE id = $1`, [b.id, seatsFreed, rooms]);
        await c.query(`UPDATE booking_traveller SET status = 'cancelled', changed_at = now() WHERE booking_id = $1 AND position = ANY($2) AND status = 'active'`, [b.id, r.positions]);
      }
      const finalCalc = { ...calc, refund: refundAmount, override: r.override_refund === null ? null : { amount: Number(r.override_refund), reason: r.override_reason } };
      await amend(c, b.id, full ? 'booking_cancelled' : 'travellers_cancelled', r.reason, by.id, { cancellationId: id, positions: r.positions, seats: seatsFreed, rooms, calc: finalCalc }, -calc.valueReduction);
      await c.query(`UPDATE cancellation_request SET status = 'approved', decided_by = $2, decided_at = now(), decision_note = $3, final_calc = $4 WHERE id = $1`, [id, by.id, note, JSON.stringify(finalCalc)]);
      if (refundAmount > 0) {
        const parts = allocate(await refundable(c, b.id), refundAmount);
        for (const part of parts) {
          const pay = (await c.query('SELECT provider FROM payment WHERE id = $1', [part.paymentId])).rows[0];
          await RefundService.insertRequest(c, { bookingId: b.id, paymentId: part.paymentId, amount: part.amount, kind: full ? 'cancellation' : 'partial_cancellation', reason: r.reason, by: r.requested_by, provider: pay.provider, cancellationId: id, calc: finalCalc, approvedBy: by.id });
        }
      }
      const cn = await this.docs.creditNote(c, b.id, id, calc.valueReduction, finalCalc, by.id);
      if (!full) {
        const has = await c.query(`SELECT 1 FROM booking_document WHERE booking_id = $1 AND kind = 'voucher' AND status = 'issued'`, [b.id]);
        if (has.rowCount) await this.docs.voucher(c, b.id, by.id, true);
      }
      await this.notify.enqueue(c, b.id, 'cancellation_approved', {
        key: id,
        lines: [`Cancellation charge under your booking's policy: ${inr(calc.charge)}.`, refundAmount > 0 ? `Refund: ${inr(refundAmount)}, sent to the way you paid.` : 'No refund is due.', ...(cn ? [`Credit note: ${cn}`] : [])],
      });
      await audit(c, { actorType: 'user', actorId: by.id, action: 'cancellation.approved', entityType: 'cancellation_request', entityId: id, requestId: meta.requestId, reason: note, details: { bookingId: b.id, calc: finalCalc } });
      departureId = b.departure_id;
    });
    if (approve) {
      await this.processDue().catch(() => undefined);
      if (departureId) await this.offers.offer(departureId).catch(() => undefined);
    }
  }

  /* ---------- Refunds ---------- */

  async requestRefund(by: Principal, bookingId: string, input: { paymentId: string; amount: number; kind: string; reason: string }, meta: RequestMeta): Promise<string> {
    await this.staffBooking(by, bookingId);
    return this.db.tx(async (c) => {
      await c.query('SELECT 1 FROM booking WHERE id = $1 FOR UPDATE', [bookingId]);
      const p = (await refundable(c, bookingId)).find((x) => x.id === input.paymentId);
      if (!p) throw new NotFoundException('Captured payment not found on this booking.');
      if (input.amount > p.available) throw new BadRequestException(`At most ${inr(p.available)} can be refunded from this payment.`);
      const id = await RefundService.insertRequest(c, { bookingId, paymentId: p.id, amount: input.amount, kind: input.kind, reason: input.reason, by: by.id, provider: p.provider });
      await audit(c, { actorType: 'user', actorId: by.id, action: 'refund.requested', entityType: 'refund', entityId: id, requestId: meta.requestId, reason: input.reason, details: { bookingId, amount: input.amount, kind: input.kind } });
      return id;
    });
  }

  async decideRefund(by: Principal, id: string, approve: boolean, note: string, meta: RequestMeta): Promise<void> {
    const pre = (await this.db.pool.query('SELECT booking_id, requested_by::text, amount FROM refund WHERE id = $1', [id])).rows[0];
    if (!pre) throw new NotFoundException('Refund not found.');
    await this.staffBooking(by, pre.booking_id);
    if (pre.requested_by === by.id) throw new ForbiddenException('Someone else must approve a refund you asked for.');
    if (approve) {
      const ok = await this.access.checkAmount(by.id, 'refunds.approve', Number(pre.amount));
      if (!ok.allowed) throw new ForbiddenException(ok.reason ?? 'Above your approval limit.');
    }
    await this.db.tx(async (c) => {
      // Lock the booking first, as every refund request and cancellation decision does, so two approvals against the
      // same payment cannot both read the same available amount.
      await c.query('SELECT 1 FROM booking WHERE id = $1 FOR UPDATE', [pre.booking_id]);
      const r = (await c.query('SELECT * FROM refund WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (r.status !== 'requested') throw new ConflictException(`This refund is already ${r.status}.`);
      if (approve) {
        const p = (await refundable(c, r.booking_id)).find((x) => x.id === r.payment_id);
        if (!p || p.available < Number(r.amount)) throw new ConflictException(`Only ${inr(p?.available ?? 0)} can still be refunded from that payment.`);
      }
      await c.query(`UPDATE refund SET status = $2, approved_by = CASE WHEN $2 = 'approved' THEN $3::uuid END, decided_at = now(), decision_note = $4, next_attempt_at = CASE WHEN $2 = 'approved' THEN now() END WHERE id = $1`, [id, approve ? 'approved' : 'rejected', by.id, note]);
      await audit(c, { actorType: 'user', actorId: by.id, action: approve ? 'refund.approved' : 'refund.rejected', entityType: 'refund', entityId: id, requestId: meta.requestId, reason: note, details: { bookingId: r.booking_id, amount: Number(r.amount) } });
    });
    if (approve) await this.processDue().catch(() => undefined);
  }

  /** Finance paid an approved offline refund: record the bank reference. */
  async markOffline(by: Principal, id: string, reference: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const r = (await c.query(`SELECT * FROM refund WHERE id = $1 FOR UPDATE`, [id])).rows[0];
      if (!r || r.provider !== 'offline') throw new NotFoundException('Offline refund not found.');
      if (r.status !== 'approved') throw new ConflictException(`This refund is ${r.status}.`);
      await c.query(`UPDATE refund SET status = 'succeeded', offline_ref = $2, completed_at = now() WHERE id = $1`, [id, reference]);
      await this.notify.enqueue(c, r.booking_id, 'refund_sent', { key: id, lines: [`Refund: ${inr(Number(r.amount))} (bank reference ${reference}).`] });
      await audit(c, { actorType: 'user', actorId: by.id, action: 'refund.paid_offline', entityType: 'refund', entityId: id, requestId: meta.requestId, details: { reference } });
    });
  }

  /** Sends approved online refunds and checks those in flight (asking before retrying). */
  async processDue(): Promise<number> {
    const { rows } = await this.db.pool.query(
      `SELECT id FROM refund WHERE provider <> 'offline' AND status IN ('approved', 'processing') AND (next_attempt_at IS NULL OR next_attempt_at <= now()) ORDER BY created_at LIMIT 50`,
    );
    for (const r of rows) await this.execute(r.id).catch(() => undefined);
    return rows.length;
  }

  async execute(id: string): Promise<string> {
    const claim = await this.db.tx(async (c) => {
      const r = (await c.query(`SELECT r.*, p.provider_payment_id FROM refund r JOIN payment p ON p.id = r.payment_id WHERE r.id = $1 FOR UPDATE OF r SKIP LOCKED`, [id])).rows[0];
      if (!r || r.provider === 'offline' || !['approved', 'processing'].includes(r.status)) return null;
      await c.query(`UPDATE refund SET status = 'processing', attempts = attempts + 1, next_attempt_at = now() + make_interval(mins => least(60, power(2, attempts)::int)) WHERE id = $1`, [id]);
      return r;
    });
    if (!claim) return 'skipped';
    // Ask first when an earlier try may have reached the provider; then (re)send with the same key.
    let res = claim.status === 'processing' ? await this.provider.fetchRefund(id) : { refundId: null, status: 'unknown' as const };
    if (res.status === 'unknown') res = await this.provider.refund({ paymentId: claim.provider_payment_id, amount: Number(claim.amount), idempotencyKey: id }).catch((e) => ({ refundId: null, status: 'unknown' as const, error: String((e as Error).message) }));
    await this.db.tx(async (c) => {
      if (res.status === 'processed') {
        const u = await c.query(`UPDATE refund SET status = 'succeeded', provider_refund_id = $2, completed_at = now(), last_error = NULL WHERE id = $1 AND status = 'processing'`, [id, res.refundId]);
        if (u.rowCount) await this.notify.enqueue(c, claim.booking_id, 'refund_sent', { key: id, lines: [`Refund: ${inr(Number(claim.amount))}.`] });
      } else if (res.status === 'failed') {
        await c.query(`UPDATE refund SET status = 'failed', provider_refund_id = $2, last_error = $3 WHERE id = $1 AND status = 'processing'`, [id, res.refundId, res.error ?? 'declined by the provider']);
      } else {
        await c.query(`UPDATE refund SET provider_refund_id = coalesce($2, provider_refund_id), last_error = $3 WHERE id = $1`, [id, res.refundId, res.error ?? `provider says ${res.status}`]);
      }
    });
    return res.status;
  }

  /** refund.processed / refund.failed events from the provider (inside PaymentService.apply's transaction). */
  async applyProviderEvent(c: PoolClient, e: ProviderEvent): Promise<string> {
    if (!e.refundId) return 'bad_refund_event';
    const r = (await c.query(`SELECT id, booking_id, amount, status FROM refund WHERE provider_refund_id = $1 FOR UPDATE`, [e.refundId])).rows[0];
    if (!r) return 'unknown_refund';
    if (r.status !== 'processing') return `refund_already_${r.status}`;
    if (e.type === 'refund.processed') {
      await c.query(`UPDATE refund SET status = 'succeeded', completed_at = now(), last_error = NULL WHERE id = $1`, [r.id]);
      await this.notify.enqueue(c, r.booking_id, 'refund_sent', { key: r.id, lines: [`Refund: ${inr(Number(r.amount))}.`] });
      return 'refund_succeeded';
    }
    await c.query(`UPDATE refund SET status = 'failed', last_error = 'declined by the provider' WHERE id = $1`, [r.id]);
    return 'refund_failed';
  }

  /**
   * A booking that had payments ended before confirmation (not available, or cancelled while pending): request a full
   * refund of every payment, for a second person to approve. Called inside BookingService's transaction.
   */
  static async refundAllRequested(c: PoolClient, bookingId: string, kind: 'not_available' | 'cancellation', reason: string, by: string | null): Promise<number> {
    let n = 0;
    for (const p of await refundable(c, bookingId)) {
      if (p.available <= 0) continue;
      await RefundService.insertRequest(c, { bookingId, paymentId: p.id, amount: p.available, kind, reason, by, provider: p.provider, calc: { rule: 'ended-before-confirmation-full-refund-v1' } });
      n++;
    }
    return n;
  }
}
