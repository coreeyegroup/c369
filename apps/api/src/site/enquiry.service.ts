/**
 * Private consultation enquiries (0.15.0, DEC-25): the request form on the Private Travel & Experiences page, worked
 * by the staff desk. The visitor gets a reference at once; staff move it from New to In conversation to Closed, each
 * step with a note, an event and an audit entry.
 * - A filled honeypot field (robots) gets a reference-shaped answer and nothing is stored.
 * - Record scope: an enquiry has no owner, region or branch yet, so only an "all" grant of cases.read / cases.update
 *   covers it; a narrower grant sees and changes none (fails closed, as identity/policy.ts asks).
 * Must never: show an enquiry to the public after it is sent, store anything the visitor did not type, or create money,
 * points or any financial event (an enquiry is not a sale).
 * Consumers: EnquiryController.
 */
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import type { EnquiryCreate, EnquiryStaff, EnquiryStatus } from '@c369/contracts';
import { audit } from '../common/audit';
import { inScope } from '../identity/policy';
import { DatabaseService } from '../db/database.service';
import type { Principal, RequestMeta } from '../identity/identity.service';

// No 0/O or 1/I, so a reference read over the phone is not misheard.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newReference = () => `P-${Array.from({ length: 7 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;

/** Allowed moves: any open enquiry can be picked up or closed; a closed one can be reopened. */
const NEXT: Record<EnquiryStatus, EnquiryStatus[]> = { new: ['in_progress', 'closed'], in_progress: ['closed'], closed: ['in_progress'] };

@Injectable()
export class EnquiryService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  async create(e: EnquiryCreate, meta: RequestMeta): Promise<{ reference: string }> {
    if (e.website) return { reference: newReference() };
    return this.db.tx(async (c) => {
      let row: { id: string; reference: string } | undefined;
      for (let i = 0; !row && i < 5; i++) {
        const r = await c.query(
          `INSERT INTO enquiry (reference, service, name, email, phone, contact_way, interest, destinations, timing, travellers, message, consent_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now()) ON CONFLICT (reference) DO NOTHING RETURNING id, reference`,
          [newReference(), e.service, e.name, e.email, e.phone, e.contactWay, e.interest, e.destinations, e.timing, e.travellers, e.message],
        );
        row = r.rows[0];
      }
      if (!row) throw new ConflictException('Please try again.');
      await c.query(`INSERT INTO enquiry_event (enquiry_id, status, note) VALUES ($1, 'new', 'Request received from the website.')`, [row.id]);
      await audit(c, { actorType: 'system', action: 'enquiry.received', entityType: 'enquiry', entityId: row.id, requestId: meta.requestId, details: { reference: row.reference, service: e.service } });
      return { reference: row.reference };
    });
  }

  async list(by: Principal, status?: EnquiryStatus): Promise<EnquiryStaff[]> {
    if (!inScope(by.scopes['cases.read'], by.id, {})) return [];
    return this.load(
      `SELECT * FROM enquiry WHERE ($1::text IS NULL OR status = $1) ORDER BY (status = 'closed'), (status <> 'new'), created_at DESC LIMIT 500`,
      [status ?? null],
    );
  }

  private async load(sql: string, params: unknown[]): Promise<EnquiryStaff[]> {
    const { rows } = await this.db.pool.query(sql, params);
    if (!rows.length) return [];
    const ev = await this.db.pool.query(
      `SELECT e.enquiry_id, e.status, e.note, e.created_at, coalesce(u.display_name, 'Website') AS by
         FROM enquiry_event e LEFT JOIN app_user u ON u.id = e.actor_id WHERE e.enquiry_id = ANY($1::uuid[]) ORDER BY e.id`,
      [rows.map((r) => r.id)],
    );
    return rows.map((r) => this.view(r, ev.rows.filter((x) => x.enquiry_id === r.id)));
  }

  async move(by: Principal, id: string, to: EnquiryStatus, note: string, meta: RequestMeta): Promise<EnquiryStaff> {
    // Same answer as an unknown id, so a scoped grant learns nothing about enquiries outside it.
    if (!inScope(by.scopes['cases.update'], by.id, {}) || !inScope(by.scopes['cases.read'], by.id, {})) throw new NotFoundException('Enquiry not found.');
    await this.db.tx(async (c) => {
      const { rows } = await c.query('SELECT status, reference FROM enquiry WHERE id = $1 FOR UPDATE', [id]);
      if (!rows[0]) throw new NotFoundException('Enquiry not found.');
      const from = rows[0].status as EnquiryStatus;
      if (from !== to && !NEXT[from].includes(to)) throw new ConflictException(`This enquiry is ${from.replace('_', ' ')} and cannot move to ${to.replace('_', ' ')}.`);
      await c.query('UPDATE enquiry SET status = $2, updated_at = now() WHERE id = $1', [id, to]);
      await c.query('INSERT INTO enquiry_event (enquiry_id, status, note, actor_id) VALUES ($1, $2, $3, $4)', [id, to, note, by.id]);
      await audit(c, { actorType: 'user', actorId: by.id, action: from === to ? 'enquiry.noted' : `enquiry.${to}`, entityType: 'enquiry', entityId: id, requestId: meta.requestId, reason: note, details: { reference: rows[0].reference, before: from } });
    });
    const [one] = await this.load('SELECT * FROM enquiry WHERE id = $1', [id]);
    if (!one) throw new NotFoundException('Enquiry not found.');
    return one;
  }

  private view(r: Record<string, any>, events: Record<string, any>[]): EnquiryStaff {
    return {
      id: r.id, reference: r.reference, service: r.service, status: r.status, name: r.name, email: r.email, phone: r.phone, contactWay: r.contact_way,
      interest: r.interest, destinations: r.destinations, timing: r.timing, travellers: r.travellers, message: r.message, createdAt: r.created_at.toISOString(),
      events: events.map((e) => ({ at: e.created_at.toISOString(), status: e.status, note: e.note, by: e.by })),
    };
  }
}
