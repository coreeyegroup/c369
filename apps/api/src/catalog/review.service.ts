/**
 * Traveller reviews (0.17.0, DEC-27). Only a booking that was confirmed and whose journey has ended can leave one
 * review; the traveller proves the booking with its link (token), their account, or the reference and checkout email.
 * A review waits until a person with catalog.publish publishes or hides it, with a note; every decision is an event
 * and an audit entry. The public sees published reviews only, and only while the Website setting reviews_enabled is on.
 * Must never: publish a review automatically, accept a review for a journey not yet travelled, let anyone edit a
 * traveller's words, show the traveller's email or full booking, or create money, points or any financial event.
 * Consumers: ReviewController (booking page, tour page, staff review desk).
 */
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { ReviewCreate, ReviewPublic, ReviewStaff, ReviewState, ReviewStatus, ReviewSummary } from '@c369/contracts';
import { audit } from '../common/audit';
import { DatabaseService } from '../db/database.service';
import type { Principal, RequestMeta } from '../identity/identity.service';
import { inScope } from '../identity/policy';
import { loadSiteSettings } from '../site/site.service';
import { BookingService } from './booking.service';

const sha = (s: string) => createHash('sha256').update(s).digest();
const todayIst = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

const PUBLIC_COLS = `r.id, r.rating, r.title, r.body, r.display_name, r.status, r.created_at, r.decided_by::text, r.decision_note, b.reference,
  to_char(d.start_date, 'YYYY-MM-DD') AS start_date, to_char(d.end_date, 'YYYY-MM-DD') AS end_date, p.code, v.title AS tour_title`;
const FROM = `FROM tour_review r JOIN booking b ON b.id = r.booking_id JOIN departure d ON d.id = b.departure_id
  JOIN tour_package p ON p.id = r.package_id JOIN tour_version v ON v.id = b.version_id`;

const toPublic = (r: Record<string, any>): ReviewPublic => ({
  rating: r.rating, title: r.title, body: r.body, displayName: r.display_name, travelledOn: r.start_date, tourTitle: r.tour_title, tourCode: r.code,
});

