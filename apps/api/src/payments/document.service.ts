/**
 * Booking documents with frozen content (0.23.0, DEC-33): payment receipts, the invoice (issued at confirmation),
 * the travel voucher with the day-by-day plan (once confirmed and, by default, fully paid) and credit notes (when a
 * cancellation lowers the booking's value). Numbers run per series and Indian financial year, e.g. RCT/2026-27/000001.
 * A document's content never changes; a changed voucher supersedes the old one and gets a new number.
 * Tax: documents show prices as agreed, "inclusive of applicable taxes"; the GST breakdown per selling model waits
 * for the CA (DEC-21 proposal). Sandbox payments make every document say TEST, not valid.
 * Must never: show a supplier cost, an internal note, a passport number or a guest token.
 * Consumers: PaymentService, RefundService, AftercareService, PaymentController, BookingService (confirm).
 */
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { BookingDocument, DocumentSummary } from '@c369/contracts';
import { CONFIG, type Config } from '../config';
import { DatabaseService } from '../db/database.service';
import { loadBookingSettings } from '../catalog/catalog.service';
import { loadSiteSettings } from '../site/site.service';
import { totalsOf } from './books';
import { dueOf } from './money';

const SERIES = { receipt: ['RCT', 'doc_receipt_seq'], invoice: ['INV', 'doc_invoice_seq'], voucher: ['VCH', 'doc_voucher_seq'], credit_note: ['CRN', 'doc_credit_seq'] } as const;
type Kind = keyof typeof SERIES;

