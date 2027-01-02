/**
 * Freelancer assignments and work fees (0.24.0, DEC-34, build plan Phase 4): assignment → accepted → submitted →
 * work accepted → fee approved. Proposed by the blueprint as "assignment → accepted work → fee payable → settlement";
 * payable and settled are Phase 6.
 * - A person with workorders.create offers an assignment (scope, fee in paise, due date, optional booking) to an active
 *   Freelancer; changing scope or fee sends it back to the Freelancer to accept again.
 * - The Freelancer accepts or declines, then submits work with a note and evidence; a reviewer (freelancers.manage,
 *   never the Freelancer) accepts it or asks for changes.
 * - The fee is approved by a person with workfees.approve who neither created the assignment nor did the work
 *   (service check and database CHECK). Approved fees are tracked apart from Member commissions and are not paid here.
 * Must never: show a Freelancer anyone else's assignments (404), show them customer contact or traveller details,
 *   create a Member credit or award, or pay a fee for enrolling or introducing anyone.
 * Consumers: ProgrammeController.
 */
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { FeeStatement, WorkAssignment, WorkStatus } from '@c369/contracts';
import { audit } from '../common/audit';
import { DatabaseService } from '../db/database.service';
import type { Principal, RequestMeta } from '../identity/identity.service';
import { istMonth } from './programme.common';

const SELECT = `SELECT w.*, to_char(w.due_date, 'YYYY-MM-DD') AS due, f.display_name AS freelancer_name, cb.display_name AS created_by_name, b.reference, v.title AS tour_title
  FROM work_assignment w JOIN app_user f ON f.id = w.freelancer_id JOIN app_user cb ON cb.id = w.created_by
  LEFT JOIN booking b ON b.id = w.booking_id LEFT JOIN tour_version v ON v.id = b.version_id`;

