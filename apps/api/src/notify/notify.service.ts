/**
 * Customer messages through a PostgreSQL outbox (0.9.0, DEC-19).
 * - enqueue() runs inside the booking transaction that causes the message, so a message exists exactly when the
 *   change committed. dedupe_key (booking + event) makes a repeated call a no-op.
 * - dispatch() takes due rows with FOR UPDATE SKIP LOCKED (safe with more than one API process), sends them through
 *   the adapter and records the result. Failures retry with growing waits (1, 2, 4, 8, 16 minutes), then stay
 *   "failed" for a person to send again from the booking desk. Delivery is at least once: a crash between the
 *   provider accepting a message and the commit can repeat that one message.
 * - EMAIL_PROVIDER=sandbox records each message as "sandboxed" (visible on the desk) and sends nothing;
 *   EMAIL_PROVIDER=off writes nothing; the booking option customer_emails switches booking emails off.
 * Must never: send inside the booking transaction, show a message to staff outside their bookings.read scope, or
 * log a recipient's address with an error.
 * Grievance emails (0.10.0, DEC-20) use the same outbox; they ignore the booking option customer_emails (a complaint
 * must always be answered) but respect EMAIL_PROVIDER=off.
 * Consumers: BookingService (enqueue), GrievanceService (enqueueGrievance), BookingController (list, retry).
 */