/** Indian financial year of a moment, e.g. 2026-27. */
export function financialYear(now = new Date()): string {
  const ist = new Date(now.getTime() + 5.5 * 3_600_000);
  const y = ist.getUTCFullYear();
  const start = ist.getUTCMonth() >= 3 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

const toSummary = (r: Record<string, any>): DocumentSummary => ({ id: r.id, kind: r.kind, number: r.number, amount: Number(r.amount), status: r.status, issuedAt: r.issued_at.toISOString() });

@Injectable()
export class DocumentService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(CONFIG) private readonly cfg: Config,
  ) {}

  private async next(c: PoolClient, kind: Kind): Promise<string> {
    const [prefix, seq] = SERIES[kind];
    const { rows } = await c.query(`SELECT nextval('${seq}') AS n`);
    return `${prefix}/${financialYear()}/${String(rows[0].n).padStart(6, '0')}`;
  }

  /** What every document shows about the seller and the booking. */
  private async base(c: PoolClient, bookingId: string) {
    const site = await loadSiteSettings(c);
    const { rows } = await c.query(
      `SELECT b.reference, b.contact_name, b.contact_email, b.contact_mobile, b.gstin, b.lines, b.total, b.policy, b.seats, b.rooms, v.title, v.destination, v.nights,
              v.itinerary, v.inclusions, v.exclusions, v.details, p.code, to_char(d.start_date, 'YYYY-MM-DD') AS start_date, to_char(d.end_date, 'YYYY-MM-DD') AS end_date,
              EXISTS (SELECT 1 FROM payment x WHERE x.booking_id = b.id AND x.provider = 'sandbox') AS sandbox
         FROM booking b JOIN departure d ON d.id = b.departure_id JOIN tour_version v ON v.id = b.version_id JOIN tour_package p ON p.id = v.package_id WHERE b.id = $1`,
      [bookingId],
    );
    const b = rows[0];
    if (!b) throw new NotFoundException('Booking not found.');
    return {
      b,
      head: {
        seller: { name: site.legal_name, brand: site.brand_name, office: site.registered_office, registration: site.registration_numbers, email: site.contact_email, phone: site.contact_phone },
        customer: { name: b.contact_name, email: b.contact_email, mobile: b.contact_mobile, gstin: b.gstin ?? '' },
        booking: { reference: b.reference, tour: b.title, tourCode: b.code, destination: b.destination, startDate: b.start_date, endDate: b.end_date, nights: b.nights },
        test: Boolean(b.sandbox) || this.cfg.payments.provider === 'sandbox',
      },
    };
  }

  private async insert(c: PoolClient, bookingId: string, kind: Kind, amount: number, content: Record<string, unknown>, by: string | null, extra: { paymentId?: string; cancellationId?: string } = {}): Promise<string> {
    const number = await this.next(c, kind);
    await c.query(
      `INSERT INTO booking_document (booking_id, kind, number, payment_id, cancellation_id, amount, content, issued_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [bookingId, kind, number, extra.paymentId ?? null, extra.cancellationId ?? null, amount, JSON.stringify({ ...content, number, kind }), by],
    );
    return number;
  }

  /** One receipt per captured payment (a repeat is a no-op). */
  async receipt(c: PoolClient, paymentId: string, by: string | null): Promise<string | null> {
    const has = await c.query(`SELECT number FROM booking_document WHERE payment_id = $1 AND kind = 'receipt'`, [paymentId]);
    if (has.rows[0]) return has.rows[0].number;
    const { rows } = await c.query(`SELECT booking_id, captured_amount, method, provider, provider_payment_id, evidence_ref, purpose, captured_at FROM payment WHERE id = $1 AND status = 'captured'`, [paymentId]);
    const p = rows[0];
    if (!p) return null;
    const { head } = await this.base(c, p.booking_id);
    const t = await totalsOf(c, p.booking_id);
    return this.insert(c, p.booking_id, 'receipt', Number(p.captured_amount), {
      ...head, title: 'Payment receipt',
      payment: { amount: Number(p.captured_amount), purpose: p.purpose, method: p.method, reference: p.provider_payment_id ?? p.evidence_ref, receivedAt: p.captured_at?.toISOString() ?? null },
      after: { value: t.value, netPaid: t.paid - t.refunded - t.disputed, due: dueOf(t) },
    }, by, { paymentId });
  }

  /** The invoice, issued once when the booking is confirmed. */
  async invoice(c: PoolClient, bookingId: string, by: string | null): Promise<string | null> {
    const has = await c.query(`SELECT number FROM booking_document WHERE booking_id = $1 AND kind = 'invoice' AND status = 'issued'`, [bookingId]);
    if (has.rows[0]) return has.rows[0].number;
    const { b, head } = await this.base(c, bookingId);
    const t = await totalsOf(c, bookingId);
    return this.insert(c, bookingId, 'invoice', t.value, {
      ...head, title: 'Invoice', lines: b.lines, total: t.value, taxNote: 'Prices are inclusive of applicable taxes. The tax breakdown follows the rules confirmed by our chartered accountant.',
    }, by);
  }

  /** The travel voucher and itinerary. Supersedes an earlier voucher. Refused while it is not due (unless forced by staff). */
  async voucher(c: PoolClient, bookingId: string, by: string | null, force = false): Promise<string | null> {
    const st = await c.query('SELECT status FROM booking WHERE id = $1', [bookingId]);
    if (st.rows[0]?.status !== 'confirmed') {
      if (force) throw new ConflictException('A voucher is issued only for a confirmed booking.');
      return null;
    }
    const settings = await loadBookingSettings(c);
    const t = await totalsOf(c, bookingId);
    if (settings.voucher_needs_full_payment && dueOf(t) > 0 && !force) return null;
    const { b, head } = await this.base(c, bookingId);
    const travellers = await c.query(`SELECT position, full_name, kind, age, status FROM booking_traveller WHERE booking_id = $1 AND status = 'active' ORDER BY position`, [bookingId]);
    const sup = await c.query(`SELECT s.name, s.phone, bs.service, bs.confirmation_ref FROM booking_supplier bs JOIN supplier s ON s.id = bs.supplier_id WHERE bs.booking_id = $1 AND bs.status = 'confirmed' ORDER BY bs.created_at`, [bookingId]);
    const changes = await c.query(`SELECT details, at FROM booking_amendment WHERE booking_id = $1 AND kind = 'itinerary_change' ORDER BY id`, [bookingId]);
    const site = await loadSiteSettings(c);
    await c.query(`UPDATE booking_document SET status = 'superseded', superseded_at = now() WHERE booking_id = $1 AND kind = 'voucher' AND status = 'issued'`, [bookingId]);
    return this.insert(c, bookingId, 'voucher', 0, {
      ...head, title: 'Travel voucher',
      travellers: travellers.rows.map((r) => ({ name: r.full_name, kind: r.kind, age: r.age })),
      itinerary: b.itinerary, inclusions: b.inclusions, exclusions: b.exclusions, stays: b.details?.stays ?? [],
      services: sup.rows.map((r) => ({ provider: r.name, service: r.service, confirmation: r.confirmation_ref, phone: r.phone })),
      changes: changes.rows.map((r) => ({ change: r.details.change, at: r.at.toISOString() })),
      emergency: { phone: site.contact_phone, whatsapp: site.contact_whatsapp, email: site.contact_email },
      fullyPaid: dueOf(t) === 0, policy: b.policy,
    }, by);
  }

  /** A credit note for the value a cancellation removed, when an invoice was issued. */
  async creditNote(c: PoolClient, bookingId: string, cancellationId: string, amount: number, calc: Record<string, unknown>, by: string | null): Promise<string | null> {
    if (amount <= 0) return null;
    const inv = await c.query(`SELECT number FROM booking_document WHERE booking_id = $1 AND kind = 'invoice' ORDER BY issued_at LIMIT 1`, [bookingId]);
    if (!inv.rows[0]) return null;
    const { head } = await this.base(c, bookingId);
    return this.insert(c, bookingId, 'credit_note', amount, { ...head, title: 'Credit note', against: inv.rows[0].number, amount, calc }, by, { cancellationId });
  }

  async list(bookingId: string, staff: boolean): Promise<DocumentSummary[]> {
    const { rows } = await this.db.pool.query(`SELECT * FROM booking_document WHERE booking_id = $1 ${staff ? '' : `AND status = 'issued'`} ORDER BY issued_at, number`, [bookingId]);
    return rows.map(toSummary);
  }

  async one(bookingId: string, number: string): Promise<BookingDocument> {
    const { rows } = await this.db.pool.query(`SELECT d.*, b.reference FROM booking_document d JOIN booking b ON b.id = d.booking_id WHERE d.booking_id = $1 AND d.number = $2`, [bookingId, number]);
    if (!rows[0]) throw new NotFoundException('Document not found.');
    return { ...toSummary(rows[0]), reference: rows[0].reference, content: rows[0].content };
  }
}
