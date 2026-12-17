/**
 * Aftercare and delivery (0.23.0, DEC-33, build plan Phase 3): traveller substitutions, add-on and itinerary changes,
 * completion evidence (completed, partly delivered, no-show), staff phone bookings, supplier records with their
 * confirmations per booking, the departure manifest, and supplier recoveries after cancellations.
 * Every change is an append-only amendment with its price effect; the Customer is told; the voucher is re-issued
 * when one exists. Delivery state is its own column, apart from confirmation and payment.
 * Must never: change money without an amendment row, mark a trip completed before it starts, or show supplier
 * records to Customers.
 * Consumers: AftercareController.
 */
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { Booking, QuoteRequest } from '@c369/contracts';
import { audit } from '../common/audit';
import { DatabaseService } from '../db/database.service';
import type { Principal, RequestMeta } from '../identity/identity.service';
import { inScope } from '../identity/policy';
import { NotifyService } from '../notify/notify.service';
import { BookingService } from '../catalog/booking.service';
import { amend, inr } from '../payments/books';
import { DocumentService } from '../payments/document.service';
import { todayIst } from '../payments/money';

type Traveller = { fullName: string; kind: 'adult' | 'child_bed' | 'child_no_bed' | 'infant'; age: number | null; nationality?: string | null; dateOfBirth?: string | null };