@Injectable()
export class ReviewService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(BookingService) private readonly bookings: BookingService,
  ) {}

  /** The booking behind a review request: by account or link (token), or by reference and checkout email. */
  private async booking(ref: string, access: { user?: Principal; token?: string; email?: string }) {
    let id: string;
    if (access.email && !access.token && !access.user) {
      const { rows } = await this.db.pool.query('SELECT id, lookup_hash FROM booking WHERE reference = $1', [ref]);
      const h = sha(access.email.trim().toLowerCase());
      if (!rows[0]?.lookup_hash || !timingSafeEqual(rows[0].lookup_hash, h)) throw new NotFoundException('Booking not found.');
      id = rows[0].id;
    } else id = (await this.bookings.authorised(ref, access, false)).id;
    const { rows } = await this.db.pool.query(
      `SELECT b.id, b.status, b.version_id, v.package_id, to_char(d.end_date, 'YYYY-MM-DD') AS end_date
         FROM booking b JOIN departure d ON d.id = b.departure_id JOIN tour_version v ON v.id = b.version_id WHERE b.id = $1`,
      [id],
    );
    return rows[0] as { id: string; status: string; package_id: string; end_date: string };
  }

  async state(ref: string, access: { user?: Principal; token?: string; email?: string }): Promise<ReviewState> {
    const s = await loadSiteSettings(this.db.pool);
    const b = await this.booking(ref, access);
    const { rows } = await this.db.pool.query(`SELECT ${PUBLIC_COLS} ${FROM} WHERE r.booking_id = $1`, [b.id]);
    const review = rows[0] ? { ...toPublic(rows[0]), status: rows[0].status as ReviewStatus } : null;
    return { canReview: s.reviews_enabled && !review && b.status === 'confirmed' && b.end_date < todayIst(), review };
  }

  async create(ref: string, input: ReviewCreate, access: { user?: Principal; token?: string; email?: string }, meta: RequestMeta): Promise<ReviewState> {
    const s = await loadSiteSettings(this.db.pool);
    if (!s.reviews_enabled) throw new ForbiddenException('Reviews are not open yet.');
    const b = await this.booking(ref, access);
    if (b.status !== 'confirmed') throw new BadRequestException('Only a confirmed booking can be reviewed.');
    if (b.end_date >= todayIst()) throw new BadRequestException('You can review your journey once it has ended. We look forward to hearing how it went.');
    await this.db.tx(async (c) => {
      const r = await c.query(
        `INSERT INTO tour_review (booking_id, package_id, rating, title, body, display_name) VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (booking_id) DO NOTHING RETURNING id`,
        [b.id, b.package_id, input.rating, input.title, input.body, input.displayName],
      );
      if (!r.rows[0]) throw new ConflictException('This booking already has a review. Thank you.');
      await c.query(`INSERT INTO tour_review_event (review_id, status, note) VALUES ($1, 'pending', 'Review received from the traveller.')`, [r.rows[0].id]);
      await audit(c, { actorType: access.user ? 'user' : 'system', actorId: access.user?.id, action: 'review.received', entityType: 'tour_review', entityId: r.rows[0].id, requestId: meta.requestId, details: { reference: ref } });
    });
    return this.state(ref, access);
  }

  /** Published reviews of one tour (or of all tours when code is null), newest first; empty while reviews are off. */
  async published(code: string | null, limit = 20): Promise<ReviewSummary> {
    const s = await loadSiteSettings(this.db.pool);
    if (!s.reviews_enabled) return { count: 0, average: null, items: [] };
    const where = `WHERE r.status = 'published' ${code ? 'AND p.code = $1' : ''}`;
    const params = code ? [code] : [];
    const agg = await this.db.pool.query(`SELECT count(*)::int AS n, round(avg(r.rating)::numeric, 1)::float AS avg ${FROM} ${where}`, params);
    const { rows } = await this.db.pool.query(`SELECT ${PUBLIC_COLS} ${FROM} ${where} ORDER BY r.created_at DESC LIMIT ${Math.min(50, Math.max(1, limit))}`, params);
    return { count: agg.rows[0].n, average: agg.rows[0].n ? agg.rows[0].avg : null, items: rows.map(toPublic) };
  }

  /**
   * Reviews are site-wide content with no region, branch or owner of their own, so only an "all" scope on
   * catalog.publish covers them; a narrower scope sees and decides none (fails closed).
   */
  private covers(by: Principal): boolean {
    return inScope(by.scopes['catalog.publish'], by.id, {});
  }

  async list(by: Principal, status?: ReviewStatus): Promise<ReviewStaff[]> {
    if (!this.covers(by)) return [];
    const { rows } = await this.db.pool.query(
      `SELECT ${PUBLIC_COLS}, u.display_name AS decided_name ${FROM} LEFT JOIN app_user u ON u.id = r.decided_by
        WHERE ($1::text IS NULL OR r.status = $1) ORDER BY (r.status <> 'pending'), r.created_at DESC LIMIT 500`,
      [status ?? null],
    );
    return rows.map((r) => ({ ...toPublic(r), id: r.id, status: r.status, bookingReference: r.reference, createdAt: r.created_at.toISOString(), decidedBy: r.decided_name ?? null, decisionNote: r.decision_note }));
  }

  async decide(by: Principal, id: string, status: 'published' | 'hidden', note: string, meta: RequestMeta): Promise<ReviewStaff[]> {
    if (!this.covers(by)) throw new NotFoundException('Review not found.');
    await this.db.tx(async (c) => {
      const { rows } = await c.query('SELECT r.status, b.customer_id::text FROM tour_review r JOIN booking b ON b.id = r.booking_id WHERE r.id = $1 FOR UPDATE OF r', [id]);
      if (!rows[0]) throw new NotFoundException('Review not found.');
      // Separation of duties: nobody publishes a review of their own booking.
      if (rows[0].customer_id && rows[0].customer_id === by.id) throw new ForbiddenException('Someone else must decide on a review of your own booking.');
      await c.query('UPDATE tour_review SET status = $2, decided_by = $3, decision_note = $4, updated_at = now() WHERE id = $1', [id, status, by.id, note]);
      await c.query('INSERT INTO tour_review_event (review_id, status, note, actor_id) VALUES ($1, $2, $3, $4)', [id, status, note, by.id]);
      await audit(c, { actorType: 'user', actorId: by.id, action: `review.${status}`, entityType: 'tour_review', entityId: id, requestId: meta.requestId, reason: note, details: { before: rows[0].status } });
    });
    return this.list(by);
  }
}
