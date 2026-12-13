/**
 * Accounts, sign-in, sessions and role grants (build plan Phase 1).
 * Rules: self-registration creates a Customer only; staff roles are granted by an administrator, never to themselves;
 * only a Developer (or the server command line) grants or removes Admin/Developer or changes an Admin's or Developer's
 * account (office-staff admins manage everyone else);
 * five wrong passwords lock the account for 15 minutes; every grant, revoke, status change and sign-in is audited in the
 * same transaction; sessions are random 256-bit tokens of which only a SHA-256 is stored.
 * Must never: reveal whether an email exists, return password hashes, or let anyone raise their own access.
 * Consumers: AuthController, AdminController, AccountsController, the users command line.
 */
import { ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { TOP_ROLES, type Account, type AccountSummary, type AuditEvent, type RegisterInput, type Role, type RoleCode } from '@c369/contracts';
import { audit } from '../common/audit';
import { DatabaseService } from '../db/database.service';
import { DUMMY_HASH, hashPassword, needsRehash, verifyPassword } from './password';

export const SESSION_IDLE_MS = 12 * 60 * 60 * 1000; // signed out after 12 h without activity
export const SESSION_MAX_MS = 7 * 24 * 60 * 60 * 1000; // and after 7 days in any case
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MS = 15 * 60 * 1000;

export interface Principal {
  id: string;
  email: string;
  displayName: string;
  roles: RoleCode[];
  sessionId: string;
}

export interface RequestMeta {
  requestId?: string;
  ip?: string;
  userAgent?: string;
}

export const hashToken = (token: string): Buffer => createHash('sha256').update(token).digest();

const ACCOUNT_SQL = `SELECT u.id, u.email, u.display_name, u.status, u.created_at,
         coalesce(array_agg(r.role_code ORDER BY r.role_code) FILTER (WHERE r.role_code IS NOT NULL), '{}') AS roles
    FROM app_user u LEFT JOIN user_role r ON r.user_id = u.id`;

function toAccount(row: { id: string; email: string; display_name: string; status: 'active' | 'disabled'; created_at: Date; roles: RoleCode[] }): Account {
  return { id: row.id, email: row.email, displayName: row.display_name, status: row.status, roles: row.roles, createdAt: row.created_at.toISOString() };
}

@Injectable()
export class IdentityService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  async roles(): Promise<Role[]> {
    const { rows } = await this.db.pool.query('SELECT code, name, privileged, description FROM role ORDER BY privileged, code');
    return rows;
  }

  async account(id: string): Promise<Account | null> {
    const { rows } = await this.db.pool.query(`${ACCOUNT_SQL} WHERE u.id = $1 GROUP BY u.id`, [id]);
    return rows[0] ? toAccount(rows[0]) : null;
  }

  async accountByEmail(email: string): Promise<Account | null> {
    const { rows } = await this.db.pool.query(`${ACCOUNT_SQL} WHERE u.email = $1 GROUP BY u.id`, [email.toLowerCase()]);
    return rows[0] ? toAccount(rows[0]) : null;
  }

  /** Newest first. `search` matches part of the email or name, or a role code exactly; the screen pages with `limit`. */
  async listAccounts(limit = 200, search?: string): Promise<Account[]> {
    const q = search?.trim().toLowerCase();
    if (!q) {
      const { rows } = await this.db.pool.query(`${ACCOUNT_SQL} GROUP BY u.id ORDER BY u.created_at DESC LIMIT $1`, [limit]);
      return rows.map(toAccount);
    }
    const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    const { rows } = await this.db.pool.query(
      `${ACCOUNT_SQL}
        WHERE u.email ILIKE $2 OR u.display_name ILIKE $2 OR EXISTS (SELECT 1 FROM user_role x WHERE x.user_id = u.id AND x.role_code = $3)
        GROUP BY u.id ORDER BY u.created_at DESC LIMIT $1`,
      [limit, like, q],
    );
    return rows.map(toAccount);
  }

  /** Counts for the dashboards, over every account (the list itself is capped). */
  async accountSummary(): Promise<AccountSummary> {
    const { rows } = await this.db.pool.query(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE u.status = 'active')::int AS active,
              count(*) FILTER (WHERE EXISTS (SELECT 1 FROM user_role r WHERE r.user_id = u.id AND r.role_code = 'member'))::int AS members,
              count(*) FILTER (WHERE EXISTS (SELECT 1 FROM user_role r JOIN role ro ON ro.code = r.role_code WHERE r.user_id = u.id AND ro.privileged))::int AS staff
         FROM app_user u`,
    );
    return rows[0];
  }

  /**
   * Serialises changes that could remove the last active Admin or Developer, so two concurrent changes cannot both
   * pass the "someone else is still active" check. Taken first in the transaction, before any row lock.
   */
  private static async lockTopRoles(c: PoolClient): Promise<void> {
    await c.query('SELECT pg_advisory_xact_lock(369, 1)');
  }

  /** Creates an account. `by` null = self-registration or the server command line. */
  async createAccount(input: RegisterInput, roles: RoleCode[], by: string | null, meta: RequestMeta, reason?: string, actor?: Principal): Promise<Account> {
    if (actor) IdentityService.requireDeveloperFor(actor, roles);
    const hash = await hashPassword(input.password);
    const id = await this.db.tx(async (c) => {
      const exists = await c.query('SELECT 1 FROM app_user WHERE email = $1', [input.email]);
      if (exists.rowCount) throw new ConflictException('An account with this email already exists. Sign in instead.');
      const { rows } = await c.query('INSERT INTO app_user (email, display_name, password_hash) VALUES ($1, $2, $3) RETURNING id', [input.email, input.displayName, hash]);
      const newId: string = rows[0].id;
      for (const role of roles) await c.query('INSERT INTO user_role (user_id, role_code, granted_by) VALUES ($1, $2, $3)', [newId, role, by]);
      await audit(c, { actorType: by ? 'user' : 'system', actorId: by ?? newId, action: 'account.created', entityType: 'app_user', entityId: newId, requestId: meta.requestId, reason, details: { roles } });
      return newId;
    });
    return (await this.account(id))!;
  }

  /** Returns a new session token, or throws one generic 401 for every failure. */
  async login(email: string, password: string, meta: RequestMeta): Promise<{ token: string; account: Account }> {
    const generic = new UnauthorizedException('Email or password is wrong, or the account is locked for a while after too many attempts.');
    const { rows } = await this.db.pool.query('SELECT id, password_hash, status, failed_logins, locked_until FROM app_user WHERE email = $1', [email.toLowerCase()]);
    const user = rows[0];
    const ok = await verifyPassword(password, user?.password_hash ?? (await DUMMY_HASH));
    if (!user) throw generic;
    const locked = user.locked_until && new Date(user.locked_until).getTime() > Date.now();
    if (!ok || locked || user.status !== 'active') {
      await this.db.tx(async (c) => {
        if (!ok && !locked) {
          await c.query(
            `UPDATE app_user SET failed_logins = failed_logins + 1,
               locked_until = CASE WHEN failed_logins + 1 >= $2 THEN now() + make_interval(secs => $3) ELSE locked_until END,
               updated_at = now() WHERE id = $1`,
            [user.id, MAX_FAILED_LOGINS, LOCK_MS / 1000],
          );
        }
        await audit(c, { actorType: 'user', actorId: user.id, action: 'auth.login_failed', entityType: 'app_user', entityId: user.id, requestId: meta.requestId, details: { reason: !ok ? 'password' : locked ? 'locked' : 'disabled', ip: meta.ip } });
      });
      throw generic;
    }
    const token = randomBytes(32).toString('base64url');
    const rehash = needsRehash(user.password_hash) ? await hashPassword(password) : null;
    await this.db.tx(async (c) => {
      // Re-check under a row lock: a password reset or disable that committed after the check above wins.
      const now = await c.query('SELECT password_hash, status FROM app_user WHERE id = $1 FOR UPDATE', [user.id]);
      if (now.rows[0]?.password_hash !== user.password_hash || now.rows[0]?.status !== 'active') throw generic;
      await c.query('UPDATE app_user SET failed_logins = 0, locked_until = NULL, password_hash = coalesce($2, password_hash), updated_at = now() WHERE id = $1', [user.id, rehash]);
      await c.query(
        `INSERT INTO user_session (token_hash, user_id, expires_at, ip, user_agent) VALUES ($1, $2, now() + make_interval(secs => $3), $4, $5)`,
        [hashToken(token), user.id, SESSION_MAX_MS / 1000, meta.ip ?? null, meta.userAgent?.slice(0, 300) ?? null],
      );
      await audit(c, { actorType: 'user', actorId: user.id, action: 'auth.login', entityType: 'app_user', entityId: user.id, requestId: meta.requestId, details: { ip: meta.ip } });
    });
    return { token, account: (await this.account(user.id))! };
  }

  /** The signed-in person for a cookie token, or null. Extends the idle window on use. */
  async principal(token: string | undefined): Promise<Principal | null> {
    if (!token || token.length > 100) return null;
    const { rows } = await this.db.pool.query(
      `UPDATE user_session s SET last_seen_at = now()
         FROM app_user u
        WHERE s.token_hash = $1 AND s.user_id = u.id AND s.revoked_at IS NULL AND u.status = 'active'
          AND s.expires_at > now() AND s.last_seen_at > now() - make_interval(secs => $2)
        RETURNING s.id, u.id AS user_id, u.email, u.display_name`,
      [hashToken(token), SESSION_IDLE_MS / 1000],
    );
    if (!rows[0]) return null;
    const roles = await this.db.pool.query('SELECT role_code FROM user_role WHERE user_id = $1 ORDER BY role_code', [rows[0].user_id]);
    return { id: rows[0].user_id, email: rows[0].email, displayName: rows[0].display_name, roles: roles.rows.map((r) => r.role_code), sessionId: String(rows[0].id) };
  }

  async logout(p: Principal, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      await c.query('UPDATE user_session SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL', [p.sessionId]);
      await audit(c, { actorType: 'user', actorId: p.id, action: 'auth.logout', entityType: 'app_user', entityId: p.id, requestId: meta.requestId });
    });
  }

  /** Locks the target account and enforces the Developer-above-Admin rule for the actor (null = command line). */
  private async target(c: PoolClient, userId: string, by: Principal | null): Promise<void> {
    const { rowCount } = await c.query('SELECT 1 FROM app_user WHERE id = $1 FOR UPDATE', [userId]);
    if (!rowCount) throw new NotFoundException('Account not found.');
    if (by && !by.roles.includes('developer')) {
      const top = await c.query('SELECT 1 FROM user_role WHERE user_id = $1 AND role_code = ANY($2)', [userId, TOP_ROLES]);
      if (top.rowCount) throw new ForbiddenException('Only a Developer can change an Admin or Developer account.');
    }
  }

  private static requireDeveloperFor(by: Principal | null, roles: RoleCode[]): void {
    if (by && !by.roles.includes('developer') && roles.some((r) => (TOP_ROLES as readonly string[]).includes(r))) {
      throw new ForbiddenException('Only a Developer can grant or remove the Admin and Developer roles.');
    }
  }

  async grantRole(by: Principal | null, userId: string, role: RoleCode, reason: string, meta: RequestMeta): Promise<Account> {
    if (by && by.id === userId) throw new ForbiddenException('Nobody can grant a role to themselves. Ask another administrator.');
    IdentityService.requireDeveloperFor(by, [role]);
    await this.db.tx(async (c) => {
      await this.target(c, userId, by);
      const res = await c.query('INSERT INTO user_role (user_id, role_code, granted_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [userId, role, by?.id ?? null]);
      if (res.rowCount) await audit(c, { actorType: by ? 'user' : 'system', actorId: by?.id ?? null, action: 'role.granted', entityType: 'app_user', entityId: userId, requestId: meta.requestId, reason, details: { role } });
    });
    return (await this.account(userId))!;
  }

  async revokeRole(by: Principal | null, userId: string, role: RoleCode, reason: string, meta: RequestMeta): Promise<Account> {
    if (by && by.id === userId) throw new ForbiddenException('Nobody can change their own roles. Ask another administrator.');
    IdentityService.requireDeveloperFor(by, [role]);
    await this.db.tx(async (c) => {
      if (role === 'admin' || role === 'developer') await IdentityService.lockTopRoles(c);
      await this.target(c, userId, by);
      if (role === 'admin' || role === 'developer') {
        const { rows } = await c.query(`SELECT count(*)::int AS n FROM user_role r JOIN app_user u ON u.id = r.user_id WHERE r.role_code = $2 AND u.status = 'active' AND r.user_id <> $1`, [userId, role]);
        if (rows[0].n === 0) throw new ConflictException(role === 'admin' ? 'This is the last active administrator.' : 'This is the last active developer.');
      }
      const res = await c.query('DELETE FROM user_role WHERE user_id = $1 AND role_code = $2', [userId, role]);
      if (res.rowCount) await audit(c, { actorType: by ? 'user' : 'system', actorId: by?.id ?? null, action: 'role.revoked', entityType: 'app_user', entityId: userId, requestId: meta.requestId, reason, details: { role } });
    });
    return (await this.account(userId))!;
  }

  /** Disabling an account also ends all of its sessions. */
  async setStatus(by: Principal | null, userId: string, status: 'active' | 'disabled', reason: string, meta: RequestMeta): Promise<Account> {
    if (by && by.id === userId) throw new ForbiddenException('Nobody can change the status of their own account.');
    await this.db.tx(async (c) => {
      if (status === 'disabled') await IdentityService.lockTopRoles(c);
      await this.target(c, userId, by);
      if (status === 'disabled') {
        const { rows } = await c.query(
          `SELECT r.role_code FROM user_role r WHERE r.user_id = $1 AND r.role_code = ANY($2)
             AND NOT EXISTS (SELECT 1 FROM user_role o JOIN app_user u ON u.id = o.user_id
                              WHERE o.role_code = r.role_code AND u.status = 'active' AND o.user_id <> $1)`,
          [userId, TOP_ROLES],
        );
        if (rows.length) throw new ConflictException(`This is the last active ${rows[0].role_code === 'admin' ? 'administrator' : 'developer'}.`);
      }
      await c.query('UPDATE app_user SET status = $2, updated_at = now() WHERE id = $1', [userId, status]);
      if (status === 'disabled') await c.query('UPDATE user_session SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
      await audit(c, { actorType: by ? 'user' : 'system', actorId: by?.id ?? null, action: `account.${status}`, entityType: 'app_user', entityId: userId, requestId: meta.requestId, reason });
    });
    return (await this.account(userId))!;
  }

  /** Recent audit events, newest first, with the acting and affected account's email for reading. */
  async auditLog(limit: number, before?: string): Promise<AuditEvent[]> {
    const { rows } = await this.db.pool.query(
      `SELECT e.id::text, e.occurred_at, e.actor_type, a.email AS actor_email, e.action, e.entity_type, e.entity_id,
              t.email AS entity_label, e.reason, e.details
         FROM audit_event e
         LEFT JOIN app_user a ON a.id::text = e.actor_id
         LEFT JOIN app_user t ON e.entity_type = 'app_user' AND t.id::text = e.entity_id
        WHERE ($2::bigint IS NULL OR e.id < $2::bigint)
        ORDER BY e.id DESC LIMIT $1`,
      [limit, before ?? null],
    );
    return rows.map((r) => ({
      id: r.id, occurredAt: r.occurred_at.toISOString(), actorType: r.actor_type, actorEmail: r.actor_email, action: r.action,
      entityType: r.entity_type, entityId: r.entity_id, entityLabel: r.entity_label, reason: r.reason, details: r.details,
    }));
  }

  /** Server command line only: set a new password, clear the lock and end every session. */
  async resetPassword(userId: string, password: string, reason: string): Promise<void> {
    const hash = await hashPassword(password);
    await this.db.tx(async (c) => {
      await this.target(c, userId, null);
      await c.query('UPDATE app_user SET password_hash = $2, failed_logins = 0, locked_until = NULL, updated_at = now() WHERE id = $1', [userId, hash]);
      await c.query('UPDATE user_session SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
      await audit(c, { actorType: 'system', action: 'account.password_reset', entityType: 'app_user', entityId: userId, reason });
    });
  }
}
