/**
 * Tour catalogue (Phase 2, DEC-17): packages with versioned content, price and cancellation policy; departures with
 * seat and room capacity; booking settings.
 * - A version is drafted, submitted, and published by someone other than its submitter (catalog.publish). Publishing
 *   supersedes the previous version for new quotes; quotes and bookings keep pointing at the version they used.
 * - Departures can be added before the first publication; the public sees only published tours and open departures
 *   on or after today plus the booking cut-off.
 * Must never: change a published or superseded version in place, or let capacity drop below what is held or booked.
 * Consumers: CatalogController, BookingService.
 */
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import {
  BOOKING_SETTING_KEYS, BOOKING_SETTING_SCHEMAS, type BookingSettingKey, type BookingSettings, type Departure, type TourAdmin, type TourDraft, type TourPublic, type TourVersion,
  EMPTY_TOUR_DETAILS,
  TourDetailsSchema,
} from '@c369/contracts';
import { audit } from '../common/audit';
import { loadSiteSettings } from '../site/site.service';
import { DatabaseService } from '../db/database.service';
import { checkTourImages } from '../media/media.service';
import type { Principal, RequestMeta } from '../identity/identity.service';

export const DEFAULT_BOOKING_SETTINGS: BookingSettings = {
  quote_minutes: 30, hold_minutes: 30, booking_cutoff_days: 2, max_travellers: 20, guest_checkout: true, waitlist_enabled: true, infant_takes_seat: false, customer_emails: true,
  online_payments: true, pay_before_confirmation: false, deposit_percent: 25, balance_due_days: 30, payment_minutes: 30, voucher_needs_full_payment: true,
  cancellation_charge_capped: true, waitlist_auto_offer: true, waitlist_offer_hours: 24, customer_sms: true, stale_confirmation_hours: 48, balance_reminder_days: 7,
};

