/**
 * Permission sets and access assignments (DEC-15).
 * - Custom sets are versioned: a submitted version is published only when a different person approves it; the
 *   previous version is then superseded. Built-in sets (one per staff role) are fixed by migrations.
 * - A custom set reaches a person through an assignment: requested with a reason and an optional last day, approved by
 *   someone who is neither the requester nor the receiver.
 * - Separation of duties: a set may not contain a conflicting pair; nobody may end up holding one (checked at request,
 *   approval and publication).
 * - Sets that include access.* or system.* permissions (power over access itself) need a Developer or the Owner to
 *   approve them and to approve giving them, so an office admin cannot widen their own reach through a colleague.
 * - Options (DEC-16), each a setting in access_setting: scopes, amount limits per permission, the Owner above an
 *   amount, eligible mode with activation (two-step code + reason, limited hours), two-step sign-in required for
 *   listed permissions. Settings changes need system.settings.configure and are audited with before and after.
 * Must never: let anyone approve their own request or version, or publish a set that gives a conflicting pair.
 * Consumers: AccessController.
 */
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { ACCESS_APPROVER_ROLES, ACCESS_SETTING_SCHEMAS, MONEY_PERMISSIONS, TOP_ROLES, conflictsIn, type AccessSettingKey, type AccessSettings, type Assignment, type EffectiveAccess, type PermissionSet } from '@c369/contracts';
import { audit } from '../common/audit';
import { DatabaseService } from '../db/database.service';
import { EFFECTIVE_SQL, IdentityService, checkNoConflict, lockPerson, type Principal, type RequestMeta } from './identity.service';
import { amountAllowed, loadSettings } from './policy';

