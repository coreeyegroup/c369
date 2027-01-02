/**
 * Quote, hold, checkout and the booking desk (Phase 2, DEC-17).
 * - Quotes are priced on the server from the published version; the client never sends a price. A quote expires.
 * - A hold reserves seats and rooms together with one conditional UPDATE on the departure's counters, so concurrent
 *   requests for the last seat give exactly one hold (the database CHECKs refuse oversell too).
 * - An expired hold is released by a guarded status change (held → hold_expired), so capacity returns exactly once,
 *   whether the sweep, a new hold attempt or the Customer gets there first.
 * - Checkout turns held seats into booked seats and waits for the tour desk to confirm (manual supplier
 *   confirmation for the pilot). Payment arrives in Phase 3.
 * - Every status change is written to booking_event in the same transaction.
 * Must never: trust a client price, let a counter pass capacity, release a hold twice, or show a booking to someone
 * who is not its Customer, its guest-token holder or staff with bookings.read.
 * Consumers: BookingController.
 */
import { BadRequestException, ConflictException, ForbiddenException, GoneException, Inject, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { PoolClient } from 'pg';
import { normaliseMobile, type Booking, type BookingStatus, type Quote, type QuoteRequest } from '@c369/contracts';
import { DatabaseService } from '../db/database.service';
import { every } from '../common/jobs';
import type { Principal } from '../identity/identity.service';
import { inScope } from '../identity/policy';
import { NotifyService } from '../notify/notify.service';
import { CONFIG, type Config } from '../config';
import { WaitlistOffers } from '../aftercare/waitlist.offers';
import { inr, totalsOf } from '../payments/books';
import { DocumentService } from '../payments/document.service';
import { bookingExtras } from '../payments/extras';
import { dueOf, netPaid, payOptions, todayIst } from '../payments/money';
import { RefundService } from '../payments/refund.service';
import { loadSiteSettings } from '../site/site.service';
import { ShareService } from './share.service';
import { freezePlan } from '../commission/commission.facts';
import { AttributionService } from '../programme/attribution.service';
import { loadProgrammeSettings } from '../programme/programme.common';
import { DEPARTURE_SQL, loadBookingSettings, toDeparture, toVersion, VERSION_COLUMNS } from './catalog.service';

const sha = (s: string) => createHash('sha256').update(s).digest();
type Line = { label: string; quantity: number; unit: number; amount: number };
const line = (label: string, quantity: number, unit: number): Line => ({ label, quantity, unit, amount: quantity * unit });

/** Thrown when capacity is gone: the client can offer the waitlist. */
export class SoldOutException extends ConflictException {
  constructor(waitlist: boolean) {
    super({ statusCode: 409, error: 'Conflict', code: 'sold_out', waitlist, message: 'Sorry, these seats or rooms were just taken. Choose another departure or join the waitlist.' });
  }
}

@Injectable()
export class BookingService implements OnModuleInit, OnModuleDestroy {
  private sweep?: NodeJS.Timeout;
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(NotifyService) private readonly notify: NotifyService,
    @Inject(DocumentService) private readonly docs: DocumentService,
    @Inject(WaitlistOffers) private readonly offers: WaitlistOffers,
    @Inject(CONFIG) private readonly cfg: Config,
  ) {}

  onModuleInit(): void {
    // Expired holds also release on every hold attempt and booking read; the sweep covers quiet periods.
    this.sweep = every(this.db.pool, 'holds', 60, () => this.releaseExpired());
  }
  onModuleDestroy(): void {
    if (this.sweep) clearInterval(this.sweep);
  }

  /* ---------- Quote ---------- */

  async quote(req: QuoteRequest, user: Principal | undefined, opts: { staff?: boolean } = {}): Promise<Quote> {
    const s = await loadBookingSettings(this.db.pool);
    if (!user && !s.guest_checkout && !opts.staff) throw new ForbiddenException('Please sign in to get a quote.');
    const dep = await this.db.pool.query(`${DEPARTURE_SQL.replace('$CUTOFF', '$2')} WHERE d.id = $1`, [req.departureId, s.booking_cutoff_days]);
    const d = dep.rows[0];
    if (!d) throw new NotFoundException('Departure not found.');
    const departure = toDeparture(d);
    if (departure.availability === 'closed') throw new GoneException('This departure is closed for booking.');
    const ver = await this.db.pool.query(
      `SELECT p.code, ${VERSION_COLUMNS} FROM tour_package p JOIN tour_version v ON v.package_id = p.id AND v.status = 'published' WHERE p.id = $1 AND p.status = 'active'`,
      [d.package_id],
    );
    if (!ver.rows[0]) throw new GoneException('This tour is not on sale.');
    if ((await loadSiteSettings(this.db.pool)).hidden_tours.includes(ver.rows[0].code)) throw new GoneException('This tour is not on sale.');
    const v = toVersion(ver.rows[0]);

    const { adults, childrenBed, childrenNoBed, infants, rooms } = req;
    const travellers = adults + childrenBed + childrenNoBed + infants;
    if (travellers > s.max_travellers) throw new BadRequestException(`At most ${s.max_travellers} travellers in one booking.`);
    const lines: Line[] = [];
    let roomCount = 0;
    if (v.nights > 0) {
      if (rooms.single + rooms.double * 2 + rooms.triple * 3 !== adults) throw new BadRequestException('Rooms must fit the adults exactly: single = 1, double = 2, triple = 3 adults.');
      const room = (n: number, per: number, price: number | null, label: string) => {
        if (!n) return;
        if (price === null) throw new BadRequestException(`${label} rooms are not offered on this tour.`);
        lines.push(line(`Adult, ${label.toLowerCase()} room (per person)`, n * per, price));
      };
      room(rooms.single, 1, v.priceSingle, 'Single');
      room(rooms.double, 2, v.priceDouble, 'Double');
      room(rooms.triple, 3, v.priceTriple, 'Triple');
      roomCount = rooms.single + rooms.double + rooms.triple;
    } else {
      const perPerson = v.priceDouble ?? v.priceSingle ?? v.priceTriple!;
      lines.push(line('Adult', adults, perPerson));
    }
    const kid = (n: number, price: number | null, label: string) => {
      if (!n) return;
      if (price === null) throw new BadRequestException(`${label} are not offered on this tour.`);
      lines.push(line(label, n, price));
    };
    kid(childrenBed, v.priceChildBed, 'Children with a bed');
    kid(childrenNoBed, v.priceChildNoBed, 'Children without a bed');
    kid(infants, v.priceInfant, 'Infants');
    const payingPeople = adults + childrenBed + childrenNoBed;
    if (departure.supplement !== 0) lines.push(line(departure.supplement > 0 ? 'Departure supplement (per person)' : 'Departure offer (per person)', payingPeople, departure.supplement));
    for (const code of new Set(req.addons)) {
      const a = v.addons.find((x) => x.code === code);
      if (!a) throw new BadRequestException(`Unknown add-on "${code}".`);
      lines.push(line(a.per === 'person' ? `${a.name} (per person)` : a.name, a.per === 'person' ? payingPeople : 1, a.price));
    }
    const total = lines.reduce((t, l) => t + l.amount, 0);
    if (total <= 0) throw new BadRequestException('This selection has no price. Please contact us.');
    const seats = adults + childrenBed + childrenNoBed + (s.infant_takes_seat ? infants : 0);

    const { rows } = await this.db.pool.query(
      `INSERT INTO quote (departure_id, version_id, request, lines, total, seats, rooms, expires_at, user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, now() + make_interval(mins => $8), $9) RETURNING id, expires_at`,
      [req.departureId, v.id, JSON.stringify(req), JSON.stringify(lines), total, seats, roomCount, s.quote_minutes, user?.id ?? null],
    );
    return {
      id: rows[0].id, departureId: req.departureId, tourCode: ver.rows[0].code, tourTitle: v.title, versionNo: v.versionNo,
      startDate: departure.startDate, endDate: departure.endDate, lines, total, seats, rooms: roomCount, expiresAt: rows[0].expires_at.toISOString(),
      cancellation: v.cancellation, policyText: v.policyText,
    };
  }

  /* ---------- Hold ---------- */

  /** Reserves seats and rooms for a quote. Returns the booking and, for a guest, a one-time access token. */
  async hold(quoteId: string, user: Principal | undefined, shareCookie?: string, opts: { staff?: boolean } = {}): Promise<{ booking: Booking; guestToken: string | null }> {
    const s = await loadBookingSettings(this.db.pool);
    const shareWindow = shareCookie ? (await loadSiteSettings(this.db.pool)).share_window_days : 0;
    if (!user && !s.guest_checkout && !opts.staff) throw new ForbiddenException('Please sign in to book.');
    const q = await this.db.pool.query(
      `SELECT q.*, q.expires_at <= now() AS expired, v.cancellation, v.policy_text, v.title FROM quote q JOIN tour_version v ON v.id = q.version_id WHERE q.id = $1`,
      [quoteId],
    );
    const quote = q.rows[0];
    if (!quote) throw new NotFoundException('Quote not found.');
    if (quote.user_id && quote.user_id !== user?.id) throw new NotFoundException('Quote not found.');
    if (quote.expired) throw new GoneException('This quote has expired. Prices are checked again: ask for a new quote.');
    await this.releaseExpired(quote.departure_id);
    const token = user ? null : randomBytes(24).toString('base64url');
    const id = await this.db.tx(async (c) => {
      await c.query('SELECT 1 FROM quote WHERE id = $1 FOR UPDATE', [quoteId]); // one hold per quote, even on a double click
      const dup = await c.query('SELECT 1 FROM booking WHERE quote_id = $1', [quoteId]);
      if (dup.rowCount) throw new ConflictException('This quote is already used by a booking. Ask for a new quote to book again.');
      const cap = await c.query(
        `UPDATE departure SET seats_held = seats_held + $2, rooms_held = rooms_held + $3
          WHERE id = $1 AND status = 'open' AND start_date >= (now() AT TIME ZONE 'Asia/Kolkata')::date + $4::int
            AND seats_total - seats_held - seats_booked >= $2 AND rooms_total - rooms_held - rooms_booked >= $3
          RETURNING id`,
        [quote.departure_id, quote.seats, quote.rooms, s.booking_cutoff_days],
      );
      if (!cap.rowCount) {
        const still = await c.query(`SELECT status = 'open' AND start_date >= (now() AT TIME ZONE 'Asia/Kolkata')::date + $2::int AS open FROM departure WHERE id = $1`, [quote.departure_id, s.booking_cutoff_days]);
        if (!still.rows[0]?.open) throw new GoneException('This departure is closed for booking.');
        throw new SoldOutException(s.waitlist_enabled);
      }
      const ref = await c.query(`SELECT 'C369-' || nextval('booking_ref_seq') AS r`);
      const { rows } = await c.query(
        `INSERT INTO booking (reference, quote_id, departure_id, version_id, customer_id, status, seats, rooms, lines, total, policy, hold_expires_at, guest_token_hash)
         VALUES ($1, $2, $3, $4, $5, 'held', $6, $7, $8, $9, $10, now() + make_interval(mins => $11), $12) RETURNING id`,
        [ref.rows[0].r, quoteId, quote.departure_id, quote.version_id, user?.id ?? null, quote.seats, quote.rooms, JSON.stringify(quote.lines), quote.total,
          JSON.stringify({ cancellation: quote.cancellation, policyText: quote.policy_text }), s.hold_minutes, token ? sha(token) : null],
      );
      await BookingService.event(c, rows[0].id, null, 'held', user?.id ?? null, 'Seats and rooms held');
      // 0.21.0 (DEC-31): freeze which Member's link this booking followed, if any. Never touches the price.
      if (shareCookie) await ShareService.record(c, rows[0].id, user?.id ?? null, shareCookie, shareWindow);
      return rows[0].id as string;
    });
    return { booking: await this.load(id), guestToken: token };
  }

  /** Releases every expired hold (or those of one departure) exactly once; returns how many were released. */
  async releaseExpired(departureId?: string): Promise<number> {
    return this.db.tx(async (c) => {
      const { rows } = await c.query(
        `UPDATE booking SET status = 'hold_expired', updated_at = now()
          WHERE status = 'held' AND hold_expires_at <= now() AND ($1::uuid IS NULL OR departure_id = $1)
          RETURNING id, departure_id, seats, rooms`,
        [departureId ?? null],
      );
      for (const b of rows) {
        await c.query('UPDATE departure SET seats_held = seats_held - $2, rooms_held = rooms_held - $3 WHERE id = $1', [b.departure_id, b.seats, b.rooms]);
        await BookingService.event(c, b.id, 'held', 'hold_expired', null, 'Hold time ended; seats and rooms released');
        await this.notify.enqueue(c, b.id, 'hold_expired');
      }
      return rows.length;
    }).then(async (n) => {
      if (n) await this.offers.offer(departureId).catch(() => undefined);
      return n;
    });
  }

  /* ---------- Checkout and changes ---------- */

  async checkout(ref: string, access: { user?: Principal; token?: string }, input: { contactName: string; contactEmail?: string; contactMobile?: string; memberCode?: string; travellers: { fullName: string; kind: string; age: number | null; nationality?: string | null; dateOfBirth?: string | null }[]; passportsValid?: boolean; gstin?: string }, opts: { template?: 'received' | 'phone_booking'; staffId?: string; note?: string } = {}): Promise<Booking> {
    const b = await this.authorised(ref, access, false);
    await this.releaseExpired(b.departure_id);
    if (!input.contactEmail && !input.contactMobile) throw new BadRequestException('Give an email or a mobile number so we can reach you.');
    const mobile = input.contactMobile ? normaliseMobile(input.contactMobile) : null;
    if (input.contactMobile && !mobile) throw new BadRequestException('The mobile number does not look right.');
    const q = await this.db.pool.query('SELECT q.request, v.child_max_age, v.infant_max_age, v.category FROM quote q JOIN tour_version v ON v.id = q.version_id WHERE q.id = $1', [b.quote_id]);
    const r = q.rows[0].request as QuoteRequest;
    const { child_max_age: childMax, infant_max_age: infantMax } = q.rows[0];
    // International journeys (0.17.0, DEC-27): nationality, date of birth and the passport-validity check, while the
    // Website setting asks for them. Passport numbers are never taken here.
    if (q.rows[0].category === 'international' && (await loadSiteSettings(this.db.pool)).international_details) {
      for (const t of input.travellers) {
        if (!t.nationality) throw new BadRequestException(`${t.fullName}: give the nationality as on the passport.`);
        if (!t.dateOfBirth) throw new BadRequestException(`${t.fullName}: give the date of birth as on the passport.`);
      }
      if (!input.passportsValid) throw new BadRequestException('Please confirm that every traveller has a passport valid for six months after the return date.');
    }
    for (const t of input.travellers) if (t.dateOfBirth && (t.dateOfBirth > new Date().toISOString().slice(0, 10) || t.dateOfBirth < '1900-01-01')) throw new BadRequestException(`${t.fullName}: the date of birth does not look right.`);
    for (const t of input.travellers) {
      if (t.age === null) {
        if (t.kind !== 'adult') throw new BadRequestException(`${t.fullName}: give the age of each child and infant.`);
        continue;
      }
      if (t.kind === 'infant' && t.age > infantMax) throw new BadRequestException(`${t.fullName}: infants are up to ${infantMax} years old on this tour.`);
      if ((t.kind === 'child_bed' || t.kind === 'child_no_bed') && (t.age <= infantMax || t.age > childMax)) throw new BadRequestException(`${t.fullName}: children are ${infantMax + 1} to ${childMax} years old on this tour.`);
      if (t.kind === 'adult' && t.age <= childMax) throw new BadRequestException(`${t.fullName}: adults are older than ${childMax} on this tour.`);
    }
    const count = (k: string) => input.travellers.filter((t) => t.kind === k).length;
    if (count('adult') !== r.adults || count('child_bed') !== (r.childrenBed ?? 0) || count('child_no_bed') !== (r.childrenNoBed ?? 0) || count('infant') !== (r.infants ?? 0)) {
      throw new BadRequestException('The travellers must match the quote (adults, children and infants).');
    }
    const programmeSettings = await loadProgrammeSettings(this.db.pool);
    await this.db.tx(async (c) => {
      const cur = await c.query('SELECT status, hold_expires_at <= now() AS expired FROM booking WHERE id = $1 FOR UPDATE', [b.id]);
      if (cur.rows[0].status === 'hold_expired' || (cur.rows[0].status === 'held' && cur.rows[0].expired)) throw new GoneException('The hold has ended and the seats were released. Ask for a new quote.');
      if (cur.rows[0].status !== 'held') throw new ConflictException('This booking is already checked out.');
      await c.query('UPDATE departure SET seats_held = seats_held - $2, rooms_held = rooms_held - $3, seats_booked = seats_booked + $2, rooms_booked = rooms_booked + $3 WHERE id = $1', [b.departure_id, b.seats, b.rooms]);
      await c.query(
        `UPDATE booking SET status = 'pending_confirmation', contact_name = $2, contact_email = $3, contact_mobile = $4, lookup_hash = $5,
                passports_valid = $6, gstin = $7, updated_at = now() WHERE id = $1`,
        [b.id, input.contactName, input.contactEmail ?? null, mobile, input.contactEmail ? sha(input.contactEmail.toLowerCase()) : null, input.passportsValid ?? false, input.gstin ?? ''],
      );
      // 0.24.0 (DEC-34): credit the tour line to at most one Member (code > link > repeat), frozen with the booking.
      await AttributionService.attribute(c, b.id, b.customer_id ?? null, input.memberCode ?? '', programmeSettings);
      let i = 0;
      for (const t of input.travellers)
        await c.query('INSERT INTO booking_traveller (booking_id, position, full_name, kind, age, nationality, date_of_birth) VALUES ($1, $2, $3, $4, $5, $6, $7)', [
          b.id, ++i, t.fullName, t.kind, t.age, t.nationality || null, t.dateOfBirth || null,
        ]);
      // 0.28.0 (DEC-39): freeze the commission plan and costs that apply today; later changes never reach this booking.
      await freezePlan(c, b.id);
      await BookingService.event(c, b.id, 'held', 'pending_confirmation', opts.staffId ?? access.user?.id ?? null, opts.staffId ? `Booked by phone: ${opts.note ?? ''}` : 'Checkout completed');
      if (opts.staffId) await c.query(`UPDATE booking SET channel = 'phone', created_by_staff = $2 WHERE id = $1`, [b.id, opts.staffId]);
      const s = await loadBookingSettings(c);
      const lines = s.pay_before_confirmation && s.online_payments && this.cfg.payments.provider !== 'off' ? ['You can pay now from your booking page, or wait for our confirmation. If we cannot confirm, everything you paid is refunded.'] : undefined;
      await this.notify.enqueue(c, b.id, opts.template ?? 'received', { lines });
    });
    return this.load(b.id);
  }

  /** The Customer (or guest) cancels before confirmation: capacity goes back at once. */
  async cancelByCustomer(ref: string, access: { user?: Principal; token?: string }): Promise<Booking> {
    const b = await this.authorised(ref, access, false);
    if (netPaid(await totalsOf(this.db.pool, b.id)) > 0) throw new ConflictException('You have paid towards this booking: ask to cancel it instead, so we can work out your refund.');
    await this.transition(b.id, ['held', 'pending_confirmation'], 'cancelled', access.user?.id ?? null, 'Cancelled by the Customer before confirmation');
    return this.load(b.id);
  }

  /** The tour desk: confirm or reject a pending booking, or cancel one not yet confirmed. */
  async decide(by: Principal, id: string, action: 'confirm' | 'reject' | 'cancel', reason: string): Promise<Booking> {
    const own = await this.db.pool.query('SELECT customer_id::text FROM booking WHERE id = $1', [id]);
    if (!own.rows[0] || !inScope(by.scopes['bookings.update'], by.id, { ownerId: own.rows[0].customer_id })) throw new NotFoundException('Booking not found.');
    if (action === 'confirm') await this.transition(id, ['pending_confirmation'], 'confirmed', by.id, reason);
    else if (action === 'reject') await this.transition(id, ['pending_confirmation'], 'rejected', by.id, reason);
    else {
      const cur = await this.db.pool.query('SELECT status FROM booking WHERE id = $1', [id]);
      if (cur.rows[0]?.status === 'confirmed') throw new ConflictException('A confirmed booking is cancelled with "Cancel booking" in its aftercare panel: it works out the refund from the policy and a second person approves it.');
      await this.transition(id, ['held', 'pending_confirmation'], 'cancelled', by.id, reason);
    }
    await this.db.pool.query('UPDATE booking SET operator_note = $2 WHERE id = $1', [id, reason]);
    return this.load(id);
  }

  /** One guarded status change; releases capacity when a held or pending booking ends. */
  private async transition(id: string, from: BookingStatus[], to: BookingStatus, actor: string | null, reason: string): Promise<void> {
    await this.db.tx(async (c) => {
      const { rows } = await c.query('SELECT status, departure_id, seats, rooms FROM booking WHERE id = $1 FOR UPDATE', [id]);
      const b = rows[0];
      if (!b) throw new NotFoundException('Booking not found.');
      if (!from.includes(b.status)) throw new ConflictException(`This booking is ${b.status.replace('_', ' ')}; it cannot become ${to.replace('_', ' ')}.`);
      if (to === 'cancelled' || to === 'rejected') {
        if (b.status === 'held') await c.query('UPDATE departure SET seats_held = seats_held - $2, rooms_held = rooms_held - $3 WHERE id = $1', [b.departure_id, b.seats, b.rooms]);
        if (b.status === 'pending_confirmation') await c.query('UPDATE departure SET seats_booked = seats_booked - $2, rooms_booked = rooms_booked - $3 WHERE id = $1', [b.departure_id, b.seats, b.rooms]);
      }
      await c.query('UPDATE booking SET status = $2, updated_at = now() WHERE id = $1', [id, to]);
      await BookingService.event(c, id, b.status, to, actor, reason);
      // Phase 3 (0.23.0): money paid before confirmation goes back (requested here, approved by a second person).
      const paidBack = to === 'rejected' || to === 'cancelled' ? await RefundService.refundAllRequested(c, id, to === 'rejected' ? 'not_available' : 'cancellation', `Booking ${to === 'rejected' ? 'could not be confirmed' : 'cancelled before confirmation'}: ${reason}`, actor) : 0;
      const backLine = paidBack ? ['Everything you paid will be refunded to the way you paid; you will get an email when it is sent.'] : undefined;
      // The customer hears about every outcome after checkout (a hold cancelled before checkout has no contact yet).
      if (to === 'confirmed') {
        await this.docs.invoice(c, id, actor);
        const v = await this.docs.voucher(c, id, actor);
        await this.notify.enqueue(c, id, 'confirmed', { lines: await this.payLines(c, id) });
        if (v) await this.notify.enqueue(c, id, 'voucher_ready', { key: v, lines: [`Voucher: ${v}`] });
      } else if (to === 'rejected') await this.notify.enqueue(c, id, 'not_available', { lines: backLine });
      else if (to === 'cancelled' && b.status === 'pending_confirmation') await this.notify.enqueue(c, id, 'cancelled', { lines: backLine });
    });
    if (to === 'cancelled' || to === 'rejected') {
      const d = await this.db.pool.query('SELECT departure_id FROM booking WHERE id = $1', [id]);
      await this.offers.offer(d.rows[0]?.departure_id).catch(() => undefined);
    }
  }

  /** What to pay after confirmation, in plain words (none when nothing is due or online payment is closed). */
  private async payLines(c: PoolClient, id: string): Promise<string[] | undefined> {
    const s = await loadBookingSettings(c);
    const t = await totalsOf(c, id);
    if (dueOf(t) <= 0) return ['Your booking is fully paid.'];
    const d = await c.query(`SELECT to_char(d.start_date, 'YYYY-MM-DD') AS start FROM booking b JOIN departure d ON d.id = b.departure_id WHERE b.id = $1`, [id]);
    const o = payOptions(t, { depositPercent: s.deposit_percent, startDate: d.rows[0].start, balanceDueDays: s.balance_due_days, today: todayIst() });
    const online = s.online_payments && this.cfg.payments.provider !== 'off';
    const dep = o.options.find((x) => x.option === 'deposit');
    const how = online ? 'Pay online from your booking page.' : 'Our team will send you bank transfer details.';
    return dep ? [`To secure your place, pay a deposit of ${inr(dep.amount)} now and the balance by ${o.balanceDueDate}. ${how}`] : [`Amount to pay: ${inr(dueOf(t))}. ${how}`];
  }

  private static async event(c: PoolClient, bookingId: string, from: string | null, to: string, actor: string | null, reason: string): Promise<void> {
    await c.query('INSERT INTO booking_event (booking_id, from_status, to_status, actor_id, reason) VALUES ($1, $2, $3, $4, $5)', [bookingId, from, to, actor, reason]);
  }

  /* ---------- Reading ---------- */

  /** The booking for its Customer, its guest-token holder, or staff with bookings.read; otherwise 404. */
  async authorised(ref: string, access: { user?: Principal; token?: string }, staffOk = true) {
    const { rows } = await this.db.pool.query('SELECT id, customer_id::text, guest_token_hash, departure_id, quote_id, seats, rooms FROM booking WHERE reference = $1', [ref.toUpperCase()]);
    const b = rows[0];
    const hidden = new NotFoundException('Booking not found.');
    if (!b) throw hidden;
    const own = access.user && b.customer_id === access.user.id;
    const guest = !b.customer_id && access.token && b.guest_token_hash && b.guest_token_hash.length === 32 && timingSafeEqual(b.guest_token_hash, sha(access.token));
    const staff = staffOk && access.user?.permissions.includes('bookings.read') && inScope(access.user.scopes['bookings.read'], access.user.id, { ownerId: b.customer_id });
    if (!own && !guest && !staff) throw hidden;
    return b;
  }

  async byReference(ref: string, access: { user?: Principal; token?: string }): Promise<Booking> {
    const b = await this.authorised(ref, access);
    await this.releaseExpired(b.departure_id);
    return this.load(b.id);
  }

  /** A guest finds a booking by reference and the email given at checkout. */
  async lookup(ref: string, email: string): Promise<Booking> {
    const { rows } = await this.db.pool.query('SELECT id, lookup_hash FROM booking WHERE reference = $1', [ref.trim().toUpperCase()]);
    const h = sha(email.trim().toLowerCase());
    if (!rows[0]?.lookup_hash || !timingSafeEqual(rows[0].lookup_hash, h)) throw new NotFoundException('No booking matches that reference and email.');
    return this.load(rows[0].id);
  }

  async mine(user: Principal): Promise<Booking[]> {
    const { rows } = await this.db.pool.query('SELECT id FROM booking WHERE customer_id = $1 ORDER BY created_at DESC LIMIT 100', [user.id]);
    return Promise.all(rows.map((r) => this.load(r.id)));
  }

  /** The desk queue: pending confirmations first. Staff see only bookings within their bookings.read scope (DEC-16). */
  async queue(by: Principal, status?: string): Promise<Booking[]> {
    await this.releaseExpired();
    const scopes = by.scopes['bookings.read'] ?? [];
    const all = scopes.includes('all');
    const { rows } = await this.db.pool.query(
      `SELECT id, customer_id::text FROM booking WHERE ($1::text IS NULL OR status = $1) AND ($2 OR customer_id = $3)
        ORDER BY CASE status WHEN 'pending_confirmation' THEN 0 WHEN 'held' THEN 1 ELSE 2 END, created_at DESC LIMIT 200`,
      [status ?? null, all, by.id],
    );
    return Promise.all(rows.filter((r) => inScope(scopes, by.id, { ownerId: r.customer_id })).map((r) => this.load(r.id, true)));
  }

  /** How many bookings are in each status, within the person's bookings.read scope (desk filter counts, 0.9.0). */
  async counts(by: Principal): Promise<Record<string, number>> {
    const scopes = by.scopes['bookings.read'] ?? [];
    const { rows } = await this.db.pool.query(
      `SELECT status, customer_id::text, count(*)::int AS n FROM booking WHERE $1 OR customer_id = $2 GROUP BY status, customer_id`,
      [scopes.includes('all'), by.id],
    );
    const out: Record<string, number> = {};
    for (const r of rows) if (inScope(scopes, by.id, { ownerId: r.customer_id })) out[r.status] = (out[r.status] ?? 0) + r.n;
    return out;
  }

  /** One booking for staff, within their bookings.read scope; otherwise 404. */
  async staffOne(by: Principal, id: string): Promise<Booking> {
    const { rows } = await this.db.pool.query('SELECT customer_id::text FROM booking WHERE id = $1', [id]);
    if (!rows[0] || !inScope(by.scopes['bookings.read'], by.id, { ownerId: rows[0].customer_id })) throw new NotFoundException('Booking not found.');
    return this.load(id, true);
  }

  /** One booking. withNotices adds the customer messages: staff views only (their scope is checked by the caller). */
  async load(id: string, withNotices = false): Promise<Booking> {
    const { rows } = await this.db.pool.query(
      `SELECT b.*, q.request, p.code, v.title, v.version_no, v.category, to_char(d.start_date, 'YYYY-MM-DD') AS start_date, to_char(d.end_date, 'YYYY-MM-DD') AS end_date, d.allotment
         FROM booking b JOIN departure d ON d.id = b.departure_id JOIN tour_version v ON v.id = b.version_id JOIN tour_package p ON p.id = v.package_id
         JOIN quote q ON q.id = b.quote_id
        WHERE b.id = $1`,
      [id],
    );
    const b = rows[0];
    if (!b) throw new NotFoundException('Booking not found.');
    const tr = await this.db.pool.query(`SELECT full_name, kind, age, nationality, to_char(date_of_birth, 'YYYY-MM-DD') AS dob FROM booking_traveller WHERE booking_id = $1 ORDER BY position`, [id]);
    const ev = await this.db.pool.query('SELECT from_status, to_status, reason, at FROM booking_event WHERE booking_id = $1 ORDER BY id', [id]);
    return {
      id: b.id, reference: b.reference, status: b.status, tourCode: b.code, tourTitle: b.title, versionNo: b.version_no, startDate: b.start_date, endDate: b.end_date,
      seats: b.seats, rooms: b.rooms,
      party: { adults: b.request.adults, childrenBed: b.request.childrenBed ?? 0, childrenNoBed: b.request.childrenNoBed ?? 0, infants: b.request.infants ?? 0 },
      lines: b.lines, total: Number(b.total), policy: b.policy, holdExpiresAt: b.status === 'held' ? b.hold_expires_at.toISOString() : null,
      contactName: b.contact_name, contactEmail: b.contact_email, contactMobile: b.contact_mobile,
      travellers: tr.rows.map((t) => ({ fullName: t.full_name, kind: t.kind, age: t.age, nationality: t.nationality, dateOfBirth: t.dob })), operatorNote: b.operator_note, allotment: b.allotment,
      category: b.category, gstin: b.gstin ?? '',
      createdAt: b.created_at.toISOString(), events: ev.rows.map((e) => ({ from: e.from_status, to: e.to_status, reason: e.reason, at: e.at.toISOString() })),
      notices: withNotices ? await this.notify.forBooking(id) : [],
      ...(await bookingExtras(this.db.pool, this.cfg, id, withNotices)),
    };
  }

  /* ---------- Waitlist ---------- */

  async joinWaitlist(input: { departureId: string; seats: number; contactName: string; contactEmail?: string; contactMobile?: string }, user: Principal | undefined): Promise<{ ok: true }> {
    const s = await loadBookingSettings(this.db.pool);
    if (!s.waitlist_enabled) throw new ForbiddenException('The waitlist is switched off.');
    if (!input.contactEmail && !input.contactMobile) throw new BadRequestException('Give an email or a mobile number.');
    const d = await this.db.pool.query('SELECT 1 FROM departure WHERE id = $1', [input.departureId]);
    if (!d.rowCount) throw new NotFoundException('Departure not found.');
    await this.db.pool.query(
      'INSERT INTO waitlist_entry (departure_id, seats, contact_name, contact_email, contact_mobile, customer_id) VALUES ($1, $2, $3, $4, $5, $6)',
      [input.departureId, input.seats, input.contactName, input.contactEmail ?? null, input.contactMobile ? normaliseMobile(input.contactMobile) : null, user?.id ?? null],
    );
    return { ok: true };
  }

  /** Waitlist entries within the person's bookings.read scope (DEC-16): contact details are personal data. */
  async waitlist(by: Principal): Promise<{ id: string; departureId: string; tourTitle: string; startDate: string; seats: number; contactName: string; contactEmail: string | null; contactMobile: string | null; status: string; createdAt: string }[]> {
    const { rows } = await this.db.pool.query(
      `SELECT w.*, v.title, to_char(d.start_date, 'YYYY-MM-DD') AS start_date FROM waitlist_entry w JOIN departure d ON d.id = w.departure_id
         LEFT JOIN tour_version v ON v.package_id = d.package_id AND v.status = 'published'
        WHERE $1 OR w.customer_id = $2 ORDER BY w.created_at DESC LIMIT 200`,
      [(by.scopes['bookings.read'] ?? []).includes('all'), by.id],
    );
    return rows.filter((w) => inScope(by.scopes['bookings.read'], by.id, { ownerId: w.customer_id })).map((w) => ({ id: w.id, departureId: w.departure_id, tourTitle: w.title ?? '', startDate: w.start_date, seats: w.seats, contactName: w.contact_name, contactEmail: w.contact_email, contactMobile: w.contact_mobile, status: w.status, createdAt: w.created_at.toISOString() }));
  }
}
