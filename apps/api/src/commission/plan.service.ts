/**
 * Plans, versions, assignments, sale costs and previews (0.28.0, DEC-39, build plan Phase 5).
 * Draft → preview → submit → approve (another person) → assign (asked by one, approved by another) → live → ended.
 * - A submitted version is fixed; a change is a new version. It can be submitted only after a preview of its exact
 *   settings. A version that pays anyone beyond the seller needs counsel's review recorded before it can go live.
 * - Assignments start now or later, never in the past. Approving one ends the open one at the same level when the new
 *   one starts; a later one already planned there is a conflict for people to settle.
 * - Previews run the same calculation as real sales and write only the preview itself.
 * Must never: let a person approve what they wrote or asked for, or write an award.
 * Consumers: CommissionController.
 */
import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import {
  PlanConfigSchema, needsCounsel,
  type AssignmentRow, type AssignmentScope, type CommissionDesk, type MarginRow, type PlanConfig, type PlanResult, type PlanVersion, type ReplayResult, type Simulation,
} from '@c369/contracts';
import { audit } from '../common/audit';
import { DatabaseService } from '../db/database.service';
import type { Principal, RequestMeta } from '../identity/identity.service';
import { totalsOf } from '../payments/books';
import { todayIst } from '../payments/money';
import { loadProgrammeSettings } from '../programme/programme.common';
import { gatherFacts, inputFor } from './commission.facts';
import { COMMISSION_LOCK, memberNames, withNames } from './commission.service';
import { calculatePlan, type CalcInput } from './engine';

type Case = { saleValue: number; contribution: number; travellers: number; members: { name: string; eligible: boolean; ownSales: number }[]; repeat: boolean; volumeBefore: number };
type Left = { saleValue: number; contribution: number; travellers: number };

/** Names a configuration exactly: the parsed settings in a fixed key order. */
export const configHash = (c: PlanConfig) => createHash('sha256').update(JSON.stringify(PlanConfigSchema.parse(c))).digest('hex');