const isPowerOverAccess = (perms: string[]) => perms.some((p) => p.startsWith('access.') || p.startsWith('system.'));
/** Developer or Owner: may approve power over access, and access for Admin, Developer or Owner holders. */
const isAccessApprover = (p: Principal) => p.roles.some((r) => (ACCESS_APPROVER_ROLES as readonly string[]).includes(r));
const limitsOf = (rows: { code: string; paise: string | null }[]) => Object.fromEntries(rows.filter((r) => r.paise !== null).map((r) => [r.code, Number(r.paise)]));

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
              coalesce((SELECT json_agg(json_build_object('code', g.permission_code, 'paise', g.max_amount_paise::text)) FROM permission_set_grant g WHERE g.version_id = pv.id), '[]') AS limits,
              coalesce((SELECT json_agg(json_build_object('code', g.permission_code, 'paise', g.max_amount_paise::text)) FROM permission_set_grant g WHERE g.version_id = ov.id), '[]') AS open_limits,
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
      permissions: r.permissions, limits: limitsOf(r.limits), publishedVersion: r.published_no,
      pending: r.open_id ? { versionId: r.open_id, versionNo: r.open_no, status: 'submitted' as const, permissions: r.open_permissions, limits: limitsOf(r.open_limits), submittedBy: r.open_by, note: r.open_note } : null,
    }));
  }

  /** A new custom set, submitted for approval as version 1. */
  async createSet(by: Principal, input: { name: string; description: string; permissions: string[]; note: string; limits?: Record<string, number> }, meta: RequestMeta): Promise<PermissionSet> {
    const perms = [...new Set(input.permissions)];
    AccessService.refuseConflictingSet(perms);
    const limits = AccessService.checkLimits(perms, input.limits ?? {});
    const id = await this.db.tx(async (c) => {
      const taken = await c.query('SELECT 1 FROM permission_set WHERE lower(name) = lower($1) OR code = $2', [input.name, slug(input.name)]);
      if (taken.rowCount) throw new ConflictException('A permission set with this name already exists.');
      const { rows } = await c.query('INSERT INTO permission_set (code, name, description, created_by) VALUES ($1, $2, $3, $4) RETURNING id', [slug(input.name), input.name, input.description, by.id]);
      await this.addVersion(c, rows[0].id, 1, perms, limits, input.note, by);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'access.set_submitted', entityType: 'permission_set', entityId: rows[0].id, requestId: meta.requestId, reason: input.note, details: { version: 1, permissions: perms, limits } });
      return rows[0].id as string;
    });
    return (await this.sets()).find((s) => s.id === id)!;
  }

  /** A changed version of a custom set, submitted for approval; the published one stays in force until then. */
  async reviseSet(by: Principal, setId: string, permissions: string[], note: string, meta: RequestMeta, limitsIn: Record<string, number> = {}): Promise<PermissionSet> {
    const perms = [...new Set(permissions)];
    AccessService.refuseConflictingSet(perms);
    const limits = AccessService.checkLimits(perms, limitsIn);
    await this.db.tx(async (c) => {
      const { rows } = await c.query('SELECT built_in, status FROM permission_set WHERE id = $1 FOR UPDATE', [setId]);
      if (!rows[0] || rows[0].status !== 'active') throw new NotFoundException('Permission set not found.');
      if (rows[0].built_in) throw new ForbiddenException('Built-in sets come with the software. Make a custom set instead (copy it and change it).');
      const open = await c.query(`SELECT 1 FROM permission_set_version WHERE set_id = $1 AND status = 'submitted'`, [setId]);
      if (open.rowCount) throw new ConflictException('A change to this set is already waiting for approval.');
      const next = await c.query('SELECT coalesce(max(version_no), 0) + 1 AS n FROM permission_set_version WHERE set_id = $1', [setId]);
      await this.addVersion(c, setId, next.rows[0].n, perms, limits, note, by);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'access.set_submitted', entityType: 'permission_set', entityId: setId, requestId: meta.requestId, reason: note, details: { version: next.rows[0].n, permissions: perms, limits } });
    });
    return (await this.sets()).find((s) => s.id === setId)!;
  }

  private async addVersion(c: PoolClient, setId: string, no: number, perms: string[], limits: Record<string, number>, note: string, by: Principal): Promise<void> {
    const { rows } = await c.query(`INSERT INTO permission_set_version (set_id, version_no, status, note, submitted_by) VALUES ($1, $2, 'submitted', $3, $4) RETURNING id`, [setId, no, note, by.id]);
    for (const p of perms) await c.query('INSERT INTO permission_set_grant (version_id, permission_code, max_amount_paise) VALUES ($1, $2, $3)', [rows[0].id, p, limits[p] ?? null]);
  }

  /** Limits only on money permissions that are in the set. */
  private static checkLimits(perms: string[], limits: Record<string, number>): Record<string, number> {
    for (const code of Object.keys(limits)) {
      if (!perms.includes(code)) throw new BadRequestException(`A limit was given for "${code}", which is not in the set.`);
      if (!(MONEY_PERMISSIONS as readonly string[]).includes(code)) throw new BadRequestException(`"${code}" does not move money, so it cannot carry an amount limit.`);
    }
    return limits;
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
      if (approve && isPowerOverAccess(v.perms) && !isAccessApprover(by)) {
        throw new ForbiddenException('This set includes power over accounts or access; a Developer or the Owner must approve it.');
      }
      if (approve) {
        // A new version changes every holder's access at once, so the rules for giving access apply to each holder:
        // not the approver themselves, a Developer for Admin/Developer holders, and no conflicting pair. The set row
        // lock stops a concurrent approval of this set for a new person; holders are locked in a fixed order.
        await c.query('SELECT 1 FROM permission_set WHERE id = $1 FOR UPDATE', [setId]);
        const holders = await c.query(
          `SELECT a.user_id::text, EXISTS (SELECT 1 FROM user_role r WHERE r.user_id = a.user_id AND r.role_code = ANY($2)) AS top
             FROM access_assignment a WHERE a.set_id = $1 AND a.status IN ('active', 'conditional') AND (a.valid_to IS NULL OR a.valid_to > now()) ORDER BY a.user_id`,
          [setId, TOP_ROLES],
        );
        for (const h of holders.rows) {
          if (h.user_id === by.id) throw new ForbiddenException('You hold this set: someone else must approve changes to it.');
          if (h.top && !isAccessApprover(by)) throw new ForbiddenException('An Admin, Developer or Owner holds this set: a Developer or the Owner must approve changes to it.');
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
      `SELECT a.id, a.user_id, coalesce(u.email, u.username, u.mobile) AS user_label, a.set_id, s.name AS set_name, a.scope, a.scope_ref, a.mode,
              a.valid_from, a.valid_to, a.reason, a.requested_by::text, a.decided_by::text,
              CASE WHEN a.status IN ('active', 'conditional') AND a.valid_to IS NOT NULL AND a.valid_to <= now() THEN 'expired' WHEN a.status = 'conditional' THEN 'active' ELSE a.status END AS status
         FROM access_assignment a JOIN app_user u ON u.id = a.user_id JOIN permission_set s ON s.id = a.set_id
        ORDER BY a.requested_at DESC LIMIT 500`,
    );
    const all = rows.map((r) => ({
      id: r.id, userId: r.user_id, userLabel: r.user_label, setId: r.set_id, setName: r.set_name, scope: r.scope, scopeRef: r.scope_ref, mode: r.mode,
      validFrom: r.valid_from.toISOString(), validTo: r.valid_to?.toISOString() ?? null, status: r.status, reason: r.reason,
      requestedBy: r.requested_by, decidedBy: r.decided_by,
    }));
    return status ? all.filter((a) => a.status === status) : all;
  }

  /** Ask for a custom set to be given to a person (by Member ID, mobile, email or user ID). */
  async request(
    by: Principal,
    input: { login: string; setId: string; validTo?: string; reason: string; scope?: 'all' | 'region' | 'branch' | 'own'; scopeRef?: string; mode?: 'always' | 'eligible' },
    meta: RequestMeta,
  ): Promise<Assignment> {
    const target = await this.identity.accountByLogin(input.login);
    if (!target) throw new NotFoundException('No account with that Member ID, mobile, email or user ID.');
    const scope = input.scope ?? 'all';
    const settings = await loadSettings(this.db.pool);
    if (!settings.scope_levels.includes(scope)) throw new BadRequestException(`The "${scope}" scope is switched off in the access settings.`);
    const needsRef = scope === 'region' || scope === 'branch';
    if (needsRef !== Boolean(input.scopeRef)) throw new BadRequestException(needsRef ? `Name the ${scope}.` : 'Only region and branch scopes take a name.');
    const id = await this.db.tx(async (c) => {
      const s = await c.query(`SELECT s.built_in, s.status, (SELECT id FROM permission_set_version WHERE set_id = s.id AND status = 'published') AS published FROM permission_set s WHERE s.id = $1`, [input.setId]);
      if (!s.rows[0] || s.rows[0].status !== 'active') throw new NotFoundException('Permission set not found.');
      if (s.rows[0].built_in) throw new BadRequestException('Built-in sets come with roles: give the role instead.');
      if (!s.rows[0].published) throw new BadRequestException('This set has no approved version yet.');
      if (input.validTo && new Date(`${input.validTo}T23:59:59+05:30`).getTime() <= Date.now()) throw new BadRequestException('The last day must be today or later.');
      await checkNoConflict(c, target.id, 'SELECT permission_code FROM permission_set_grant WHERE version_id = $2', [s.rows[0].published]);
      // Close requests and access whose last day has passed, so a new period of cover can be requested.
      await c.query(`UPDATE access_assignment SET status = 'expired' WHERE user_id = $1 AND set_id = $2 AND status IN ('pending', 'active', 'conditional') AND valid_to <= now()`, [target.id, input.setId]);
      const dup = await c.query(`SELECT 1 FROM access_assignment WHERE user_id = $1 AND set_id = $2 AND status IN ('pending', 'active', 'conditional')`, [target.id, input.setId]);
      if (dup.rowCount) throw new ConflictException('This person already has, or is waiting for, this set.');
      const { rows } = await c.query(
        `INSERT INTO access_assignment (user_id, set_id, valid_to, status, reason, requested_by, scope, scope_ref, mode)
         VALUES ($1, $2, CASE WHEN $3::date IS NULL THEN NULL ELSE ($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata' END, 'pending', $4, $5, $6, $7, $8) RETURNING id`,
        [target.id, input.setId, input.validTo ?? null, input.reason, by.id, scope, needsRef ? input.scopeRef : null, input.mode ?? 'always'],
      );
      await audit(c, { actorType: 'user', actorId: by.id, action: 'access.assignment_requested', entityType: 'app_user', entityId: target.id, requestId: meta.requestId, reason: input.reason, details: { setId: input.setId, validTo: input.validTo ?? null, scope, scopeRef: input.scopeRef ?? null, mode: input.mode ?? 'always' } });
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
        if ((isPowerOverAccess(codes) || top.rowCount) && !isAccessApprover(by)) {
          throw new ForbiddenException('Giving power over accounts or access, or changing an Admin, Developer or Owner, needs a Developer or the Owner to approve.');
        }
        await checkNoConflict(c, a.user_id, `SELECT g.permission_code FROM permission_set_version v JOIN permission_set_grant g ON g.version_id = v.id WHERE v.set_id = $2 AND v.status = 'published'`, [a.set_id]);
      }
      await c.query(
        // Eligible or narrower-than-all access is stored as 'conditional' so an older release never reads it as active.
        `UPDATE access_assignment SET status = CASE WHEN $2 AND (mode <> 'always' OR scope <> 'all') THEN 'conditional' WHEN $2 THEN 'active' ELSE 'rejected' END,
                decided_by = $3, decided_at = now(), decision_note = $4, valid_from = CASE WHEN $2 THEN now() ELSE valid_from END WHERE id = $1`,
        [id, approve, by.id, note],
      );
      await audit(c, { actorType: 'user', actorId: by.id, action: approve ? 'access.assignment_approved' : 'access.assignment_rejected', entityType: 'app_user', entityId: a.user_id, requestId: meta.requestId, reason: note, details: { assignmentId: id, setId: a.set_id } });
    });
    return (await this.assignments()).find((a) => a.id === id)!;
  }

  async revoke(by: Principal, id: string, reason: string, meta: RequestMeta): Promise<Assignment> {
    await this.db.tx(async (c) => {
      const { rows } = await c.query(`SELECT user_id::text, status FROM access_assignment WHERE id = $1 FOR UPDATE`, [id]);
      if (!rows[0] || !['active', 'conditional', 'pending'].includes(rows[0].status)) throw new NotFoundException('Nothing active to remove.');
      const top = await c.query('SELECT 1 FROM user_role WHERE user_id = $1 AND role_code = ANY($2)', [rows[0].user_id, TOP_ROLES]);
      if (top.rowCount && !isAccessApprover(by)) throw new ForbiddenException('Only a Developer or the Owner can change access of an Admin, Developer or Owner.');
      await c.query(`UPDATE access_assignment SET status = 'revoked', revoked_by = $2, revoked_at = now() WHERE id = $1`, [id, by.id]);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'access.assignment_revoked', entityType: 'app_user', entityId: rows[0].user_id, requestId: meta.requestId, reason, details: { assignmentId: id } });
    });
    return (await this.assignments()).find((a) => a.id === id)!;
  }

  /** What one person holds, where from, which records it covers, and whether it is usable now (and why not). */
  async effective(userId: string): Promise<EffectiveAccess> {
    if (!(await this.identity.account(userId))) throw new NotFoundException('Account not found.');
    const a = await this.identity.accessFor(userId);
    const why = new Map(a.withheld.map((w) => [w.code, w.why]));
    const codes = [...new Set(a.rows.map((r) => r.code))].sort();
    return {
      userId,
      activeUntil: a.activeUntil?.toISOString() ?? null,
      permissions: codes.map((code) => ({
        code,
        sources: [...new Set(a.rows.filter((r) => r.code === code).map((r) => r.source))].sort(),
        scopes: a.scopes[code] ?? [...new Set(a.rows.filter((r) => r.code === code).map((r) => (r.scope_ref ? `${r.scope}:${r.scope_ref}` : r.scope)))].sort(),
        usable: !why.has(code),
        why: why.get(code) ?? null,
      })),
    };
  }

  /** Whether a person may act on this amount with this permission now (set limits, the Owner threshold). */
  async checkAmount(userId: string, code: string, amountPaise: number): Promise<{ allowed: boolean; reason?: string }> {
    const a = await this.identity.accessFor(userId);
    const owner = await this.db.pool.query(`SELECT 1 FROM user_role WHERE user_id = $1 AND role_code = 'owner'`, [userId]);
    return amountAllowed(code, amountPaise, a.rows, a, a.settings, Boolean(owner.rowCount));
  }

  /* ---------- Settings (DEC-16) ---------- */

  async settings(): Promise<{ values: AccessSettings; updated: { key: string; updatedBy: string | null; updatedAt: string }[] }> {
    const values = await loadSettings(this.db.pool);
    const { rows } = await this.db.pool.query(
      `SELECT s.key, coalesce(u.email, u.username, u.mobile) AS by, s.updated_at FROM access_setting s LEFT JOIN app_user u ON u.id = s.updated_by ORDER BY s.key`,
    );
    return { values, updated: rows.map((r) => ({ key: r.key, updatedBy: r.by, updatedAt: r.updated_at.toISOString() })) };
  }

  async updateSetting(by: Principal, key: AccessSettingKey, value: unknown, reason: string, meta: RequestMeta) {
    const parsed = ACCESS_SETTING_SCHEMAS[key].safeParse(value);
    if (!parsed.success) throw new BadRequestException(`Not a valid value for ${key}: ${parsed.error.issues[0]?.message ?? 'invalid'}`);
    await this.db.tx(async (c) => {
      const before = await c.query('SELECT value FROM access_setting WHERE key = $1 FOR UPDATE', [key]);
      await c.query(
        `INSERT INTO access_setting (key, value, updated_by, updated_at) VALUES ($1, $2, $3, now())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
        [key, JSON.stringify(parsed.data), by.id],
      );
      await audit(c, { actorType: 'user', actorId: by.id, action: 'access.setting_changed', entityType: 'access_setting', entityId: null, requestId: meta.requestId, reason, details: { key, before: before.rows[0]?.value ?? null, after: parsed.data } });
    });
    return this.settings();
  }

  /* ---------- Eligible mode (DEC-16) ---------- */

  /** Turns on the person's eligible permissions for some hours: needs two-step sign-in, a current code and a reason. */
  async activate(by: Principal, hours: number, reason: string, code: string, meta: RequestMeta): Promise<EffectiveAccess> {
    const a = await this.identity.accessFor(by.id);
    const eligible = [...new Set(a.rows.filter((r) => r.mode === 'eligible' || a.settings.eligible_permissions.includes(r.code)).map((r) => r.code))];
    if (!a.mfaEnabled) throw new ForbiddenException('Turn on two-step sign-in first (Account page).');
    if (!eligible.length) throw new BadRequestException('You have no eligible permissions to activate.');
    if (hours > a.settings.activation_max_hours) throw new BadRequestException(`At most ${a.settings.activation_max_hours} hours at a time.`);
    if (!(await this.identity.verifySecondFactor(by.id, code, meta))) throw new ForbiddenException('The code is wrong or was already used.');
    await this.db.tx(async (c) => {
      await c.query('UPDATE access_activation SET ended_at = now() WHERE user_id = $1 AND ended_at IS NULL AND until > now()', [by.id]);
      await c.query(`INSERT INTO access_activation (user_id, until, reason) VALUES ($1, now() + make_interval(hours => $2), $3)`, [by.id, hours, reason]);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'access.activated', entityType: 'app_user', entityId: by.id, requestId: meta.requestId, reason, details: { hours, permissions: eligible } });
    });
    return this.effective(by.id);
  }

  async deactivate(by: Principal, meta: RequestMeta): Promise<EffectiveAccess> {
    await this.db.tx(async (c) => {
      const res = await c.query('UPDATE access_activation SET ended_at = now() WHERE user_id = $1 AND ended_at IS NULL AND until > now()', [by.id]);
      if (res.rowCount) await audit(c, { actorType: 'user', actorId: by.id, action: 'access.deactivated', entityType: 'app_user', entityId: by.id, requestId: meta.requestId });
    });
    return this.effective(by.id);
  }
}
