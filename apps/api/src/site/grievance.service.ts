/**
 * Complaints from the public (0.10.0, DEC-20), as the Consumer Protection (Direct Selling) Rules, 2021 ask: a ticket
 * number at once, an acknowledgement within grievance_ack_hours (default 48) and a resolution within
 * grievance_resolve_days (default 30). The timers are fixed when the complaint arrives, from the settings of that day.
 * - Anyone may file one; the complainant follows it with the ticket and the same email address.
 * - Staff with cases.read see the queue with overdue flags; cases.update acknowledges; cases.close resolves.
 * - Every step writes an event (its public text shows on the tracking page), an audit entry and an email.
 * - Record scope: a complaint has no owner, region or branch yet, so only an "all" grant of the permission covers it;
 *   an own, region or branch grant sees and changes none (fails closed, as identity/policy.ts asks).
 * Must never: show a complaint to someone who does not give its ticket and email, tell a caller whether a ticket
 * exists, let a scoped grant reach complaints outside it, or let a resolved complaint change again.
 * Consumers: GrievanceController.
 */
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { GrievanceCategory, GrievancePublic, GrievanceStaff, GrievanceStatus } from '@c369/contracts';
import { audit } from '../common/audit';
import { inScope } from '../identity/policy';
import { DatabaseService } from '../db/database.service';
import type { Principal, RequestMeta } from '../identity/identity.service';
import { NotifyService } from '../notify/notify.service';
import { loadSiteSettings } from './site.service';

// No 0/O or 1/I, so a ticket read over the phone is not misheard.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newTicket = () => `G-${Array.from({ length: 7 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;

export interface NewGrievance {
  name: string;
  email: string;
  phone: string;
  category: GrievanceCategory;
  bookingReference: string;
  message: string;
}