@Injectable()
export class WorkService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  private async rows(where: string, params: unknown[]): Promise<WorkAssignment[]> {
    const { rows } = await this.db.pool.query(`${SELECT} WHERE ${where} ORDER BY w.created_at DESC LIMIT 500`, params);
    if (!rows.length) return [];
    const ev = await this.db.pool.query(
      `SELECT e.assignment_id, e.kind, e.note, e.evidence, e.details, e.at, u.display_name FROM work_event e LEFT JOIN app_user u ON u.id = e.actor_id WHERE e.assignment_id = ANY($1) ORDER BY e.id`,
      [rows.map((r) => r.id)],
    );
    return rows.map((r) => ({
      id: r.id, number: r.number, freelancerId: r.freelancer_id, freelancerName: r.freelancer_name, title: r.title, scope: r.scope, fee: Number(r.fee), dueDate: r.due ?? null,
      bookingReference: r.reference ?? null, tourTitle: r.tour_title ?? null, status: r.status, createdBy: r.created_by_name, createdById: r.created_by,
      reviewedById: r.reviewed_by ?? null, createdAt: r.created_at.toISOString(), feeDecidedAt: r.fee_decided_at ? r.fee_decided_at.toISOString() : null, test: r.test,
      events: ev.rows.filter((e) => e.assignment_id === r.id).map((e) => ({ kind: e.kind, note: e.note, evidence: e.evidence, actor: e.display_name ?? null, at: e.at.toISOString(), details: e.details ?? {} })),
    }));
  }

  private static async event(c: PoolClient, id: string, kind: string, actor: string, note = '', evidence = '', details: Record<string, unknown> = {}): Promise<void> {
    await c.query('INSERT INTO work_event (assignment_id, kind, actor_id, note, evidence, details) VALUES ($1, $2, $3, $4, $5, $6)', [id, kind, actor, note, evidence, JSON.stringify(details)]);
  }

  private static async lock(c: PoolClient, id: string): Promise<Record<string, any>> {
    const { rows } = await c.query('SELECT * FROM work_assignment WHERE id = $1 FOR UPDATE', [id]);
    if (!rows[0]) throw new NotFoundException('Assignment not found.');
    return rows[0];
  }

  private static async move(c: PoolClient, id: string, to: WorkStatus, extra = ''): Promise<void> {
    await c.query(`UPDATE work_assignment SET status = $2, updated_at = now()${extra} WHERE id = $1`, [id, to]);
  }

  /* ---------- The Freelancer ---------- */

  async mine(user: Principal): Promise<{ assignments: WorkAssignment[]; statements: FeeStatement }> {
    if (!user.roles.includes('freelancer')) throw new ForbiddenException('This is for Freelancers.');
    const assignments = await this.rows('w.freelancer_id = $1', [user.id]);
    return { assignments, statements: WorkService.statements(assignments) };
  }

  static statements(list: WorkAssignment[]): FeeStatement {
    const month = (w: WorkAssignment) => istMonth(w.feeDecidedAt ?? w.events.at(-1)?.at ?? w.createdAt);
    const months = [...new Set(list.filter((w) => w.status === 'approved' || w.status === 'completed').map(month))].sort().reverse();
    return months.map((m) => {
      const approved = list.filter((w) => w.status === 'approved' && month(w) === m);
      const waiting = list.filter((w) => w.status === 'completed' && month(w) === m);
      return { month: m, approved: approved.length, total: approved.reduce((n, w) => n + w.fee, 0), waiting: waiting.length, waitingTotal: waiting.reduce((n, w) => n + w.fee, 0) };
    });
  }

  private async own(c: PoolClient, user: Principal, id: string): Promise<Record<string, any>> {
    const w = await WorkService.lock(c, id);
    if (w.freelancer_id !== user.id) throw new NotFoundException('Assignment not found.');
    return w;
  }

  async respond(user: Principal, id: string, action: 'accept' | 'decline', note: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const w = await this.own(c, user, id);
      if (w.status !== 'offered') throw new ConflictException('This assignment is not waiting for your answer.');
      await WorkService.move(c, id, action === 'accept' ? 'in_progress' : 'declined');
      await WorkService.event(c, id, action === 'accept' ? 'accepted' : 'declined', user.id, note);
      await audit(c, { actorType: 'user', actorId: user.id, action: `work.${action === 'accept' ? 'accepted' : 'declined'}`, entityType: 'work_assignment', entityId: id, requestId: meta.requestId });
    });
  }

  async submit(user: Principal, id: string, note: string, evidence: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const w = await this.own(c, user, id);
      if (w.status !== 'in_progress' && w.status !== 'revision') throw new ConflictException('This assignment cannot take a submission now.');
      await WorkService.move(c, id, 'submitted');
      await WorkService.event(c, id, 'submitted', user.id, note, evidence);
      await audit(c, { actorType: 'user', actorId: user.id, action: 'work.submitted', entityType: 'work_assignment', entityId: id, requestId: meta.requestId });
    });
  }

  /* ---------- Staff ---------- */

  async staffList(status: string): Promise<WorkAssignment[]> {
    return status ? this.rows('w.status = $1', [status]) : this.rows('true', []);
  }

  async create(by: Principal, input: { freelancerId: string; title: string; scope: string; fee: number; dueDate: string; bookingReference: string; test: boolean }, meta: RequestMeta): Promise<string> {
    if (input.freelancerId === by.id) throw new ForbiddenException('Nobody can assign work to themselves.');
    return this.db.tx(async (c) => {
      const f = await c.query(
        `SELECT 1 FROM app_user u WHERE u.id = $1 AND u.status = 'active' AND EXISTS (SELECT 1 FROM user_role r WHERE r.user_id = u.id AND r.role_code = 'freelancer')
           AND NOT EXISTS (SELECT 1 FROM programme_enrolment e WHERE e.user_id = u.id AND e.programme = 'freelancer' AND e.status = 'suspended')`,
        [input.freelancerId],
      );
      if (!f.rowCount) throw new BadRequestException('Work can be offered only to an active Freelancer.');
      let bookingId: string | null = null;
      if (input.bookingReference) {
        const b = await c.query('SELECT id FROM booking WHERE reference = $1', [input.bookingReference]);
        if (!b.rows[0]) throw new NotFoundException('No booking has that reference.');
        bookingId = b.rows[0].id;
      }
      const { rows } = await c.query(
        `INSERT INTO work_assignment (number, freelancer_id, title, scope, fee, due_date, booking_id, status, created_by, test)
         VALUES ('W-' || lpad(nextval('work_assignment_seq')::text, 6, '0'), $1, $2, $3, $4, $5, $6, 'offered', $7, $8) RETURNING id`,
        [input.freelancerId, input.title, input.scope, input.fee, input.dueDate || null, bookingId, by.id, input.test],
      );
      await WorkService.event(c, rows[0].id, 'offered', by.id, '', '', { fee: input.fee });
      await audit(c, { actorType: 'user', actorId: by.id, action: 'work.offered', entityType: 'work_assignment', entityId: rows[0].id, requestId: meta.requestId, details: { freelancerId: input.freelancerId, fee: input.fee } });
      return rows[0].id as string;
    });
  }

  /** Scope or fee change before the work is accepted: the Freelancer accepts the new terms again. */
  async change(by: Principal, id: string, input: { title: string; scope: string; fee: number; dueDate: string; reason: string }, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const w = await WorkService.lock(c, id);
      if (!['offered', 'in_progress', 'revision', 'submitted'].includes(w.status)) throw new ConflictException('The scope and fee are fixed once the work is accepted.');
      if (w.freelancer_id === by.id) throw new ForbiddenException('A Freelancer cannot change their own assignment.');
      await c.query('UPDATE work_assignment SET title = $2, scope = $3, fee = $4, due_date = $5, status = $6, updated_at = now() WHERE id = $1', [id, input.title, input.scope, input.fee, input.dueDate || null, 'offered']);
      await WorkService.event(c, id, 'scope_changed', by.id, input.reason, '', { before: { title: w.title, scope: w.scope, fee: Number(w.fee), dueDate: w.due_date }, after: { title: input.title, scope: input.scope, fee: input.fee, dueDate: input.dueDate || null } });
      await audit(c, { actorType: 'user', actorId: by.id, action: 'work.changed', entityType: 'work_assignment', entityId: id, requestId: meta.requestId, reason: input.reason, details: { feeBefore: Number(w.fee), feeAfter: input.fee } });
    });
  }

  async review(by: Principal, id: string, action: 'complete' | 'revision', note: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const w = await WorkService.lock(c, id);
      if (w.freelancer_id === by.id) throw new ForbiddenException('Nobody can review their own work.');
      if (w.status !== 'submitted') throw new ConflictException('Only submitted work can be reviewed.');
      if (action === 'complete') {
        await c.query(`UPDATE work_assignment SET status = 'completed', reviewed_by = $2, reviewed_at = now(), updated_at = now() WHERE id = $1`, [id, by.id]);
        await WorkService.event(c, id, 'completed', by.id, note);
      } else {
        await WorkService.move(c, id, 'revision');
        await WorkService.event(c, id, 'revision', by.id, note);
      }
      await audit(c, { actorType: 'user', actorId: by.id, action: `work.${action === 'complete' ? 'completed' : 'revision_asked'}`, entityType: 'work_assignment', entityId: id, requestId: meta.requestId, reason: note });
    });
  }

  async decideFee(by: Principal, id: string, approve: boolean, note: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const w = await WorkService.lock(c, id);
      if (w.status !== 'completed') throw new ConflictException('A fee is decided once the work is accepted.');
      if (w.created_by === by.id) throw new ForbiddenException('Someone other than the person who created the assignment must approve its fee.');
      if (w.freelancer_id === by.id) throw new ForbiddenException('Nobody can approve their own fee.');
      await c.query('UPDATE work_assignment SET status = $2, fee_decided_by = $3, fee_decided_at = now(), updated_at = now() WHERE id = $1', [id, approve ? 'approved' : 'fee_rejected', by.id]);
      await WorkService.event(c, id, approve ? 'fee_approved' : 'fee_rejected', by.id, note, '', { fee: Number(w.fee) });
      await audit(c, { actorType: 'user', actorId: by.id, action: approve ? 'work.fee_approved' : 'work.fee_rejected', entityType: 'work_assignment', entityId: id, requestId: meta.requestId, reason: note, details: { fee: Number(w.fee) } });
    });
  }

  async cancel(by: Principal, id: string, reason: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const w = await WorkService.lock(c, id);
      if (!['offered', 'in_progress', 'revision', 'submitted'].includes(w.status)) throw new ConflictException('This assignment can no longer be cancelled.');
      await WorkService.move(c, id, 'cancelled');
      await WorkService.event(c, id, 'cancelled', by.id, reason);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'work.cancelled', entityType: 'work_assignment', entityId: id, requestId: meta.requestId, reason });
    });
  }

  async freelancers(): Promise<{ id: string; name: string; skills: unknown }[]> {
    const { rows } = await this.db.pool.query(
      `SELECT u.id, u.display_name, e.profile FROM app_user u JOIN programme_enrolment e ON e.user_id = u.id AND e.programme = 'freelancer' AND e.status = 'active'
        WHERE u.status = 'active' AND EXISTS (SELECT 1 FROM user_role r WHERE r.user_id = u.id AND r.role_code = 'freelancer') ORDER BY u.display_name`,
    );
    return rows.map((r) => ({ id: r.id, name: r.display_name, skills: r.profile?.skills ?? [] }));
  }
}