export async function loadBookingSettings(q: Pool | PoolClient): Promise<BookingSettings> {
  const { rows } = await q.query('SELECT key, value FROM booking_setting');
  const out: Record<string, unknown> = { ...DEFAULT_BOOKING_SETTINGS };
  for (const r of rows) {
    if (!(BOOKING_SETTING_KEYS as string[]).includes(r.key)) continue;
    const parsed = BOOKING_SETTING_SCHEMAS[r.key as BookingSettingKey].safeParse(r.value);
    if (parsed.success) out[r.key] = parsed.data;
  }
  return out as unknown as BookingSettings;
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
export const VERSION_COLUMNS = `v.id, v.version_no, v.status, v.title, v.summary, v.category, v.destination, v.nights, v.itinerary, v.inclusions, v.exclusions,
  v.supplier_name, v.contracting_model, v.price_single, v.price_double, v.price_triple, v.price_child_bed, v.price_child_no_bed, v.price_infant,
  v.child_max_age, v.infant_max_age, v.addons, v.cancellation, v.policy_text, v.note, v.submitted_by::text, v.decided_by::text, v.decision_note, v.images, v.styles, v.details`;

export function toVersion(r: Record<string, any>): TourVersion {
  return {
    id: r.id, versionNo: r.version_no, status: r.status, title: r.title, summary: r.summary, category: r.category, destination: r.destination,
    nights: r.nights, itinerary: r.itinerary, inclusions: r.inclusions, exclusions: r.exclusions, supplierName: r.supplier_name,
    contractingModel: r.contracting_model, priceSingle: num(r.price_single), priceDouble: num(r.price_double), priceTriple: num(r.price_triple),
    priceChildBed: num(r.price_child_bed), priceChildNoBed: num(r.price_child_no_bed), priceInfant: num(r.price_infant),
    childMaxAge: r.child_max_age, infantMaxAge: r.infant_max_age, addons: r.addons.map((a: any) => ({ ...a, price: Number(a.price) })),
    cancellation: r.cancellation, policyText: r.policy_text, note: r.note, submittedBy: r.submitted_by, decidedBy: r.decided_by,
    decisionNote: r.decision_note ?? null, images: r.images ?? [], styles: r.styles ?? [],
    details: TourDetailsSchema.parse(r.details ?? {}),
  };
}

/** Departure columns plus "availability" under the booking cut-off (today in India + cut-off days). */
export const DEPARTURE_SQL = `
  SELECT d.*, CASE
           WHEN d.status <> 'open' OR d.start_date < (now() AT TIME ZONE 'Asia/Kolkata')::date + $CUTOFF::int THEN 'closed'
           WHEN d.seats_total - d.seats_held - d.seats_booked <= 0 THEN 'sold_out'
           ELSE 'available' END AS availability
    FROM departure d`;

export function toDeparture(r: Record<string, any>): Departure {
  const iso = (d: Date | string) => (typeof d === 'string' ? d : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  return {
    id: r.id, packageId: r.package_id, startDate: iso(r.start_date), endDate: iso(r.end_date), seatsTotal: r.seats_total, roomsTotal: r.rooms_total,
    seatsLeft: r.seats_total - r.seats_held - r.seats_booked, roomsLeft: r.rooms_total - r.rooms_held - r.rooms_booked,
    seatsHeld: r.seats_held, seatsBooked: r.seats_booked, supplement: Number(r.supplement), allotment: r.allotment, status: r.status, availability: r.availability,
  };
}

const draftParams = (d: TourDraft) => [
  d.title, d.summary, d.category, d.destination, d.nights, JSON.stringify(d.itinerary), d.inclusions, d.exclusions, d.supplierName, d.contractingModel,
  d.priceSingle, d.priceDouble, d.priceTriple, d.priceChildBed, d.priceChildNoBed, d.priceInfant, d.childMaxAge, d.infantMaxAge,
  JSON.stringify(d.addons), JSON.stringify([...d.cancellation].sort((a, b) => b.daysBefore - a.daysBefore)), d.policyText, JSON.stringify(d.images ?? []),
  [...new Set(d.styles ?? [])],
  JSON.stringify(d.details ?? EMPTY_TOUR_DETAILS),
];
const DRAFT_COLS = `title, summary, category, destination, nights, itinerary, inclusions, exclusions, supplier_name, contracting_model,
  price_single, price_double, price_triple, price_child_bed, price_child_no_bed, price_infant, child_max_age, infant_max_age, addons, cancellation, policy_text, images, styles, details`;
const DRAFT_VALS = Array.from({ length: 24 }, (_, i) => `$${i + 3}`).join(', ');

@Injectable()
export class CatalogService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  settings(): Promise<BookingSettings> {
    return loadBookingSettings(this.db.pool);
  }

  async updateSetting(by: Principal, key: BookingSettingKey, value: unknown, reason: string, meta: RequestMeta): Promise<BookingSettings> {
    const parsed = BOOKING_SETTING_SCHEMAS[key].safeParse(value);
    if (!parsed.success) throw new BadRequestException(`Not a valid value for ${key}.`);
    await this.db.tx(async (c) => {
      const before = await c.query('SELECT value FROM booking_setting WHERE key = $1 FOR UPDATE', [key]);
      await c.query(
        `INSERT INTO booking_setting (key, value, updated_by, updated_at) VALUES ($1, $2, $3, now())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
        [key, JSON.stringify(parsed.data), by.id],
      );
      await audit(c, { actorType: 'user', actorId: by.id, action: 'booking.setting_changed', entityType: 'booking_setting', requestId: meta.requestId, reason, details: { key, before: before.rows[0]?.value ?? null, after: parsed.data } });
    });
    return this.settings();
  }

  /* ---------- Staff ---------- */

  async adminList(): Promise<TourAdmin[]> {
    const s = await this.settings();
    const pk = await this.db.pool.query('SELECT id, code FROM tour_package WHERE status = $1 ORDER BY created_at DESC', ['active']);
    const vs = await this.db.pool.query(`SELECT v.package_id, ${VERSION_COLUMNS} FROM tour_version v WHERE v.status IN ('published', 'draft', 'submitted', 'rejected') ORDER BY v.version_no DESC`);
    const ds = await this.db.pool.query(`${DEPARTURE_SQL.replace('$CUTOFF', '$1')} ORDER BY d.start_date`, [s.booking_cutoff_days]);
    return pk.rows.map((p) => ({
      id: p.id, code: p.code,
      published: (() => { const r = vs.rows.find((v) => v.package_id === p.id && v.status === 'published'); return r ? toVersion(r) : null; })(),
      open: (() => { const r = vs.rows.find((v) => v.package_id === p.id && (v.status === 'draft' || v.status === 'submitted')); return r ? toVersion(r) : null; })(),
      // The newest version sent back, while nothing newer is open or on sale: the editor starts from it and shows the note.
      returned: (() => { const r = vs.rows.find((v) => v.package_id === p.id && v.status !== 'superseded'); return r?.status === 'rejected' ? toVersion(r) : null; })(),
      departures: ds.rows.filter((d) => d.package_id === p.id).map(toDeparture),
    }));
  }

  async adminOne(id: string): Promise<TourAdmin> {
    const t = (await this.adminList()).find((x) => x.id === id);
    if (!t) throw new NotFoundException('Tour not found.');
    return t;
  }

  async create(by: Principal, code: string, draft: TourDraft, meta: RequestMeta): Promise<TourAdmin> {
    const id = await this.db.tx(async (c) => {
      const taken = await c.query('SELECT 1 FROM tour_package WHERE code = $1', [code]);
      if (taken.rowCount) throw new ConflictException('A tour with this web address already exists.');
      const { rows } = await c.query('INSERT INTO tour_package (code, created_by) VALUES ($1, $2) RETURNING id', [code, by.id]);
      await checkTourImages(c, rows[0].id, draft.images ?? []); // a new tour has no photos yet: add them after creating it
      await c.query(`INSERT INTO tour_version (package_id, version_no, status, created_by, ${DRAFT_COLS}) VALUES ($1, 1, 'draft', $2, ${DRAFT_VALS})`, [rows[0].id, by.id, ...draftParams(draft)]);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'tour.created', entityType: 'tour_package', entityId: rows[0].id, requestId: meta.requestId, details: { code } });
      return rows[0].id as string;
    });
    return this.adminOne(id);
  }

  /** Saves the open draft; with none open (only published), starts the next version as a draft. */
  async saveDraft(by: Principal, id: string, draft: TourDraft, meta: RequestMeta): Promise<TourAdmin> {
    await this.db.tx(async (c) => {
      const pk = await c.query('SELECT 1 FROM tour_package WHERE id = $1 AND status = $2 FOR UPDATE', [id, 'active']);
      if (!pk.rowCount) throw new NotFoundException('Tour not found.');
      const open = await c.query(`SELECT id, status FROM tour_version WHERE package_id = $1 AND status IN ('draft', 'submitted')`, [id]);
      if (open.rows[0]?.status === 'submitted') throw new ConflictException('A version is waiting for review. Ask the reviewer to publish or reject it first.');
      await checkTourImages(c, id, draft.images ?? []);
      if (open.rows[0]) {
        const sets = DRAFT_COLS.split(',').map((col, i) => `${col.trim()} = $${i + 3}`).join(', ');
        await c.query(`UPDATE tour_version SET ${sets} WHERE id = $1 AND $2::uuid IS NOT NULL`, [open.rows[0].id, by.id, ...draftParams(draft)]);
      } else {
        const next = await c.query('SELECT coalesce(max(version_no), 0) + 1 AS n FROM tour_version WHERE package_id = $1', [id]);
        await c.query(`INSERT INTO tour_version (package_id, version_no, status, created_by, ${DRAFT_COLS}) VALUES ($1, ${Number(next.rows[0].n)}, 'draft', $2, ${DRAFT_VALS})`, [id, by.id, ...draftParams(draft)]);
      }
      await audit(c, { actorType: 'user', actorId: by.id, action: 'tour.draft_saved', entityType: 'tour_package', entityId: id, requestId: meta.requestId });
    });
    return this.adminOne(id);
  }

  async submit(by: Principal, id: string, note: string, meta: RequestMeta): Promise<TourAdmin> {
    await this.db.tx(async (c) => {
      const r = await c.query(`UPDATE tour_version SET status = 'submitted', submitted_by = $2, submitted_at = now(), note = $3 WHERE package_id = $1 AND status = 'draft' RETURNING version_no`, [id, by.id, note]);
      if (!r.rowCount) throw new NotFoundException('No draft to submit.');
      await audit(c, { actorType: 'user', actorId: by.id, action: 'tour.version_submitted', entityType: 'tour_package', entityId: id, requestId: meta.requestId, reason: note, details: { version: r.rows[0].version_no } });
    });
    return this.adminOne(id);
  }

  /** Publish or reject a submitted version: never by its submitter. Publishing supersedes the previous version. */
  async decide(by: Principal, id: string, versionId: string, approve: boolean, note: string, meta: RequestMeta): Promise<TourAdmin> {
    await this.db.tx(async (c) => {
      await c.query('SELECT 1 FROM tour_package WHERE id = $1 FOR UPDATE', [id]);
      const { rows } = await c.query('SELECT submitted_by::text, status, version_no FROM tour_version WHERE id = $1 AND package_id = $2 FOR UPDATE', [versionId, id]);
      if (!rows[0] || rows[0].status !== 'submitted') throw new NotFoundException('No version waiting for review.');
      if (rows[0].submitted_by === by.id) throw new ForbiddenException('Someone else must review and publish a version you submitted.');
      if (approve) await c.query(`UPDATE tour_version SET status = 'superseded' WHERE package_id = $1 AND status = 'published'`, [id]);
      await c.query('UPDATE tour_version SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4 WHERE id = $1', [versionId, approve ? 'published' : 'rejected', by.id, note]);
      await audit(c, { actorType: 'user', actorId: by.id, action: approve ? 'tour.version_published' : 'tour.version_rejected', entityType: 'tour_package', entityId: id, requestId: meta.requestId, reason: note, details: { version: rows[0].version_no } });
    });
    return this.adminOne(id);
  }

  async addDeparture(by: Principal, id: string, d: { startDate: string; endDate: string; seatsTotal: number; roomsTotal: number; supplement: number; allotment: string; allowDuplicate?: boolean }, meta: RequestMeta): Promise<TourAdmin> {
    await this.db.tx(async (c) => {
      const pk = await c.query('SELECT 1 FROM tour_package WHERE id = $1 AND status = $2', [id, 'active']);
      if (!pk.rowCount) throw new NotFoundException('Tour not found.');
      if (!d.allowDuplicate) {
        const same = await c.query(`SELECT 1 FROM departure WHERE package_id = $1 AND start_date = $2 AND end_date = $3 AND status <> 'cancelled'`, [id, d.startDate, d.endDate]);
        if (same.rowCount) throw new ConflictException('A departure with these dates already exists. Tick "Add even if these dates exist" to add a second one (for example a separate allotment).');
      }
      const { rows } = await c.query(
        `INSERT INTO departure (package_id, start_date, end_date, seats_total, rooms_total, supplement, allotment, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [id, d.startDate, d.endDate, d.seatsTotal, d.roomsTotal, d.supplement, d.allotment, by.id],
      );
      await audit(c, { actorType: 'user', actorId: by.id, action: 'departure.created', entityType: 'departure', entityId: rows[0].id, requestId: meta.requestId, details: d });
    });
    return this.adminOne(id);
  }

  async updateDeparture(by: Principal, departureId: string, u: { seatsTotal?: number; roomsTotal?: number; status?: string; reason: string }, meta: RequestMeta): Promise<TourAdmin> {
    const pkg = await this.db.tx(async (c) => {
      const { rows } = await c.query('SELECT * FROM departure WHERE id = $1 FOR UPDATE', [departureId]);
      const d = rows[0];
      if (!d) throw new NotFoundException('Departure not found.');
      const seats = u.seatsTotal ?? d.seats_total;
      const rooms = u.roomsTotal ?? d.rooms_total;
      if (seats < d.seats_held + d.seats_booked || rooms < d.rooms_held + d.rooms_booked) {
        throw new ConflictException(`Capacity cannot go below what is already held or booked (${d.seats_held + d.seats_booked} seats, ${d.rooms_held + d.rooms_booked} rooms).`);
      }
      await c.query('UPDATE departure SET seats_total = $2, rooms_total = $3, status = $4 WHERE id = $1', [departureId, seats, rooms, u.status ?? d.status]);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'departure.updated', entityType: 'departure', entityId: departureId, requestId: meta.requestId, reason: u.reason, details: { seatsTotal: seats, roomsTotal: rooms, status: u.status ?? d.status } });
      return d.package_id as string;
    });
    return this.adminOne(pkg);
  }

  /* ---------- Public ---------- */

  /** Tours on sale; tours in the website setting hidden_tours (for example test tours) are left out (0.10.0). */
  async publicList(category?: string): Promise<TourPublic[]> {
    const s = await this.settings();
    const site = await loadSiteSettings(this.db.pool);
    const hidden = site.hidden_tours;
    const { rows } = await this.db.pool.query(
      `SELECT p.code, p.id AS pkg_id, ${VERSION_COLUMNS} FROM tour_package p JOIN tour_version v ON v.package_id = p.id AND v.status = 'published'
        WHERE p.status = 'active' AND ($1::text IS NULL OR v.category = $1) AND NOT (p.code = ANY($2::text[])) ORDER BY v.title`,
      [category ?? null, hidden],
    );
    const ds = await this.db.pool.query(
      `${DEPARTURE_SQL.replace('$CUTOFF', '$1')}
        WHERE d.status = 'open' AND d.start_date >= (now() AT TIME ZONE 'Asia/Kolkata')::date ORDER BY d.start_date`,
      [s.booking_cutoff_days],
    );
    return rows.map((r) => {
      const { note, submittedBy, decidedBy, decisionNote, supplierName, contractingModel, ...version } = toVersion(r);
      void note; void submittedBy; void decidedBy; void decisionNote;
      const operator = site.show_operator && supplierName.trim() ? supplierName.trim() : null;
      const prices = [version.priceTriple, version.priceDouble, version.priceSingle].filter((p): p is number => p !== null);
      const deps = ds.rows.filter((d) => d.package_id === r.pkg_id).map(toDeparture);
      return { code: r.code, version, operator, sellingModel: contractingModel, fromPrice: Math.min(...prices), departures: deps };
    });
  }

  async publicOne(code: string): Promise<TourPublic> {
    const t = (await this.publicList()).find((x) => x.code === code);
    if (!t) throw new NotFoundException('Tour not found.');
    return t;
  }
}