@Injectable()
export class AftercareService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(NotifyService) private readonly notify: NotifyService,
    @Inject(DocumentService) private readonly docs: DocumentService,
    @Inject(BookingService) private readonly bookings: BookingService,
  ) {}

  private async scoped(by: Principal, bookingId: string, perm = 'bookings.update') {
    const { rows } = await this.db.pool.query('SELECT id, customer_id::text, status FROM booking WHERE id = $1', [bookingId]);
    if (!rows[0] || !inScope(by.scopes[perm] ?? by.scopes['bookings.read'], by.id, { ownerId: rows[0].customer_id })) throw new NotFoundException('Booking not found.');
    return rows[0];
  }

  private async live(c: PoolClient, bookingId: string) {
    const b = (await c.query(`SELECT b.*, to_char(d.start_date, 'YYYY-MM-DD') AS start_date, to_char(d.end_date, 'YYYY-MM-DD') AS end_date FROM booking b JOIN departure d ON d.id = b.departure_id WHERE b.id = $1 FOR UPDATE OF b`, [bookingId])).rows[0];
    if (!b) throw new NotFoundException('Booking not found.');
    return b;
  }

  /** Re-issues the voucher after a change, when one was issued. */
  private async reissue(c: PoolClient, bookingId: string, by: string): Promise<void> {
    const has = await c.query(`SELECT 1 FROM booking_document WHERE booking_id = $1 AND kind = 'voucher' AND status = 'issued'`, [bookingId]);
    if (has.rowCount) await this.docs.voucher(c, bookingId, by, true);
  }

  /* ---------- Changes ---------- */

  async substitute(by: Principal, bookingId: string, position: number, t: Traveller, reason: string, meta: RequestMeta): Promise<void> {
    await this.scoped(by, bookingId);
    await this.db.tx(async (c) => {
      const b = await this.live(c, bookingId);
      if (!['confirmed', 'pending_confirmation'].includes(b.status)) throw new ConflictException('Only a live booking can change travellers.');
      if (b.start_date <= todayIst()) throw new ConflictException('The trip has started; a substitution is no longer possible here.');
      const old = (await c.query(`SELECT * FROM booking_traveller WHERE booking_id = $1 AND position = $2 FOR UPDATE`, [bookingId, position])).rows[0];
      if (!old || old.status !== 'active') throw new BadRequestException('Choose a traveller who is on the booking.');
      if (old.kind !== t.kind) throw new BadRequestException('A substitute must be the same kind of traveller (adult, child or infant), because the price depends on it.');
      const next = (await c.query('SELECT max(position) + 1 AS n FROM booking_traveller WHERE booking_id = $1', [bookingId])).rows[0].n;
      await c.query(`UPDATE booking_traveller SET status = 'substituted', changed_at = now() WHERE booking_id = $1 AND position = $2`, [bookingId, position]);
      await c.query('INSERT INTO booking_traveller (booking_id, position, full_name, kind, age, nationality, date_of_birth) VALUES ($1, $2, $3, $4, $5, $6, $7)', [bookingId, next, t.fullName, t.kind, t.age, t.nationality || null, t.dateOfBirth || null]);
      await amend(c, bookingId, 'substitution', reason, by.id, { from: old.full_name, to: t.fullName, position, newPosition: next });
      await this.reissue(c, bookingId, by.id);
      await this.notify.enqueue(c, bookingId, 'amended', { key: `sub:${next}`, lines: [`Traveller changed: ${old.full_name} is replaced by ${t.fullName}.`] });
      await audit(c, { actorType: 'user', actorId: by.id, action: 'booking.substitution', entityType: 'booking', entityId: bookingId, requestId: meta.requestId, reason });
    });
  }

  async addon(by: Principal, bookingId: string, code: string, action: 'add' | 'remove', reason: string, meta: RequestMeta): Promise<void> {
    await this.scoped(by, bookingId);
    await this.db.tx(async (c) => {
      const b = await this.live(c, bookingId);
      if (!['confirmed', 'pending_confirmation'].includes(b.status)) throw new ConflictException('Only a live booking can change add-ons.');
      const v = (await c.query('SELECT v.addons, q.request FROM tour_version v JOIN quote q ON q.id = $2 WHERE v.id = $1', [b.version_id, b.quote_id])).rows[0];
      const a = (v.addons as { code: string; name: string; price: number; per: string }[]).find((x) => x.code === code);
      if (!a) throw new BadRequestException(`This tour has no add-on "${code}".`);
      const hist = await c.query(`SELECT kind, details FROM booking_amendment WHERE booking_id = $1 AND kind IN ('addon_added', 'addon_removed') ORDER BY id`, [bookingId]);
      let has = (v.request.addons ?? []).includes(code);
      for (const h of hist.rows) if (h.details.code === code) has = h.kind === 'addon_added';
      if (action === 'add' && has) throw new ConflictException('This add-on is already on the booking.');
      if (action === 'remove' && !has) throw new ConflictException('This add-on is not on the booking.');
      const paying = (await c.query(`SELECT count(*)::int AS n FROM booking_traveller WHERE booking_id = $1 AND status = 'active' AND kind <> 'infant'`, [bookingId])).rows[0].n;
      const qty = a.per === 'person' ? paying : 1;
      const delta = (action === 'add' ? 1 : -1) * qty * a.price;
      await amend(c, bookingId, action === 'add' ? 'addon_added' : 'addon_removed', reason, by.id, { code, name: a.name, quantity: qty, unit: a.price }, delta);
      await this.notify.enqueue(c, bookingId, 'amended', { key: `addon:${code}:${Date.now()}`, lines: [`${action === 'add' ? 'Added' : 'Removed'}: ${a.name} (${inr(Math.abs(delta))}).`, delta > 0 ? 'The new amount is added to your balance.' : 'If you have paid for it, we will refund it on request.'] });
      await audit(c, { actorType: 'user', actorId: by.id, action: `booking.addon_${action}`, entityType: 'booking', entityId: bookingId, requestId: meta.requestId, reason, details: { code, delta } });
    });
  }

  async itinerary(by: Principal, bookingId: string, change: string, priceDelta: number, reason: string, meta: RequestMeta): Promise<void> {
    await this.scoped(by, bookingId);
    await this.db.tx(async (c) => {
      const b = await this.live(c, bookingId);
      if (!['confirmed', 'pending_confirmation'].includes(b.status)) throw new ConflictException('Only a live booking can change its itinerary.');
      await amend(c, bookingId, 'itinerary_change', reason, by.id, { change }, priceDelta);
      await this.reissue(c, bookingId, by.id);
      await this.notify.enqueue(c, bookingId, 'amended', { key: `itin:${Date.now()}`, lines: [`Itinerary change: ${change}`, ...(priceDelta ? [`Price change: ${priceDelta > 0 ? '+' : '−'}${inr(Math.abs(priceDelta))}.`] : [])] });
      await audit(c, { actorType: 'user', actorId: by.id, action: 'booking.itinerary_change', entityType: 'booking', entityId: bookingId, requestId: meta.requestId, reason, details: { priceDelta } });
    });
  }

  /** Completion evidence: completed, partly delivered (with what was missed) or no-show (whole or some travellers). */
  async fulfil(by: Principal, bookingId: string, outcome: 'completed' | 'partially_performed' | 'no_show', evidence: string, noShow: number[], meta: RequestMeta): Promise<void> {
    await this.scoped(by, bookingId);
    await this.db.tx(async (c) => {
      const b = await this.live(c, bookingId);
      if (b.status !== 'confirmed') throw new ConflictException('Only a confirmed booking is delivered.');
      if (b.start_date > todayIst()) throw new ConflictException('The trip has not started yet.');
      if (b.fulfillment !== 'not_started') throw new ConflictException('Delivery is already recorded for this booking.');
      if (noShow.length) await c.query(`UPDATE booking_traveller SET status = 'no_show', changed_at = now() WHERE booking_id = $1 AND position = ANY($2) AND status = 'active'`, [bookingId, noShow]);
      if (outcome === 'no_show') await c.query(`UPDATE booking_traveller SET status = 'no_show', changed_at = now() WHERE booking_id = $1 AND status = 'active'`, [bookingId]);
      await c.query('UPDATE booking SET fulfillment = $2, updated_at = now() WHERE id = $1', [bookingId, outcome]);
      await amend(c, bookingId, outcome, evidence, by.id, { evidence, noShow });
      await audit(c, { actorType: 'user', actorId: by.id, action: `booking.${outcome}`, entityType: 'booking', entityId: bookingId, requestId: meta.requestId, reason: evidence });
    });
  }

  async issueVoucher(by: Principal, bookingId: string, meta: RequestMeta): Promise<string> {
    await this.scoped(by, bookingId);
    return this.db.tx(async (c) => {
      const n = await this.docs.voucher(c, bookingId, by.id, true);
      if (!n) throw new ConflictException('No voucher could be issued.');
      await this.notify.enqueue(c, bookingId, 'voucher_ready', { key: n, lines: [`Voucher: ${n}`] });
      await audit(c, { actorType: 'user', actorId: by.id, action: 'booking.voucher_issued', entityType: 'booking', entityId: bookingId, requestId: meta.requestId, details: { number: n } });
      return n;
    });
  }

  /* ---------- Phone bookings ---------- */

  /** Staff book for a caller: priced and held like the website, then checked out with the caller's details. */
  async phoneBooking(by: Principal, input: { quote: QuoteRequest; checkout: Parameters<BookingService['checkout']>[2]; note: string }, meta: RequestMeta): Promise<Booking> {
    const q = await this.bookings.quote(input.quote, undefined, { staff: true });
    const { booking, guestToken } = await this.bookings.hold(q.id, undefined, undefined, { staff: true });
    try {
      const done = await this.bookings.checkout(booking.reference, { token: guestToken ?? undefined }, input.checkout, { template: 'phone_booking', staffId: by.id, note: input.note });
      await this.db.tx((c) => audit(c, { actorType: 'user', actorId: by.id, action: 'booking.phone_created', entityType: 'booking', entityId: done.id, requestId: meta.requestId, reason: input.note }));
      return this.bookings.load(done.id, true);
    } catch (e) {
      await this.bookings.cancelByCustomer(booking.reference, { token: guestToken ?? undefined }).catch(() => undefined);
      throw e;
    }
  }

  /* ---------- Suppliers ---------- */

  async suppliers() {
    const { rows } = await this.db.pool.query(`SELECT * FROM supplier ORDER BY status, name`);
    return rows.map((s) => ({ id: s.id, name: s.name, kind: s.kind, contactName: s.contact_name, email: s.email, phone: s.phone, gstin: s.gstin, address: s.address, notes: s.notes, status: s.status, updatedAt: s.updated_at.toISOString() }));
  }

  async saveSupplier(by: Principal, id: string | null, s: { name: string; kind: string; contactName: string; email: string; phone: string; gstin: string; address: string; notes: string; status: string }, meta: RequestMeta): Promise<string> {
    return this.db.tx(async (c) => {
      const dupe = await c.query('SELECT id FROM supplier WHERE lower(name) = lower($1) AND ($2::uuid IS NULL OR id <> $2)', [s.name, id]);
      if (dupe.rowCount) throw new ConflictException('A supplier with this name exists.');
      const vals = [s.name, s.kind, s.contactName, s.email, s.phone, s.gstin, s.address, s.notes, s.status];
      const r = id
        ? await c.query(`UPDATE supplier SET name = $2, kind = $3, contact_name = $4, email = $5, phone = $6, gstin = $7, address = $8, notes = $9, status = $10, updated_at = now() WHERE id = $1 RETURNING id`, [id, ...vals])
        : await c.query(`INSERT INTO supplier (name, kind, contact_name, email, phone, gstin, address, notes, status, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`, [...vals, by.id]);
      if (!r.rows[0]) throw new NotFoundException('Supplier not found.');
      await audit(c, { actorType: 'user', actorId: by.id, action: id ? 'supplier.updated' : 'supplier.created', entityType: 'supplier', entityId: r.rows[0].id, requestId: meta.requestId, details: { name: s.name, status: s.status } });
      return r.rows[0].id;
    });
  }

  /** Adds or updates one supplier service on a booking (requested → confirmed / declined / cancelled). */
  async bookingSupplier(by: Principal, bookingId: string, s: { supplierId: string; service: string; status: string; confirmationRef: string; note: string }, meta: RequestMeta): Promise<void> {
    await this.scoped(by, bookingId);
    await this.db.tx(async (c) => {
      const sup = await c.query(`SELECT status FROM supplier WHERE id = $1`, [s.supplierId]);
      if (!sup.rows[0]) throw new NotFoundException('Supplier not found.');
      if (s.status === 'confirmed' && !s.confirmationRef) throw new BadRequestException('Give the supplier\'s confirmation number.');
      await c.query(
        `INSERT INTO booking_supplier (booking_id, supplier_id, service, status, confirmation_ref, note, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (booking_id, supplier_id, service) DO UPDATE SET status = EXCLUDED.status, confirmation_ref = EXCLUDED.confirmation_ref, note = EXCLUDED.note, updated_by = EXCLUDED.updated_by, updated_at = now()`,
        [bookingId, s.supplierId, s.service, s.status, s.confirmationRef, s.note, by.id],
      );
      await amend(c, bookingId, 'supplier_update', s.note || `${s.service}: ${s.status}`, by.id, { supplierId: s.supplierId, service: s.service, status: s.status, confirmationRef: s.confirmationRef });
      await audit(c, { actorType: 'user', actorId: by.id, action: 'booking.supplier', entityType: 'booking', entityId: bookingId, requestId: meta.requestId, details: { supplierId: s.supplierId, service: s.service, status: s.status } });
    });
  }

  /** Who travels on a departure: live bookings, active travellers, rooms, contacts and supplier confirmations. */
  async manifest(by: Principal, departureId: string) {
    const d = (await this.db.pool.query(`SELECT d.*, to_char(d.start_date, 'YYYY-MM-DD') AS s, to_char(d.end_date, 'YYYY-MM-DD') AS e, v.title, p.code FROM departure d JOIN tour_package p ON p.id = d.package_id LEFT JOIN tour_version v ON v.package_id = p.id AND v.status = 'published' WHERE d.id = $1`, [departureId])).rows[0];
    if (!d) throw new NotFoundException('Departure not found.');
    const all = (by.scopes['bookings.read'] ?? by.scopes['suppliers.read'] ?? []).includes('all');
    const { rows } = await this.db.pool.query(
      `SELECT b.id, b.reference, b.status, b.rooms, b.contact_name, b.contact_mobile, b.customer_id::text, b.fulfillment,
              coalesce((SELECT json_agg(json_build_object('name', t.full_name, 'kind', t.kind, 'age', t.age, 'status', t.status) ORDER BY t.position) FROM booking_traveller t WHERE t.booking_id = b.id AND t.status IN ('active', 'no_show')), '[]') AS travellers,
              coalesce((SELECT json_agg(json_build_object('supplier', s.name, 'service', bs.service, 'status', bs.status, 'ref', bs.confirmation_ref)) FROM booking_supplier bs JOIN supplier s ON s.id = bs.supplier_id WHERE bs.booking_id = b.id), '[]') AS services
         FROM booking b WHERE b.departure_id = $1 AND b.status IN ('confirmed', 'pending_confirmation') ORDER BY b.created_at`,
      [departureId],
    );
    const list = rows.filter((r) => all || r.customer_id === by.id);
    return {
      departure: { id: d.id, tourTitle: d.title, tourCode: d.code, startDate: d.s, endDate: d.e, seatsTotal: d.seats_total, seatsBooked: d.seats_booked, roomsBooked: d.rooms_booked },
      bookings: list.map((r) => ({ id: r.id, reference: r.reference, status: r.status, rooms: r.rooms, contactName: r.contact_name, contactMobile: r.contact_mobile, fulfillment: r.fulfillment, travellers: r.travellers, services: r.services })),
      travellerCount: list.reduce((n, r) => n + r.travellers.filter((t: { status: string }) => t.status === 'active').length, 0),
    };
  }

  /** Departures with live bookings, for the manifest picker. */
  async departures() {
    const { rows } = await this.db.pool.query(
      `SELECT d.id, to_char(d.start_date, 'YYYY-MM-DD') AS s, v.title, count(b.id)::int AS n FROM departure d JOIN tour_package p ON p.id = d.package_id
         LEFT JOIN tour_version v ON v.package_id = p.id AND v.status = 'published' JOIN booking b ON b.departure_id = d.id AND b.status IN ('confirmed', 'pending_confirmation')
        WHERE d.end_date >= (now() AT TIME ZONE 'Asia/Kolkata')::date - 30 GROUP BY d.id, v.title ORDER BY d.start_date LIMIT 200`,
    );
    return rows.map((r) => ({ id: r.id, startDate: r.s, tourTitle: r.title ?? '', bookings: r.n }));
  }

  async recoveries() {
    const { rows } = await this.db.pool.query(`SELECT r.*, s.name, b.reference FROM supplier_recovery r JOIN supplier s ON s.id = r.supplier_id JOIN booking b ON b.id = r.booking_id ORDER BY r.status, r.created_at DESC LIMIT 300`);
    return rows.map((r) => ({ id: r.id, bookingId: r.booking_id, reference: r.reference, supplierId: r.supplier_id, supplierName: r.name, cancellationId: r.cancellation_id, expected: Number(r.expected), recovered: Number(r.recovered), status: r.status, note: r.note, updatedAt: r.updated_at.toISOString() }));
  }

  async saveRecovery(by: Principal, bookingId: string, id: string | null, r: { supplierId: string; cancellationId?: string; expected: number; recovered: number; status: string; note: string }, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      if (r.recovered > r.expected && r.status !== 'written_off') throw new BadRequestException('Recovered cannot be more than expected.');
      const res = id
        ? await c.query(`UPDATE supplier_recovery SET expected = $3, recovered = $4, status = $5, note = $6, updated_by = $7, updated_at = now() WHERE id = $1 AND booking_id = $2 RETURNING id`, [id, bookingId, r.expected, r.recovered, r.status, r.note, by.id])
        : await c.query(`INSERT INTO supplier_recovery (booking_id, supplier_id, cancellation_id, expected, recovered, status, note, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8) RETURNING id`, [bookingId, r.supplierId, r.cancellationId ?? null, r.expected, r.recovered, r.status, r.note, by.id]);
      if (!res.rows[0]) throw new NotFoundException('Recovery not found.');
      await audit(c, { actorType: 'user', actorId: by.id, action: 'supplier.recovery', entityType: 'supplier_recovery', entityId: res.rows[0].id, requestId: meta.requestId, details: { bookingId, expected: r.expected, recovered: r.recovered, status: r.status } });
    });
  }
}
