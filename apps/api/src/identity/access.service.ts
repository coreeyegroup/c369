/**
 * Permission sets and access assignments (DEC-15).
 * - Custom sets are versioned: a submitted version is published only when a different person approves it; the
 *   previous version is then superseded. Built-in sets (one per staff role) are fixed by migrations.
 * - A custom set reaches a person through an assignment: requested with a reason and an optional last day, approved by
 *   someone who is neither the requester nor the receiver.
 * - Separation of duties: a set may not contain a conflicting pair; nobody may end up holding one (checked at request,
 *   approval and publication).
 * - Sets that include access.* or system.* permissions (power over access itself) need a Developer to approve them and
 *   to approve giving them, so an office admin cannot widen their own reach through a colleague.
 * Must never: let anyone approve their own request or version, or publish a set that gives a conflicting pair.
 * Consumers: AccessController.
 */
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { TOP_ROLES, conflictsIn, type Assignment, type EffectiveAccess, type PermissionSet } from '@c369/contracts';
import { audit } from '../common/audit';
import { DatabaseService } from '../db/database.service';
import { EFFECTIVE_SQL, IdentityService, checkNoConflict, lockPerson, type Principal, type RequestMeta } from './identity.service';

const isPowerOverAccess = (perms: string[]) => perms.some((p) => p.startsWith('access.') || p.startsWith('system.'));

const slug = (name: string) =>
  `custom_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'set'}`;