import { ConflictException, Inject, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { Notice } from '@c369/contracts';
import { audit } from '../common/audit';
import { CONFIG, type Config } from '../config';
import { DatabaseService } from '../db/database.service';
import type { Principal, RequestMeta } from '../identity/identity.service';
import { inScope } from '../identity/policy';
import { loadBookingSettings } from '../catalog/catalog.service';
import { loadSiteSettings } from '../site/site.service';
import { EMAIL_SENDER, type EmailSender } from './email.adapter';
import { SMS_SENDER, type SmsSender } from './sms.adapter';
import { renderBooking, renderGrievance, renderSms, renderWaitlistOffer, toHtml, type BookingTemplate, type GrievanceTemplate } from './templates';

export const MAX_ATTEMPTS = 6;

const toNotice = (r: Record<string, any>): Notice => ({
  id: r.id, channel: r.channel, template: r.template, recipient: r.recipient, subject: r.subject, bodyText: r.body_text, status: r.status,
  attempts: r.attempts, lastError: r.last_error, createdAt: r.created_at.toISOString(), sentAt: r.sent_at ? r.sent_at.toISOString() : null,
});

@Injectable()
export class NotifyService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(EMAIL_SENDER) private readonly sender: EmailSender,
    @Inject(SMS_SENDER) private readonly sms: SmsSender,
  ) {}

  onModuleInit(): void {
    if (this.cfg.email.provider === 'off' && this.cfg.sms.provider === 'off') return;
    this.timer = setInterval(() => void this.dispatch().catch((e) => console.error(JSON.stringify({ level: 'error', msg: 'notification dispatch failed', error: (e as Error).message }))), this.cfg.email.pollSeconds * 1000);
    this.timer.unref();
  }
  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /**
   * Writes one booking email (and, from 0.23.0, one SMS when the booking has a mobile number) into the outbox, inside
   * the caller's transaction. opts.key makes a message repeatable per payment, refund or change; opts.lines adds the
   * caller's paragraphs. Returns false when no email is due.
   */
  async enqueue(c: PoolClient, bookingId: string, template: BookingTemplate, opts: { key?: string; lines?: string[] } = {}): Promise<boolean> {
    const settings = await loadBookingSettings(c);
    const { rows } = await c.query(
      `SELECT b.reference, b.contact_name, coalesce(b.contact_email, u.email) AS email, coalesce(b.contact_mobile, u.mobile) AS mobile, u.display_name, b.total, b.seats, v.title, p.code,
              to_char(d.start_date, 'YYYY-MM-DD') AS start_date, to_char(d.end_date, 'YYYY-MM-DD') AS end_date
         FROM booking b JOIN departure d ON d.id = b.departure_id JOIN tour_version v ON v.id = b.version_id JOIN tour_package p ON p.id = v.package_id
         LEFT JOIN app_user u ON u.id = b.customer_id
        WHERE b.id = $1`,
      [bookingId],
    );
    const b = rows[0];
    if (!b) return false;
    const site = await loadSiteSettings(c);
    const facts = { reference: b.reference, name: b.contact_name ?? b.display_name ?? 'there', tourTitle: b.title, tourCode: b.code, startDate: b.start_date, endDate: b.end_date, seats: b.seats, total: Number(b.total), lines: opts.lines };
    const key = `booking:${bookingId}:${template}${opts.key ? `:${opts.key}` : ''}`;
    if (this.cfg.sms.provider !== 'off' && settings.customer_sms && b.mobile) {
      const text = renderSms(template, facts, site, this.cfg.publicUrl);
      if (text)
        await c.query(
          `INSERT INTO notification (dedupe_key, channel, template, booking_id, recipient, subject, body_text) VALUES ($1, 'sms', $2, $3, $4, $5, $6) ON CONFLICT (dedupe_key) DO NOTHING`,
          [`${key}:sms`, template, bookingId, b.mobile, `Text message: ${template.replace(/_/g, ' ')}`, text],
        );
    }
    if (this.cfg.email.provider === 'off' || !settings.customer_emails || !b.email) return false;
    const m = renderBooking(template, facts, site, this.cfg.publicUrl);
    const r = await c.query(
      `INSERT INTO notification (dedupe_key, channel, template, booking_id, recipient, subject, body_text) VALUES ($1, 'email', $2, $3, $4, $5, $6)
       ON CONFLICT (dedupe_key) DO NOTHING`,
      [key, template, bookingId, b.email, m.subject, m.text],
    );
    return (r.rowCount ?? 0) > 0;
  }

  /** A waitlist offer (0.23.0): email and/or SMS to the person waiting, once per offer. */
  async enqueueWaitlistOffer(c: PoolClient, waitlistId: string): Promise<void> {
    const { rows } = await c.query(
      `SELECT w.contact_name, w.contact_email, w.contact_mobile, w.seats, w.offer_expires_at, w.offered_at, v.title, p.code, to_char(d.start_date, 'YYYY-MM-DD') AS start_date
         FROM waitlist_entry w JOIN departure d ON d.id = w.departure_id JOIN tour_package p ON p.id = d.package_id
         JOIN tour_version v ON v.package_id = p.id AND v.status = 'published' WHERE w.id = $1`,
      [waitlistId],
    );
    const w = rows[0];
    if (!w) return;
    const settings = await loadBookingSettings(c);
    const site = await loadSiteSettings(c);
    const m = renderWaitlistOffer({ name: w.contact_name, tourTitle: w.title, tourCode: w.code, startDate: w.start_date, seats: w.seats, until: w.offer_expires_at }, site, this.cfg.publicUrl);
    const key = `waitlist:${waitlistId}:offer:${w.offered_at.toISOString()}`;
    if (w.contact_email && this.cfg.email.provider !== 'off' && settings.customer_emails)
      await c.query(`INSERT INTO notification (dedupe_key, channel, template, waitlist_id, recipient, subject, body_text) VALUES ($1, 'email', 'waitlist_offer', $2, $3, $4, $5) ON CONFLICT (dedupe_key) DO NOTHING`, [key, waitlistId, w.contact_email, m.subject, m.text]);
    if (w.contact_mobile && this.cfg.sms.provider !== 'off' && settings.customer_sms)
      await c.query(`INSERT INTO notification (dedupe_key, channel, template, waitlist_id, recipient, subject, body_text) VALUES ($1, 'sms', 'waitlist_offer', $2, $3, 'Text message: waitlist offer', $4) ON CONFLICT (dedupe_key) DO NOTHING`, [`${key}:sms`, waitlistId, w.contact_mobile, m.sms]);
  }

  /** Writes one complaint email into the outbox, inside the caller's transaction. */
  async enqueueGrievance(c: PoolClient, grievanceId: string, template: GrievanceTemplate, note = ''): Promise<boolean> {
    if (this.cfg.email.provider === 'off') return false;
    const { rows } = await c.query('SELECT ticket, name, email, ack_due_at, resolve_due_at FROM grievance WHERE id = $1', [grievanceId]);
    const g = rows[0];
    if (!g) return false;
    const site = await loadSiteSettings(c);
    const m = renderGrievance(template, { ticket: g.ticket, name: g.name, note, ackDueAt: g.ack_due_at, resolveDueAt: g.resolve_due_at }, site, this.cfg.publicUrl);
    const r = await c.query(
      `INSERT INTO notification (dedupe_key, channel, template, grievance_id, recipient, subject, body_text) VALUES ($1, 'email', $2, $3, $4, $5, $6)
       ON CONFLICT (dedupe_key) DO NOTHING`,
      [`grievance:${grievanceId}:${template}`, template, grievanceId, g.email, m.subject, m.text],
    );
    return (r.rowCount ?? 0) > 0;
  }

  /** Sends what is due. Returns how many rows were handled. One run at a time per process. */
  async dispatch(limit = 20): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      return await this.db.tx(async (c) => {
        const { rows } = await c.query(
          `SELECT * FROM notification WHERE status = 'pending' AND next_attempt_at <= now() ORDER BY next_attempt_at LIMIT $1 FOR UPDATE SKIP LOCKED`,
          [limit],
        );
        if (!rows.length) return 0;
        const site = await loadSiteSettings(c);
        for (const n of rows) {
          if (n.channel === 'sms') {
            if (this.sms.name === 'sandbox') {
              await c.query(`UPDATE notification SET status = 'sandboxed', provider = 'sandbox', attempts = attempts + 1, last_error = NULL WHERE id = $1`, [n.id]);
              continue;
            }
            try {
              const ref = await this.sms.send({ to: n.recipient, text: n.body_text });
              await c.query(`UPDATE notification SET status = 'sent', provider = $2, provider_ref = $3, attempts = attempts + 1, sent_at = now(), last_error = NULL WHERE id = $1`, [n.id, this.sms.name, ref.slice(0, 300)]);
            } catch (e) {
              const attempts = n.attempts + 1;
              await c.query(
                `UPDATE notification SET attempts = $2, last_error = $3, provider = $4, status = CASE WHEN $2::int >= $5::int THEN 'failed' ELSE 'pending' END,
                        next_attempt_at = now() + make_interval(mins => power(2, $2::int - 1)::int) WHERE id = $1`,
                [n.id, attempts, String((e as Error).message ?? e).replaceAll(n.recipient, '<recipient>').slice(0, 500), this.sms.name, MAX_ATTEMPTS],
              );
            }
            continue;
          }
          if (this.sender.name === 'sandbox') {
            await c.query(`UPDATE notification SET status = 'sandboxed', provider = 'sandbox', attempts = attempts + 1, last_error = NULL WHERE id = $1`, [n.id]);
            continue;
          }
          try {
            const ref = await this.sender.send({ to: n.recipient, from: this.cfg.email.from, replyTo: this.cfg.email.replyTo || site.contact_email || undefined, subject: n.subject, text: n.body_text, html: toHtml(n.body_text) });
            await c.query(`UPDATE notification SET status = 'sent', provider = $2, provider_ref = $3, attempts = attempts + 1, sent_at = now(), last_error = NULL WHERE id = $1`, [n.id, this.sender.name, ref.slice(0, 300)]);
          } catch (e) {
            const err = String((e as Error).message ?? e).replaceAll(n.recipient, '<recipient>').slice(0, 500);
            const attempts = n.attempts + 1;
            await c.query(
              `UPDATE notification SET attempts = $2, last_error = $3, provider = $4,
                      status = CASE WHEN $2::int >= $5::int THEN 'failed' ELSE 'pending' END,
                      next_attempt_at = now() + make_interval(mins => power(2, $2::int - 1)::int) WHERE id = $1`,
              [n.id, attempts, err, this.sender.name, MAX_ATTEMPTS],
            );
          }
        }
        return rows.length;
      });
    } finally {
      this.running = false;
    }
  }

  /** Messages of one booking, oldest first (staff view; the caller has checked the booking's scope). */
  async forBooking(bookingId: string): Promise<Notice[]> {
    const { rows } = await this.db.pool.query('SELECT * FROM notification WHERE booking_id = $1 ORDER BY created_at', [bookingId]);
    return rows.map(toNotice);
  }

  /** Puts a failed or sandboxed message back in the queue (for example after switching EMAIL_PROVIDER to smtp). */
  async retry(by: Principal, id: string, meta: RequestMeta): Promise<Notice> {
    const row = await this.db.tx(async (c) => {
      const { rows } = await c.query('SELECT n.*, b.customer_id::text AS owner FROM notification n LEFT JOIN booking b ON b.id = n.booking_id WHERE n.id = $1 FOR UPDATE OF n', [id]);
      const n = rows[0];
      if (!n || !n.booking_id || !inScope(by.scopes['bookings.update'], by.id, { ownerId: n.owner })) throw new NotFoundException('Message not found.');
      if (!['failed', 'sandboxed'].includes(n.status)) throw new ConflictException(`This message is ${n.status}; only a failed or sandboxed message can be sent again.`);
      const u = await c.query(`UPDATE notification SET status = 'pending', attempts = 0, next_attempt_at = now(), last_error = NULL WHERE id = $1 RETURNING *`, [id]);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'notification.resent', entityType: 'notification', entityId: id, requestId: meta.requestId, details: { template: n.template, bookingId: n.booking_id, before: n.status } });
      return u.rows[0];
    });
    return toNotice(row);
  }
}