@Injectable()
export class PlanService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  /* ---------- Reading ---------- */

  async desk(by: Principal): Promise<CommissionDesk> {
    const q = this.db.pool;
    const plans = await q.query('SELECT * FROM commission_plan ORDER BY created_at DESC');
    const versions = await q.query(
      `SELECT v.*, to_char(v.counsel_reviewed_on, 'YYYY-MM-DD') AS counsel_on, c.display_name AS created_name, d.display_name AS decided_name, k.display_name AS counsel_name,
              EXISTS (SELECT 1 FROM commission_simulation s WHERE s.config_hash = v.config_hash) AS simulated, (SELECT count(*)::int FROM booking_commission b WHERE b.version_id = v.id) AS sales
         FROM commission_plan_version v JOIN app_user c ON c.id = v.created_by LEFT JOIN app_user d ON d.id = v.decided_by LEFT JOIN app_user k ON k.id = v.counsel_recorded_by ORDER BY v.version_no DESC`,
    );
    const toVersion = (r: any): PlanVersion => {
      const config = PlanConfigSchema.parse(r.config);
      return {
        id: r.id, versionNo: r.version_no, status: r.status, config, note: r.note, createdBy: r.created_name, createdById: r.created_by, submittedById: r.submitted_by, createdAt: r.created_at.toISOString(),
        decidedBy: r.decided_name ?? null, decidedAt: r.decided_at?.toISOString() ?? null, decisionNote: r.decision_note, simulated: r.simulated, sales: r.sales,
        counsel: r.counsel_reference ? { reference: r.counsel_reference, reviewedOn: r.counsel_on, recordedBy: r.counsel_name } : null, counselNeeded: needsCounsel(config),
      };
    };
    const tours = await q.query(
      `SELECT DISTINCT ON (v.package_id) v.package_id AS id, v.title, v.category FROM tour_version v JOIN tour_package p ON p.id = v.package_id WHERE p.status = 'active' ORDER BY v.package_id, (v.status = 'published') DESC, v.version_no DESC`,
    );
    const deps = await q.query(`SELECT id, package_id, to_char(start_date, 'YYYY-MM-DD') AS start_date FROM departure WHERE start_date >= (now() AT TIME ZONE 'Asia/Kolkata')::date AND status <> 'cancelled' ORDER BY start_date LIMIT 1000`);
    const title = (id: string) => tours.rows.find((t) => t.id === id)?.title ?? 'Tour';
    const costs = by.permissions.some((p) => ['plans.draft', 'plans.approve', 'catalog.costs.reveal'].includes(p));
    return {
      plans: plans.rows.map((p) => ({ id: p.id, name: p.name, family: p.family, versions: versions.rows.filter((v) => v.plan_id === p.id).map(toVersion) })),
      assignments: await this.assignments(),
      offers: { tours: tours.rows.sort((a, b) => a.title.localeCompare(b.title)), departures: deps.rows.map((d) => ({ id: d.id, tourId: d.package_id, title: title(d.package_id), startDate: d.start_date })) },
      margins: costs ? await this.margins() : null,
    };
  }

  private async assignments(): Promise<AssignmentRow[]> {
    const { rows } = await this.db.pool.query(
      `SELECT a.*, to_char(a.starts_on, 'YYYY-MM-DD') AS starts, r.display_name AS requested_name, d.display_name AS decided_name, p.name AS plan_name, v.version_no, v.created_by AS author, to_char(dep.start_date, 'YYYY-MM-DD') AS dep_start,
              (SELECT t.title FROM tour_version t WHERE t.package_id = coalesce(a.package_id, dep.package_id) ORDER BY (t.status = 'published') DESC, t.version_no DESC LIMIT 1) AS title,
              CASE WHEN a.status = 'proposed' THEN 'waiting' WHEN a.status = 'rejected' THEN 'rejected' WHEN a.valid_to IS NOT NULL AND a.valid_to <= now() OR a.valid_to = a.valid_from THEN 'ended' WHEN a.valid_from > now() THEN 'scheduled' ELSE 'live' END AS phase
         FROM commission_assignment a JOIN app_user r ON r.id = a.requested_by LEFT JOIN app_user d ON d.id = a.decided_by LEFT JOIN commission_plan_version v ON v.id = a.version_id LEFT JOIN commission_plan p ON p.id = v.plan_id
         LEFT JOIN departure dep ON dep.id = a.departure_id
        ORDER BY (a.status = 'proposed') DESC, a.requested_at DESC LIMIT 300`,
    );
    return rows.map((r) => ({
      id: r.id, scope: r.scope, target: r.departure_id ?? r.package_id ?? r.category ?? '', versionId: r.version_id, planLabel: r.version_id ? `${r.plan_name}, version ${r.version_no}` : 'No commission', status: r.status, phase: r.phase,
      label: r.scope === 'company' ? 'Company default' : r.scope === 'category' ? (r.category === 'domestic' ? 'All domestic tours' : 'All international tours') : r.scope === 'offer' ? (r.title ?? 'Tour') : `${r.title ?? 'Tour'}, departing ${r.dep_start}`,
      validFrom: r.valid_from?.toISOString() ?? null, validTo: r.valid_to?.toISOString() ?? null, startsOn: r.starts, reason: r.reason, requestedBy: r.requested_name, requestedById: r.requested_by, decidedBy: r.decided_name ?? null,
      decisionNote: r.decision_note, planAuthorId: r.author ?? null,
    }));
  }

  private async margins(): Promise<MarginRow[]> {
    const { rows } = await this.db.pool.query(
      `SELECT m.*, r.display_name AS requested_name, d.display_name AS decided_name, to_char(dep.start_date, 'YYYY-MM-DD') AS dep_start,
              (SELECT t.title FROM tour_version t WHERE t.package_id = coalesce(m.package_id, dep.package_id) ORDER BY (t.status = 'published') DESC, t.version_no DESC LIMIT 1) AS title,
              m.status = 'approved' AND NOT EXISTS (SELECT 1 FROM commission_margin n WHERE n.status = 'approved' AND n.decided_at > m.decided_at AND n.package_id IS NOT DISTINCT FROM m.package_id AND n.departure_id IS NOT DISTINCT FROM m.departure_id) AS current
         FROM commission_margin m JOIN app_user r ON r.id = m.requested_by LEFT JOIN app_user d ON d.id = m.decided_by LEFT JOIN departure dep ON dep.id = m.departure_id ORDER BY (m.status = 'proposed') DESC, m.requested_at DESC LIMIT 300`,
    );
    return rows.map((r) => ({
      id: r.id, scope: r.departure_id ? 'departure' : 'offer', label: r.departure_id ? `${r.title}, departing ${r.dep_start}` : r.title, costPerTraveller: Number(r.cost_per_traveller), costPerBooking: Number(r.cost_per_booking), percentBps: r.percent_bps,
      source: r.source, status: r.status, current: r.current, requestedBy: r.requested_name, requestedById: r.requested_by, requestedAt: r.requested_at.toISOString(), decidedBy: r.decided_name ?? null, decisionNote: r.decision_note,
    }));
  }

  /* ---------- Plans and versions ---------- */

  async createPlan(by: Principal, input: { name: string; config: PlanConfig; note: string }, meta: RequestMeta): Promise<{ id: string; versionId: string }> {
    return this.db.tx(async (c) => {
      const p = await c.query('INSERT INTO commission_plan (name, family, created_by) VALUES ($1, $2, $3) ON CONFLICT (lower(name)) DO NOTHING RETURNING id', [input.name, input.config.family, by.id]);
      if (!p.rows[0]) throw new ConflictException('A plan with that name exists. Open it and make a new version, or choose another name.');
      return { id: p.rows[0].id as string, versionId: await this.insertVersion(c, by, p.rows[0].id, 1, input, meta) };
    });
  }

  private async insertVersion(c: PoolClient, by: Principal, planId: string, no: number, input: { config: PlanConfig; note: string }, meta: RequestMeta): Promise<string> {
    const { rows } = await c.query(`INSERT INTO commission_plan_version (plan_id, version_no, config, config_hash, note, created_by) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`, [planId, no, JSON.stringify(input.config), configHash(input.config), input.note, by.id]);
    await audit(c, { actorType: 'user', actorId: by.id, action: 'commission.version_drafted', entityType: 'commission_plan_version', entityId: rows[0].id, requestId: meta.requestId, reason: input.note, details: { plan: planId, version: no } });
    return rows[0].id as string;
  }

  async newVersion(by: Principal, planId: string, input: { config: PlanConfig; note: string }, meta: RequestMeta): Promise<{ id: string; versionId: string }> {
    return this.db.tx(async (c) => {
      const p = (await c.query('SELECT * FROM commission_plan WHERE id = $1 FOR UPDATE', [planId])).rows[0];
      if (!p) throw new NotFoundException('Plan not found.');
      if (p.family !== input.config.family) throw new BadRequestException('A plan keeps its family. Make a new plan for another family.');
      const v = (await c.query(`SELECT max(version_no) AS n, bool_or(status IN ('draft', 'submitted')) AS open FROM commission_plan_version WHERE plan_id = $1`, [planId])).rows[0];
      if (v.open) throw new ConflictException('This plan already has a version being worked on. Finish that one first.');
      return { id: planId, versionId: await this.insertVersion(c, by, planId, v.n + 1, input, meta) };
    });
  }

  private async version(c: PoolClient, id: string): Promise<Record<string, any>> {
    const v = (await c.query('SELECT * FROM commission_plan_version WHERE id = $1 FOR UPDATE', [id])).rows[0];
    if (!v) throw new NotFoundException('Plan version not found.');
    return v;
  }

  async saveDraft(by: Principal, id: string, input: { config: PlanConfig; note: string }, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const v = await this.version(c, id);
      if (v.status !== 'draft') throw new ConflictException('Only a draft can be changed. Make a new version instead.');
      if (v.config.family !== input.config.family) throw new BadRequestException('A plan keeps its family. Make a new plan for another family.');
      await c.query('UPDATE commission_plan_version SET config = $2, config_hash = $3, note = $4, created_by = $5 WHERE id = $1', [id, JSON.stringify(input.config), configHash(input.config), input.note, by.id]);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'commission.version_changed', entityType: 'commission_plan_version', entityId: id, requestId: meta.requestId, reason: input.note, details: { hash: configHash(input.config) } });
    });
  }

  async submit(by: Principal, id: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const v = await this.version(c, id);
      if (v.status !== 'draft') throw new ConflictException('Only a draft can be submitted.');
      const seen = await c.query('SELECT 1 FROM commission_simulation WHERE config_hash = $1 LIMIT 1', [v.config_hash]);
      if (!seen.rowCount) throw new ConflictException('Run a preview of these exact settings first.');
      await c.query(`UPDATE commission_plan_version SET status = 'submitted', submitted_by = $2, submitted_at = now() WHERE id = $1`, [id, by.id]);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'commission.version_submitted', entityType: 'commission_plan_version', entityId: id, requestId: meta.requestId, details: { hash: v.config_hash } });
    });
  }

  async decideVersion(by: Principal, id: string, approve: boolean, note: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const v = await this.version(c, id);
      if (v.status !== 'submitted') throw new ConflictException('This version is not waiting for a decision.');
      if (v.created_by === by.id || v.submitted_by === by.id) throw new ForbiddenException('Someone else must approve a plan you wrote or submitted.');
      await c.query('UPDATE commission_plan_version SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4 WHERE id = $1', [id, approve ? 'approved' : 'rejected', by.id, note]);
      await audit(c, { actorType: 'user', actorId: by.id, action: approve ? 'commission.version_approved' : 'commission.version_rejected', entityType: 'commission_plan_version', entityId: id, requestId: meta.requestId, reason: note, details: { hash: v.config_hash } });
    });
  }

  async recordCounsel(by: Principal, id: string, input: { reference: string; reviewedOn: string }, meta: RequestMeta): Promise<void> {
    if (input.reviewedOn > todayIst()) throw new BadRequestException('The review date cannot be in the future.');
    await this.db.tx(async (c) => {
      const v = await this.version(c, id);
      if (!['submitted', 'approved'].includes(v.status)) throw new ConflictException('Record counsel’s review once the settings are submitted, so it covers the final text.');
      if (v.counsel_reference) throw new ConflictException('Counsel’s review is already recorded for this version.');
      if (v.created_by === by.id || v.submitted_by === by.id) throw new ForbiddenException('Someone else must record counsel’s review of a plan you wrote.');
      await c.query('UPDATE commission_plan_version SET counsel_reference = $2, counsel_reviewed_on = $3, counsel_recorded_by = $4, counsel_recorded_at = now() WHERE id = $1', [id, input.reference, input.reviewedOn, by.id]);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'commission.counsel_recorded', entityType: 'commission_plan_version', entityId: id, requestId: meta.requestId, reason: input.reference, details: { reviewedOn: input.reviewedOn, hash: v.config_hash } });
    });
  }

  async retire(by: Principal, id: string, reason: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      await c.query(COMMISSION_LOCK);
      const v = await this.version(c, id);
      if (v.status !== 'approved') throw new ConflictException('Only an approved version can be retired.');
      const used = await c.query(`SELECT 1 FROM commission_assignment WHERE version_id = $1 AND (status = 'proposed' OR (status = 'approved' AND (valid_to IS NULL OR valid_to > now()))) LIMIT 1`, [id]);
      if (used.rowCount) throw new ConflictException('This version is still assigned. End or replace its assignments first.');
      await c.query(`UPDATE commission_plan_version SET status = 'retired', retired_by = $2, retired_at = now() WHERE id = $1`, [id, by.id]);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'commission.version_retired', entityType: 'commission_plan_version', entityId: id, requestId: meta.requestId, reason });
    });
  }

  /* ---------- Assignments ---------- */

  async propose(by: Principal, input: { scope: AssignmentScope; target: string; versionId: string | null; startsOn: string; reason: string }, meta: RequestMeta): Promise<string> {
    if (input.startsOn && input.startsOn < todayIst()) throw new BadRequestException('An assignment cannot start in the past: bookings already made keep their plan.');
    return this.db.tx(async (c) => {
      const uuid = /^[0-9a-f-]{36}$/.test(input.target);
      if (input.scope === 'departure' && !(uuid && (await c.query('SELECT 1 FROM departure WHERE id = $1', [input.target])).rowCount)) throw new BadRequestException('Choose a departure.');
      if (input.scope === 'offer' && !(uuid && (await c.query('SELECT 1 FROM tour_package WHERE id = $1', [input.target])).rowCount)) throw new BadRequestException('Choose a tour.');
      if (input.scope === 'category' && !['domestic', 'international'].includes(input.target)) throw new BadRequestException('Choose domestic or international.');
      if (input.versionId && (await this.version(c, input.versionId)).status !== 'approved') throw new BadRequestException('Only an approved plan version can be assigned.');
      const { rows } = await c.query(
        `INSERT INTO commission_assignment (scope, departure_id, package_id, category, version_id, starts_on, reason, requested_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [input.scope, input.scope === 'departure' ? input.target : null, input.scope === 'offer' ? input.target : null, input.scope === 'category' ? input.target : null, input.versionId, input.startsOn || null, input.reason, by.id],
      );
      await audit(c, { actorType: 'user', actorId: by.id, action: 'commission.assignment_proposed', entityType: 'commission_assignment', entityId: rows[0].id, requestId: meta.requestId, reason: input.reason, details: { scope: input.scope, target: input.target, version: input.versionId, startsOn: input.startsOn } });
      return rows[0].id as string;
    });
  }

  async decideAssignment(by: Principal, id: string, approve: boolean, note: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      await c.query(COMMISSION_LOCK);
      const a = (await c.query('SELECT * FROM commission_assignment WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!a) throw new NotFoundException('Assignment not found.');
      if (a.status !== 'proposed') throw new ConflictException('This assignment is already decided.');
      if (a.requested_by === by.id) throw new ForbiddenException('Someone other than the person who asked must approve an assignment.');
      if (approve) {
        if (a.version_id) {
          const v = await this.version(c, a.version_id);
          if (v.status !== 'approved') throw new ConflictException('The plan version is no longer approved.');
          if (v.created_by === by.id || v.submitted_by === by.id) throw new ForbiddenException('Someone other than the plan’s author must put it live.');
          if (needsCounsel(PlanConfigSchema.parse(v.config)) && !v.counsel_reference) throw new ConflictException('This plan pays beyond the Member’s own sale. Record counsel’s review of this version first.');
        }
        const from = (await c.query(`SELECT greatest(now(), ($1::date)::timestamp AT TIME ZONE 'Asia/Kolkata') AS t`, [a.starts_on ? (await c.query(`SELECT to_char(starts_on, 'YYYY-MM-DD') AS d FROM commission_assignment WHERE id = $1`, [id])).rows[0].d : null])).rows[0].t;
        const same = await c.query(
          `SELECT id, valid_from >= $5 AS later FROM commission_assignment WHERE status = 'approved' AND scope = $1 AND departure_id IS NOT DISTINCT FROM $2 AND package_id IS NOT DISTINCT FROM $3 AND category IS NOT DISTINCT FROM $4
              AND (valid_to IS NULL OR valid_to > $5) AND valid_to IS DISTINCT FROM valid_from`,
          [a.scope, a.departure_id, a.package_id, a.category, from],
        );
        if (same.rows.some((r) => r.later)) throw new ConflictException('Another assignment is already planned here from a later date. End that one first, so the two do not overlap.');
        for (const r of same.rows) await c.query(`UPDATE commission_assignment SET valid_to = $2, ended_by = $3, end_reason = 'Replaced by a new assignment' WHERE id = $1`, [r.id, from, by.id]);
        await c.query(`UPDATE commission_assignment SET status = 'approved', valid_from = $2, decided_by = $3, decided_at = now(), decision_note = $4 WHERE id = $1`, [id, from, by.id, note]);
      } else await c.query(`UPDATE commission_assignment SET status = 'rejected', decided_by = $2, decided_at = now(), decision_note = $3 WHERE id = $1`, [id, by.id, note]);
      await audit(c, { actorType: 'user', actorId: by.id, action: approve ? 'commission.assignment_approved' : 'commission.assignment_rejected', entityType: 'commission_assignment', entityId: id, requestId: meta.requestId, reason: note, details: { scope: a.scope, version: a.version_id } });
    });
  }

  async endAssignment(by: Principal, id: string, reason: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      await c.query(COMMISSION_LOCK);
      const a = (await c.query(`SELECT *, valid_from <= now() AS started, valid_to IS NOT NULL AND (valid_to <= now() OR valid_to = valid_from) AS over FROM commission_assignment WHERE id = $1 FOR UPDATE`, [id])).rows[0];
      if (!a) throw new NotFoundException('Assignment not found.');
      if (a.status !== 'approved' || a.over) throw new ConflictException('This assignment is not in use.');
      if (!a.version_id && a.started) throw new ConflictException('Ending “No commission” would start paying here. Assign a plan instead, so two people agree to it.');
      await c.query(`UPDATE commission_assignment SET valid_to = CASE WHEN valid_from > now() THEN valid_from ELSE now() END, ended_by = $2, end_reason = $3 WHERE id = $1`, [id, by.id, reason]);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'commission.assignment_ended', entityType: 'commission_assignment', entityId: id, requestId: meta.requestId, reason });
    });
  }

  /* ---------- Costs ---------- */

  async proposeMargin(by: Principal, input: { scope: 'departure' | 'offer'; target: string; costPerTraveller: number; costPerBooking: number; percentBps: number; source: string }, meta: RequestMeta): Promise<string> {
    return this.db.tx(async (c) => {
      const dep = input.scope === 'departure';
      if (!(await c.query(`SELECT 1 FROM ${dep ? 'departure' : 'tour_package'} WHERE id = $1`, [input.target])).rowCount) throw new BadRequestException('Choose a tour or a departure.');
      const { rows } = await c.query(
        `INSERT INTO commission_margin (departure_id, package_id, cost_per_traveller, cost_per_booking, percent_bps, source, requested_by) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [dep ? input.target : null, dep ? null : input.target, input.costPerTraveller, input.costPerBooking, input.percentBps, input.source, by.id],
      );
      await audit(c, { actorType: 'user', actorId: by.id, action: 'commission.costs_proposed', entityType: 'commission_margin', entityId: rows[0].id, requestId: meta.requestId, reason: input.source, details: { scope: input.scope, target: input.target } });
      return rows[0].id as string;
    });
  }

  async decideMargin(by: Principal, id: string, approve: boolean, note: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const m = (await c.query('SELECT * FROM commission_margin WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!m) throw new NotFoundException('Costs not found.');
      if (m.status !== 'proposed') throw new ConflictException('These costs are already decided.');
      if (m.requested_by === by.id) throw new ForbiddenException('Someone other than the person who entered the costs must approve them.');
      await c.query('UPDATE commission_margin SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4 WHERE id = $1', [id, approve ? 'approved' : 'rejected', by.id, note]);
      await audit(c, { actorType: 'user', actorId: by.id, action: approve ? 'commission.costs_approved' : 'commission.costs_rejected', entityType: 'commission_margin', entityId: id, requestId: meta.requestId, reason: note });
    });
  }

  /* ---------- Previews ---------- */

  private async settingsOf(input: { versionId?: string; config?: PlanConfig }): Promise<{ config: PlanConfig; planId: string | null; versionId: string | null }> {
    if (input.config) return { config: input.config, planId: null, versionId: null };
    const v = (await this.db.pool.query('SELECT id, plan_id, config FROM commission_plan_version WHERE id = $1', [input.versionId])).rows[0];
    if (!v) throw new NotFoundException('Plan version not found.');
    return { config: PlanConfigSchema.parse(v.config), planId: v.plan_id, versionId: v.id };
  }

  async simulate(by: Principal, input: { versionId?: string; config?: PlanConfig; case?: Case; bookingReference?: string; afterRefund?: Left }): Promise<Simulation> {
    const { config, planId, versionId } = await this.settingsOf(input);
    let base: CalcInput;
    let names: Map<string, string>;
    if (input.case) {
      const k = input.case;
      base = { ...k, members: k.members.map((m, i) => ({ id: String(i), eligible: m.eligible, ownSales: m.ownSales, ...(m.eligible ? {} : { why: 'does not qualify' }) })), memberUsed: {}, planUsed: 0 };
      names = new Map(k.members.map((m, i) => [String(i), m.name]));
    } else {
      const b = (await this.db.pool.query(`SELECT b.id, (SELECT member_id FROM sale_attribution a WHERE a.booking_id = b.id ORDER BY version_no DESC LIMIT 1) AS seller FROM booking b WHERE b.reference = $1`, [input.bookingReference])).rows[0];
      if (!b) throw new NotFoundException('No booking has that reference.');
      const built = b.seller && (await this.onBooking(b.id, b.seller, config, planId));
      if (!b.seller) throw new BadRequestException('That booking is not credited to a Member, so no plan would pay anyone.');
      if (!built) throw new BadRequestException('That tour has no approved costs yet. Enter them under Costs, or describe a sale instead.');
      base = built;
      names = await memberNames(this.db.pool, base.members.map((m) => m.id));
    }
    const result = withNames(calculatePlan(config, base), names);
    const after: PlanResult | null = input.afterRefund ? withNames(calculatePlan(config, { ...base, ...input.afterRefund }), names) : null;
    const out: Simulation = { result, after, change: after ? after.total - result.total : null };
    await this.db.pool.query('INSERT INTO commission_simulation (version_id, config_hash, input, result, created_by) VALUES ($1, $2, $3, $4, $5)', [
      versionId, configHash(config), JSON.stringify({ booking: input.bookingReference ?? null, sale: base, afterRefund: input.afterRefund ?? null }), JSON.stringify(out), by.id,
    ]);
    return out;
  }

  private async onBooking(bookingId: string, seller: string, config: PlanConfig, planId: string | null): Promise<CalcInput | null> {
    const q = this.db.pool;
    const f = await gatherFacts(q, bookingId, seller, config, planId, await loadProgrammeSettings(q), todayIst().slice(0, 7));
    return f && inputFor(q, bookingId, f, (await totalsOf(q, bookingId)).value);
  }

  /**
   * The plan over every credited booking of the last N days, as if each were paid and travelled, and this plan the only one.
   * Each sale counts in the month its trip ends, in that order, so monthly limits and tiers build up as they would.
   */
  async replay(by: Principal, input: { versionId: string; days: number }): Promise<ReplayResult> {
    const { config, planId, versionId } = await this.settingsOf(input);
    const { rows } = await this.db.pool.query(
      `SELECT b.id, a.member_id, to_char(d.end_date, 'YYYY-MM') AS month FROM booking b JOIN departure d ON d.id = b.departure_id JOIN LATERAL (SELECT member_id, self_purchase FROM sale_attribution x WHERE x.booking_id = b.id ORDER BY version_no DESC LIMIT 1) a ON true
        WHERE a.member_id IS NOT NULL AND NOT a.self_purchase AND b.status IN ('pending_confirmation', 'confirmed') AND b.created_at >= now() - make_interval(days => $1) ORDER BY d.end_date, b.created_at, b.id LIMIT 1000`,
      [input.days],
    );
    const out: ReplayResult = { bookings: 0, withoutCosts: 0, saleValue: 0, contribution: 0, awards: 0, companyKeeps: 0, negative: 0, members: [] };
    const per = new Map<string, number>();
    const months = new Map<string, { plan: number; member: Record<string, number>; volume: Record<string, number> }>();
    for (const r of rows) {
      const real = await this.onBooking(r.id, r.member_id, config, planId);
      if (!real) {
        out.withoutCosts++;
        continue;
      }
      const used = months.get(r.month) ?? { plan: 0, member: {}, volume: {} };
      months.set(r.month, used);
      const i: CalcInput = { ...real, planUsed: used.plan, memberUsed: { ...used.member }, volumeBefore: used.volume[r.member_id] ?? 0 };
      const res = calculatePlan(config, i);
      used.plan += res.total;
      used.volume[r.member_id] = i.volumeBefore + Math.max(0, i.contribution);
      for (const l of res.lines) if (l.paid) used.member[l.memberId!] = (used.member[l.memberId!] ?? 0) + l.paid;
      out.bookings++;
      out.saleValue += i.saleValue;
      out.contribution += i.contribution;
      out.awards += res.total;
      out.companyKeeps += res.companyKeeps;
      if (i.contribution <= 0) out.negative++;
      for (const l of res.lines) if (l.paid) per.set(l.memberId!, (per.get(l.memberId!) ?? 0) + l.paid);
    }
    const who = await this.db.pool.query('SELECT id, display_name, member_code FROM app_user WHERE id = ANY($1)', [[...per.keys()]]);
    out.members = [...per].map(([id, amount]) => ({ name: who.rows.find((w) => w.id === id)?.display_name ?? 'Member', memberId: who.rows.find((w) => w.id === id)?.member_code ?? null, amount })).sort((a, b) => b.amount - a.amount);
    await this.db.pool.query('INSERT INTO commission_simulation (version_id, config_hash, input, result, created_by) VALUES ($1, $2, $3, $4, $5)', [versionId, configHash(config), JSON.stringify({ replayDays: input.days }), JSON.stringify(out), by.id]);
    return out;
  }
}