@Injectable()
export class AccessService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(IdentityService) private readonly identity: IdentityService,
  ) {}

  async sets(): Promise<PermissionSet[]> {
    const { rows } = await this.db.pool.query(
      `SELECT s.id, s.code, s.name, s.description, s.built_in, s.role_code,
              pv.version_no AS published_no,
              coalesce((SELECT array_agg(g.permission_code ORDER BY g.permission_code) FROM permission_set_grant g WHERE g.version_id = pv.id), '{}') AS permissions,
              ov.id AS open_id, ov.version_no AS open_no, ov.note AS open_note, ov.submitted_by::text AS open_by,
              coalesce((SELECT array_agg(g.permission_code ORDER BY g.permission_code) FROM permission_set_grant g WHERE g.version_id = ov.id), '{}') AS open_permissions
         FROM permission_set s
         LEFT JOIN permission_set_version pv ON pv.set_id = s.id AND pv.status = 'published'
         LEFT JOIN permission_set_version ov ON ov.set_id = s.id AND ov.status = 'submitted'
        WHERE s.status = 'active'
        ORDER BY s.built_in DESC, s.name`,
    );
    return rows.map((r) => ({
      id: r.id, code: r.code, name: r.name, description: r.description, builtIn: r.built_in, roleCode: r.role_code,
      permissions: r.permissions, publishedVersion: r.published_no,
      pending: r.open_id ? { versionId: r.open_id, versionNo: r.open_no, status: 'submitted' as const, permissions: r.open_permissions, submittedBy: r.open_by, note: r.open_note } : null,
    }));
  }

  /** A new custom set, submitted for approval as version 1. */
  async createSet(by: Principal, input: { name: string; description: string; permissions: string[]; note: string }, meta: RequestMeta): Promise<PermissionSet> {
    const perms = [...new Set(input.permissions)];
    AccessService.refuseConflictingSet(perms);
    const id = await this.db.tx(async (c) => {
      const taken = await c.query('SELECT 1 FROM permission_set WHERE lower(name) = lower($1) OR code = $2', [input.name, slug(input.name)]);
      if (taken.rowCount) throw new ConflictException('A permission set with this name already exists.');
      const { rows } = await c.query('INSERT INTO permission_set (code, name, description, created_by) VALUES ($1, $2, $3, $4) RETURNING id', [slug(input.name), input.name, input.description, by.id]);
      await this.addVersion(c, rows[0].id, 1, perms, input.note, by);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'access.set_submitted', entityType: 'permission_set', entityId: rows[0].id, requestId: meta.requestId, reason: input.note, details: { version: 1, permissions: perms } });
      return rows[0].id as string;
    });
    return (await this.sets()).find((s) => s.id === id)!;
  }

  /** A changed version of a custom set, submitted for approval; the published one stays in force until then. */
  async reviseSet(by: Principal, setId: string, permissions: string[], note: string, meta: RequestMeta): Promise<PermissionSet> {
    const perms = [...new Set(permissions)];
    AccessService.refuseConflictingSet(perms);
    await this.db.tx(async (c) => {
      const { rows } = await c.query('SELECT built_in, status FROM permission_set WHERE id = $1 FOR UPDATE', [setId]);
      if (!rows[0] || rows[0].status !== 'active') throw new NotFoundException('Permission set not found.');
      if (rows[0].built_in) throw new ForbiddenException('Built-in sets come with the software. Make a custom set instead (copy it and change it).');
      const open = await c.query(`SELECT 1 FROM permission_set_version WHERE set_id = $1 AND status = 'submitted'`, [setId]);
      if (open.rowCount) throw new ConflictException('A change to this set is already waiting for approval.');
      const next = await c.query('SELECT coalesce(max(version_no), 0) + 1 AS n FROM permission_set_version WHERE set_id = $1', [setId]);
      await this.addVersion(c, setId, next.rows[0].n, perms, note, by);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'access.set_submitted', entityType: 'permission_set', entityId: setId, requestId: meta.requestId, reason: note, details: { version: next.rows[0].n, permissions: perms } });
    });
    return (await this.sets()).find((s) => s.id === setId)!;
  }

  private async addVersion(c: PoolClient, setId: string, no: number, perms: string[], note: string, by: Principal): Promise<void> {
    const { rows } = await c.query(`INSERT INTO permission_set_version (set_id, version_no, status, note, submitted_by) VALUES ($1, $2, 'submitted', $3, $4) RETURNING id`, [setId, no, note, by.id]);
    for (const p of perms) await c.query('INSERT INTO permission_set_grant (version_id, permission_code) VALUES ($1, $2)', [rows[0].id, p]);
  }

  /** Approve (publish) or reject a submitted version. Never your own; sets with power over access need a Developer. */
  async decideVersion(by: Principal, setId: string, versionId: string, approve: boolean, note: string, meta: RequestMeta): Promise<PermissionSet> {
    await this.db.tx(async (c) => {
      // Lock the version row first (FOR UPDATE cannot sit beside GROUP BY), then read its permissions.
      const { rows } = await c.query(
        `SELECT submitted_by::text, status FROM permission_set_version WHERE id = $1 AND set_id = $2 FOR UPDATE`,
        [versionId, setId],
      );
      const grants = await c.query(`SELECT permission_code FROM permission_set_grant WHERE version_id = $1`, [versionId]);
      if (rows[0]) rows[0].perms = grants.rows.map((r) => r.permission_code as string);
      const v = rows[0];
      if (!v || v.status !== 'submitted') throw new NotFoundException('No change waiting for approval.');
      if (v.submitted_by === by.id) throw new ForbiddenException('Someone else must approve a set you submitted.');
      if (approve && isPowerOverAccess(v.perms) && !by.roles.includes('developer')) {
        throw new ForbiddenException('This set includes power over accounts or access; a Developer must approve it.');
      }
      if (approve) {
        // A new version changes every holder's access at once, so the rules for giving access apply to each holder:
        // not the approver themselves, a Developer for Admin/Developer holders, and no conflicting pair. The set row
        // lock stops a concurrent approval of this set for a new person; holders are locked in a fixed order.
        await c.query('SELECT 1 FROM permission_set WHERE id = $1 FOR UPDATE', [setId]);
        const holders = await c.query(
          `SELECT a.user_id::text, EXISTS (SELECT 1 FROM user_role r WHERE r.user_id = a.user_id AND r.role_code = ANY($2)) AS top
             FROM access_assignment a WHERE a.set_id = $1 AND a.status = 'active' AND (a.valid_to IS NULL OR a.valid_to > now()) ORDER BY a.user_id`,
          [setId, TOP_ROLES],
        );
        for (const h of holders.rows) {
          if (h.user_id === by.id) throw new ForbiddenException('You hold this set: someone else must approve changes to it.');
          if (h.top && !by.roles.includes('developer')) throw new ForbiddenException('An Admin or Developer holds this set: a Developer must approve changes to it.');
          await lockPerson(c, h.user_id);
          const others = await c.query(
            `SELECT code FROM (${EFFECTIVE_SQL}) e WHERE source <> (SELECT name FROM permission_set WHERE id = $2)`,
            [h.user_id, setId],
          );
          const found = conflictsIn([...others.rows.map((r) => r.code), ...v.perms]);
          if (found.length) throw new ConflictException(`Separation of duties: someone who holds this set would be able to do both "${found[0].why}".`);
        }
        await c.query(`UPDATE permission_set_version SET status = 'superseded' WHERE set_id = $1 AND status = 'published'`, [setId]);
      }
      await c.query(
        `UPDATE permission_set_version SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4 WHERE id = $1`,
        [versionId, approve ? 'published' : 'rejected', by.id, note],
      );
      await audit(c, { actorType: 'user', actorId: by.id, action: approve ? 'access.set_published' : 'access.set_rejected', entityType: 'permission_set', entityId: setId, requestId: meta.requestId, reason: note, details: { versionId } });
    });
    return (await this.sets()).find((s) => s.id === setId)!;
  }

  private static refuseConflictingSet(perms: string[]): void {
    const found = conflictsIn(perms);
    if (found.length) throw new BadRequestException(`Separation of duties: one set cannot include both sides of "${found[0].why}". Make two sets for two people.`);
  }

  async assignments(status?: string): Promise<Assignment[]> {
    const { rows } = await this.db.pool.query(
      `SELECT a.id, a.user_id, coalesce(u.email, u.username, u.mobile) AS user_label, a.set_id, s.name AS set_name, a.scope,
              a.valid_from, a.valid_to, a.reason, a.requested_by::text, a.decided_by::text,
              CASE WHEN a.status = 'active' AND a.valid_to IS NOT NULL AND a.valid_to <= now() THEN 'expired' ELSE a.status END AS status
         FROM access_assignment a JOIN app_user u ON u.id = a.user_id JOIN permission_set s ON s.id = a.set_id
        ORDER BY a.requested_at DESC LIMIT 500`,
    );
    const all = rows.map((r) => ({
      id: r.id, userId: r.user_id, userLabel: r.user_label, setId: r.set_id, setName: r.set_name, scope: r.scope,
      validFrom: r.valid_from.toISOString(), validTo: r.valid_to?.toISOString() ?? null, status: r.status, reason: r.reason,
      requestedBy: r.requested_by, decidedBy: r.decided_by,
    }));
    return status ? all.filter((a) => a.status === status) : all;
  }

  /** Ask for a custom set to be given to a person (by Member ID, mobile, email or user ID). */
  async request(by: Principal, input: { login: string; setId: string; validTo?: string; reason: string }, meta: RequestMeta): Promise<Assignment> {
    const target = await this.identity.accountByLogin(input.login);
    if (!target) throw new NotFoundException('No account with that Member ID, mobile, email or user ID.');
    const id = await this.db.tx(async (c) => {
      const s = await c.query(`SELECT s.built_in, s.status, (SELECT id FROM permission_set_version WHERE set_id = s.id AND status = 'published') AS published FROM permission_set s WHERE s.id = $1`, [input.setId]);
      if (!s.rows[0] || s.rows[0].status !== 'active') throw new NotFoundException('Permission set not found.');
      if (s.rows[0].built_in) throw new BadRequestException('Built-in sets come with roles: give the role instead.');
      if (!s.rows[0].published) throw new BadRequestException('This set has no approved version yet.');
      if (input.validTo && new Date(`${input.validTo}T23:59:59+05:30`).getTime() <= Date.now()) throw new BadRequestException('The last day must be today or later.');
      await checkNoConflict(c, target.id, 'SELECT permission_code FROM permission_set_grant WHERE version_id = $2', [s.rows[0].published]);
      // Close requests and access whose last day has passed, so a new period of cover can be requested.
      await c.query(`UPDATE access_assignment SET status = 'expired' WHERE user_id = $1 AND set_id = $2 AND status IN ('pending', 'active') AND valid_to <= now()`, [target.id, input.setId]);
      const dup = await c.query(`SELECT 1 FROM access_assignment WHERE user_id = $1 AND set_id = $2 AND status IN ('pending', 'active')`, [target.id, input.setId]);
      if (dup.rowCount) throw new ConflictException('This person already has, or is waiting for, this set.');
      const { rows } = await c.query(
        `INSERT INTO access_assignment (user_id, set_id, valid_to, status, reason, requested_by)
         VALUES ($1, $2, CASE WHEN $3::date IS NULL THEN NULL ELSE ($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata' END, 'pending', $4, $5) RETURNING id`,
        [target.id, input.setId, input.validTo ?? null, input.reason, by.id],
      );
      await audit(c, { actorType: 'user', actorId: by.id, action: 'access.assignment_requested', entityType: 'app_user', entityId: target.id, requestId: meta.requestId, reason: input.reason, details: { setId: input.setId, validTo: input.validTo ?? null } });
      return rows[0].id as string;
    });
    return (await this.assignments()).find((a) => a.id === id)!;
  }

  /** Approve or reject a request. Never by the requester or the receiver; re-checks conflicts and the Developer rule. */
  async decideAssignment(by: Principal, id: string, approve: boolean, note: string, meta: RequestMeta): Promise<Assignment> {
    await this.db.tx(async (c) => {
      const { rows } = await c.query(`SELECT user_id::text, set_id, requested_by::text, status, valid_to <= now() AS lapsed FROM access_assignment WHERE id = $1 FOR UPDATE`, [id]);
      const a = rows[0];
      if (!a || a.status !== 'pending') throw new NotFoundException('No request waiting for a decision.');
      if (approve && a.lapsed) throw new BadRequestException('The last day of this request has passed. Ask again with a new last day.');
      // Hold the set so a new version cannot be published between reading its permissions and activating.
      if (approve) await c.query('SELECT 1 FROM permission_set WHERE id = $1 FOR SHARE', [a.set_id]);
      if (a.requested_by === by.id) throw new ForbiddenException('Someone else must approve a request you made.');
      if (a.user_id === by.id) throw new ForbiddenException('Nobody approves their own access.');
      if (approve) {
        const perms = await c.query(
          `SELECT g.permission_code FROM permission_set_version v JOIN permission_set_grant g ON g.version_id = v.id WHERE v.set_id = $1 AND v.status = 'published'`,
          [a.set_id],
        );
        const codes = perms.rows.map((r) => r.permission_code as string);
        if (!codes.length) throw new BadRequestException('This set has no approved version.');
        const top = await c.query('SELECT 1 FROM user_role WHERE user_id = $1 AND role_code = ANY($2)', [a.user_id, TOP_ROLES]);
        if ((isPowerOverAccess(codes) || top.rowCount) && !by.roles.includes('developer')) {
          throw new ForbiddenException('Giving power over accounts or access, or changing an Admin or Developer, needs a Developer to approve.');
        }
        await checkNoConflict(c, a.user_id, `SELECT g.permission_code FROM permission_set_version v JOIN permission_set_grant g ON g.version_id = v.id WHERE v.set_id = $2 AND v.status = 'published'`, [a.set_id]);
      }
      await c.query(
        `UPDATE access_assignment SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4, valid_from = CASE WHEN $2 = 'active' THEN now() ELSE valid_from END WHERE id = $1`,
        [id, approve ? 'active' : 'rejected', by.id, note],
      );
      await audit(c, { actorType: 'user', actorId: by.id, action: approve ? 'access.assignment_approved' : 'access.assignment_rejected', entityType: 'app_user', entityId: a.user_id, requestId: meta.requestId, reason: note, details: { assignmentId: id, setId: a.set_id } });
    });
    return (await this.assignments()).find((a) => a.id === id)!;
  }

  async revoke(by: Principal, id: string, reason: string, meta: RequestMeta): Promise<Assignment> {
    await this.db.tx(async (c) => {
      const { rows } = await c.query(`SELECT user_id::text, status FROM access_assignment WHERE id = $1 FOR UPDATE`, [id]);
      if (!rows[0] || !['active', 'pending'].includes(rows[0].status)) throw new NotFoundException('Nothing active to remove.');
      const top = await c.query('SELECT 1 FROM user_role WHERE user_id = $1 AND role_code = ANY($2)', [rows[0].user_id, TOP_ROLES]);
      if (top.rowCount && !by.roles.includes('developer')) throw new ForbiddenException('Only a Developer can change an Admin or Developer account.');
      await c.query(`UPDATE access_assignment SET status = 'revoked', revoked_by = $2, revoked_at = now() WHERE id = $1`, [id, by.id]);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'access.assignment_revoked', entityType: 'app_user', entityId: rows[0].user_id, requestId: meta.requestId, reason, details: { assignmentId: id } });
    });
    return (await this.assignments()).find((a) => a.id === id)!;
  }

  /** What one person can do right now, and which set gives each permission. */
  async effective(userId: string): Promise<EffectiveAccess> {
    if (!(await this.identity.account(userId))) throw new NotFoundException('Account not found.');
    const { rows } = await this.db.pool.query(`SELECT code, array_agg(DISTINCT source ORDER BY source) AS sources FROM (${EFFECTIVE_SQL}) e GROUP BY code ORDER BY code`, [userId]);
    return { userId, permissions: rows.map((r) => ({ code: r.code, sources: r.sources })) };
  }
}