@Injectable()
export class GrievanceService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(NotifyService) private readonly notify: NotifyService,
  ) {}

  async create(g: NewGrievance, meta: RequestMeta): Promise<GrievancePublic> {
    const id = await this.db.tx(async (c) => {
      const site = await loadSiteSettings(c);
      let row: { id: string; ticket: string } | undefined;
      for (let i = 0; !row && i < 5; i++) {
        const r = await c.query(
          `INSERT INTO grievance (ticket, name, email, phone, category, booking_reference, message, ack_due_at, resolve_due_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, now() + make_interval(hours => $8::int), now() + make_interval(days => $9::int))
           ON CONFLICT (ticket) DO NOTHING RETURNING id, ticket`,
          [newTicket(), g.name, g.email, g.phone, g.category, g.bookingReference, g.message, site.grievance_ack_hours, site.grievance_resolve_days],
        );
        row = r.rows[0];
      }
      if (!row) throw new ConflictException('Please try again.');
      await c.query(`INSERT INTO grievance_event (grievance_id, status, public_text) VALUES ($1, 'received', 'We received your complaint.')`, [row.id]);
      await audit(c, { actorType: 'system', action: 'grievance.received', entityType: 'grievance', entityId: row.id, requestId: meta.requestId, details: { ticket: row.ticket, category: g.category } });
      await this.notify.enqueueGrievance(c, row.id, 'grievance_received');
      return row.id;
    });
    return this.publicView(await this.load(this.db.pool, id));
  }

  /** The complaint for its complainant: same answer for a wrong ticket and a wrong email. */
  async lookup(ticket: string, email: string): Promise<GrievancePublic> {
    const { rows } = await this.db.pool.query('SELECT id FROM grievance WHERE ticket = $1 AND email = $2', [ticket.toUpperCase(), email.toLowerCase()]);
    if (!rows[0]) throw new NotFoundException('No complaint matches this ticket number and email address.');
    return this.publicView(await this.load(this.db.pool, rows[0].id));
  }

  async list(by: Principal, status?: GrievanceStatus): Promise<GrievanceStaff[]> {
    if (!inScope(by.scopes['cases.read'], by.id, {})) return [];
    const { rows } = await this.db.pool.query(
      `SELECT id FROM grievance WHERE ($1::text IS NULL OR status = $1)
        ORDER BY (status = 'resolved'), least(CASE WHEN status = 'received' THEN ack_due_at END, resolve_due_at), created_at LIMIT 500`,
      [status ?? null],
    );
    return Promise.all(rows.map(async (r) => this.staffView(await this.load(this.db.pool, r.id))));
  }

  async acknowledge(by: Principal, id: string, note: string, meta: RequestMeta): Promise<GrievanceStaff> {
    return this.step(by, id, note, meta, ['received'], 'acknowledged', 'cases.update');
  }

  async resolve(by: Principal, id: string, note: string, meta: RequestMeta): Promise<GrievanceStaff> {
    return this.step(by, id, note, meta, ['received', 'acknowledged'], 'resolved', 'cases.close');
  }

  private async step(by: Principal, id: string, note: string, meta: RequestMeta, from: GrievanceStatus[], to: 'acknowledged' | 'resolved', perm: 'cases.update' | 'cases.close'): Promise<GrievanceStaff> {
    // Same answer as an unknown id, so a scoped grant learns nothing about complaints outside it.
    if (!inScope(by.scopes[perm], by.id, {}) || !inScope(by.scopes['cases.read'], by.id, {})) throw new NotFoundException('Complaint not found.');
    await this.db.tx(async (c) => {
      const { rows } = await c.query('SELECT status, ticket FROM grievance WHERE id = $1 FOR UPDATE', [id]);
      if (!rows[0]) throw new NotFoundException('Complaint not found.');
      if (!from.includes(rows[0].status)) throw new ConflictException(`This complaint is already ${rows[0].status}.`);
      if (to === 'acknowledged') await c.query(`UPDATE grievance SET status = 'acknowledged', acknowledged_at = now(), acknowledged_by = $2 WHERE id = $1`, [id, by.id]);
      else
        await c.query(
          `UPDATE grievance SET status = 'resolved', resolved_at = now(), resolved_by = $2,
                  acknowledged_at = coalesce(acknowledged_at, now()), acknowledged_by = coalesce(acknowledged_by, $2) WHERE id = $1`,
          [id, by.id],
        );
      await c.query('INSERT INTO grievance_event (grievance_id, status, public_text, actor_id) VALUES ($1, $2, $3, $4)', [id, to, note, by.id]);
      await audit(c, { actorType: 'user', actorId: by.id, action: `grievance.${to}`, entityType: 'grievance', entityId: id, requestId: meta.requestId, reason: note, details: { ticket: rows[0].ticket, before: rows[0].status } });
      await this.notify.enqueueGrievance(c, id, to === 'acknowledged' ? 'grievance_acknowledged' : 'grievance_resolved', note);
    });
    return this.staffView(await this.load(this.db.pool, id));
  }

  private async load(q: Pool | PoolClient, id: string): Promise<Record<string, any>> {
    const { rows } = await q.query('SELECT *, now() AS now FROM grievance WHERE id = $1', [id]);
    const ev = await q.query('SELECT status, public_text, created_at FROM grievance_event WHERE grievance_id = $1 ORDER BY id', [id]);
    return { ...rows[0], events: ev.rows };
  }

  private publicView(g: Record<string, any>): GrievancePublic {
    return {
      ticket: g.ticket, category: g.category, status: g.status, createdAt: g.created_at.toISOString(), ackDueAt: g.ack_due_at.toISOString(), resolveDueAt: g.resolve_due_at.toISOString(),
      updates: g.events.map((e: Record<string, any>) => ({ at: e.created_at.toISOString(), status: e.status, text: e.public_text })),
    };
  }

  private staffView(g: Record<string, any>): GrievanceStaff {
    const now: Date = g.now;
    return {
      ...this.publicView(g), id: g.id, name: g.name, email: g.email, phone: g.phone, bookingReference: g.booking_reference, message: g.message,
      ackOverdue: g.status === 'received' && now > g.ack_due_at,
      resolveOverdue: g.status !== 'resolved' && now > g.resolve_due_at,
    };
  }
}
