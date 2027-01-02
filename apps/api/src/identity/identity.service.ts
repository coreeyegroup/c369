/**
 * Accounts, sign-in, sessions and role grants (build plan Phase 1).
 * Sign-in: one box takes a Member ID, mobile number, email or user ID; optional two-step sign-in (authenticator app);
 * temporary passwords set by staff or the server must be changed before anything else.
 * Rules: self-registration creates a Customer only; staff roles are granted by an administrator, never to themselves;
 * only a Developer (or the server command line) grants or removes Admin/Developer or changes an Admin's or Developer's
 * account (office-staff admins manage everyone else);
 * five wrong passwords lock the account for 15 minutes; every grant, revoke, status change and sign-in is audited in the
 * same transaction; sessions are random 256-bit tokens of which only a SHA-256 is stored.
 * Must never: reveal whether an email exists, return password hashes, or let anyone raise their own access.
 * Consumers: AuthController, AdminController, AccountsController, the users command line.
 */
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { toDataURL } from 'qrcode';
import { TOP_ROLES, classifyLogin, type AccessSettings, conflictsIn, loginLabel, type Account, type AccountDetails, type AccountSummary, type AuditEvent, type MfaSetup, type Role, type RoleCode } from '@c369/contracts';
import { audit } from '../common/audit';
import { CONFIG, Config } from '../config';
import { DatabaseService } from '../db/database.service';
import { hashRecoveryCode, matchTotp, newRecoveryCodes, newTotpSecret, open, otpauthUrl, seal } from './mfa';
import { loadSettings, resolve, type HeldRow, type Resolved } from './policy';
import { DUMMY_HASH, hashPassword, needsRehash, verifyPassword } from './password';

export const SESSION_IDLE_MS = 12 * 60 * 60 * 1000; // signed out after 12 h without activity
export const SESSION_MAX_MS = 7 * 24 * 60 * 60 * 1000; // and after 7 days in any case
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MS = 15 * 60 * 1000;
export const CHALLENGE_MS = 5 * 60 * 1000; // time to type the authenticator code after the password
export const MAX_CODE_TRIES = 5;

/** What a new account needs: at least one of email, mobile (E.164) or user ID, already normalised by the schemas. */
export interface NewAccount {
  email?: string;
  mobile?: string;
  username?: string;
  displayName: string;
  password: string;
}

export type LoginOutcome = { token: string; account: Account; mfa?: undefined } | { mfa: string; token?: undefined; account?: undefined };
export interface Principal {
  id: string;
  email: string | null;
  displayName: string;
  roles: RoleCode[];
  sessionId: string;
  /** A temporary password is in use: only "me", sign-out and password change are allowed until it is changed. */
  mustChangePassword: boolean;
  /** Effective permissions usable now (DEC-15, DEC-16). */
  permissions: string[];
  /** Held but not usable now, and why (two-step sign-in off, or eligible and not activated). */
  withheld: Resolved['withheld'];
  /** Records each usable permission covers ("all", "own", "region:X", "branch:X"). */
  scopes: Record<string, string[]>;
  /** Eligible permissions are activated until then, or null. */
  activeUntil: Date | null;
}

/** What one person holds and can use now. */
export interface AccessState extends Resolved {
  rows: HeldRow[];
  settings: AccessSettings;
  mfaEnabled: boolean;
  activeUntil: Date | null;
}

/**
 * Effective permissions with where each comes from: the built-in set of each role held, plus each active, unexpired
 * assignment of an active custom set (its published version). One query, used on every request.
 * statement_timestamp(), not now(): a check that waited on lockPerson must see access another transaction approved
 * after this one began (its valid_from is that transaction's now()).
 */
export const EFFECTIVE_SQL = `
  SELECT g.permission_code AS code, s.name AS source, 'all'::text AS scope, NULL::text AS scope_ref, 'always'::text AS mode, g.max_amount_paise AS limit_paise
    FROM user_role ur
    JOIN permission_set s ON s.role_code = ur.role_code AND s.status = 'active'
    JOIN permission_set_version v ON v.set_id = s.id AND v.status = 'published'
    JOIN permission_set_grant g ON g.version_id = v.id
   WHERE ur.user_id = $1
  UNION ALL
  SELECT g.permission_code, s.name, a.scope, a.scope_ref, a.mode, g.max_amount_paise
    FROM access_assignment a
    JOIN permission_set s ON s.id = a.set_id AND s.status = 'active'
    JOIN permission_set_version v ON v.set_id = s.id AND v.status = 'published'
    JOIN permission_set_grant g ON g.version_id = v.id
   WHERE a.user_id = $1 AND a.status IN ('active', 'conditional') AND a.valid_from <= statement_timestamp() AND (a.valid_to IS NULL OR a.valid_to > statement_timestamp())`;

export interface RequestMeta {
  requestId?: string;
  ip?: string;
  userAgent?: string;
}

/** For the audit log: enough to recognise an address or number, not enough to use it. */
function maskDetail(field: string, v: string | null): string | null {
  if (!v) return null;
  if (field === 'email') return `${v[0]}…${v.slice(v.lastIndexOf('@'))}`;
  return field === 'mobile' ? `…${v.slice(-4)}` : v;
}

export const hashToken = (token: string): Buffer => createHash('sha256').update(token).digest();

const ACCOUNT_SQL = `SELECT u.id, u.email, u.username, u.mobile, u.member_code, u.display_name, u.status, u.created_at,
         u.must_change_password, u.totp_enabled_at,
         coalesce(array_agg(r.role_code ORDER BY r.role_code) FILTER (WHERE r.role_code IS NOT NULL), '{}') AS roles
    FROM app_user u LEFT JOIN user_role r ON r.user_id = u.id`;

interface AccountRow {
  id: string; email: string | null; username: string | null; mobile: string | null; member_code: string | null; display_name: string;
  status: 'active' | 'disabled'; created_at: Date; must_change_password: boolean; totp_enabled_at: Date | null; roles: RoleCode[];
}

function toAccount(row: AccountRow): Account {
  return {
    id: row.id, email: row.email, username: row.username, mobile: row.mobile, memberId: row.member_code, displayName: row.display_name,
    status: row.status, roles: row.roles, mustChangePassword: row.must_change_password, mfaEnabled: row.totp_enabled_at !== null,
    createdAt: row.created_at.toISOString(),
  };
}

/** SQL condition (on alias u) and value for one sign-in identifier; null when the text is no identifier at all. */
export function loginWhere(login: string, param = '$1'): { sql: string; value: string } | null {
  const id = classifyLogin(login);
  if (!id) return null;
  const column = { email: 'email', mobile: 'mobile', memberId: 'member_code', username: 'username' }[id.kind];
  return { sql: `u.${column} = ${param}`, value: id.value };
}

/**
 * Serialises every change to one person's permissions (role grants, account creation, access approvals, set
 * publication) until the transaction ends, so two concurrent changes cannot each pass the conflict check alone.
 */
export async function lockPerson(c: PoolClient, userId: string): Promise<void> {
  await c.query(`SELECT pg_advisory_xact_lock(hashtextextended('c369.access.' || $1::text, 0))`, [userId]);
}

/**
 * Refuses (409) when the person's current permissions plus the ones from `extraSql` (bound to $2…) would hold a
 * conflicting pair (separation of duties). Runs inside the caller's transaction.
 */
export async function checkNoConflict(c: PoolClient, userId: string, extraSql: string, params: unknown[]): Promise<void> {
  await lockPerson(c, userId);
  const { rows } = await c.query(`SELECT code FROM (${EFFECTIVE_SQL}) e UNION SELECT * FROM (${extraSql}) x`, [userId, ...params]);
  const found = conflictsIn(rows.map((r) => r.code));
  if (found.length) throw new ConflictException(`Separation of duties: this would let one person do both "${found[0].why}". Give it to someone else.`);
}

@Injectable()
export class IdentityService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(CONFIG) private readonly cfg: Pick<Config, 'dataKey'>,
  ) {}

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

  /** By Member ID, mobile number, email or user ID. */
  async accountByLogin(login: string): Promise<Account | null> {
    const w = loginWhere(login);
    if (!w) return null;
    const { rows } = await this.db.pool.query(`${ACCOUNT_SQL} WHERE ${w.sql} GROUP BY u.id`, [w.value]);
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
        WHERE u.email ILIKE $2 OR u.display_name ILIKE $2 OR u.username ILIKE $2 OR u.mobile ILIKE $2 OR u.member_code ILIKE $2 OR EXISTS (SELECT 1 FROM user_role x WHERE x.user_id = u.id AND x.role_code = $3)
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

  /**
   * Creates an account. `by` null = self-registration or the server command line. `temporary`: the password was set by
   * someone else (staff or the server) and must be changed at the first sign-in.
   */
  async createAccount(input: NewAccount, roles: RoleCode[], by: string | null, meta: RequestMeta, reason?: string, actor?: Principal, temporary = false): Promise<Account> {
    if (actor) IdentityService.requireDeveloperFor(actor, roles);
    const email = input.email?.toLowerCase() ?? null;
    const username = input.username?.toLowerCase() ?? null;
    const mobile = input.mobile ?? null;
    if (!email && !username && !mobile) throw new BadRequestException('Give an email, a mobile number or a user ID.');
    const hash = await hashPassword(input.password);
    const id = await this.db.tx(async (c) => {
      const taken = await c.query(
        `SELECT CASE WHEN email = $1 THEN 'email' WHEN username = $2 THEN 'user ID' ELSE 'mobile number' END AS what
           FROM app_user WHERE email = $1 OR username = $2 OR mobile = $3 LIMIT 1`,
        [email, username, mobile],
      );
      if (taken.rowCount) throw new ConflictException(`An account with this ${taken.rows[0].what} already exists. Sign in instead.`);
      const { rows } = await c.query(
        `INSERT INTO app_user (email, username, mobile, display_name, password_hash, must_change_password) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [email, username, mobile, input.displayName, hash, temporary],
      );
      const newId: string = rows[0].id;
      for (const role of roles) await c.query('INSERT INTO user_role (user_id, role_code, granted_by) VALUES ($1, $2, $3)', [newId, role, by]);
      // The initial roles together must not give one person both sides of a duty (separation of duties).
      await checkNoConflict(c, newId, 'SELECT permission_code FROM permission_set_grant WHERE false', []);
      if (roles.includes('member')) await IdentityService.giveMemberId(c, newId);
      for (const r of roles) if (r === 'member' || r === 'freelancer') await IdentityService.enrolByRole(c, newId, r, by);
      await audit(c, { actorType: by ? 'user' : 'system', actorId: by ?? newId, action: 'account.created', entityType: 'app_user', entityId: newId, requestId: meta.requestId, reason, details: { roles, temporaryPassword: temporary } });
      return newId;
    });
    return (await this.account(id))!;
  }

  /**
   * 0.24.0 (DEC-34): giving the Member or Freelancer role directly (accounts desk or server command line) also records
   * an active enrolment entered by staff, so every role holder has one; the person is asked to accept the agreement.
   */
  static async enrolByRole(c: PoolClient, userId: string, programme: 'member' | 'freelancer', by: string | null): Promise<void> {
    const { rows } = await c.query(
      `INSERT INTO programme_enrolment (user_id, programme, status, via, decided_by, decided_at, decision_note) VALUES ($1, $2, 'active', 'staff', $3, now(), 'Role given on the accounts desk')
       ON CONFLICT (user_id, programme) WHERE status IN ('applied', 'active', 'suspended') DO NOTHING RETURNING id`,
      [userId, programme, by],
    );
    if (rows[0]) await c.query(`INSERT INTO enrolment_event (enrolment_id, from_status, to_status, actor_id, reason) VALUES ($1, NULL, 'active', $2, 'Role given on the accounts desk')`, [rows[0].id, by]);
  }

  /** Member IDs (M000001 …) come from a sequence, are given once with the first Member grant and are never reused. */
  static async giveMemberId(c: PoolClient, userId: string): Promise<void> {
    await c.query(`UPDATE app_user SET member_code = 'M' || lpad(nextval('member_code_seq')::text, 6, '0') WHERE id = $1 AND member_code IS NULL`, [userId]);
  }

  /**
   * Checks the password for a Member ID, mobile number, email or user ID. Returns a new session token, or, when
   * two-step sign-in is on, a challenge token for the code step. Throws one generic 401 for every failure.
   */
  async login(login: string, password: string, meta: RequestMeta): Promise<LoginOutcome> {
    const generic = new UnauthorizedException('The sign-in details are wrong, or the account is locked for a while after too many attempts.');
    const w = loginWhere(login);
    const { rows } = w
      ? await this.db.pool.query(`SELECT u.id, u.password_hash, u.status, u.failed_logins, u.locked_until, u.totp_enabled_at FROM app_user u WHERE ${w.sql}`, [w.value])
      : { rows: [] as never[] };
    const user = rows[0];
    const ok = await verifyPassword(password, user?.password_hash ?? (await DUMMY_HASH));
    if (!user) throw generic;
    const locked = user.locked_until && new Date(user.locked_until).getTime() > Date.now();
    if (!ok || locked || user.status !== 'active') {
      await this.recordFailure(user.id, !ok && !locked, !ok ? 'password' : locked ? 'locked' : 'disabled', meta);
      throw generic;
    }
    const rehash = needsRehash(user.password_hash) ? await hashPassword(password) : null;
    if (user.totp_enabled_at) {
      const challenge = randomBytes(32).toString('base64url');
      await this.db.tx(async (c) => {
        await c.query('UPDATE app_user SET password_hash = coalesce($2, password_hash), updated_at = now() WHERE id = $1 AND password_hash = $3', [user.id, rehash, user.password_hash]);
        await c.query('DELETE FROM login_challenge WHERE user_id = $1 AND (expires_at < now() OR used_at IS NOT NULL)', [user.id]);
        await c.query(`INSERT INTO login_challenge (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))`, [hashToken(challenge), user.id, CHALLENGE_MS / 1000]);
        await audit(c, { actorType: 'user', actorId: user.id, action: 'auth.password_ok_code_needed', entityType: 'app_user', entityId: user.id, requestId: meta.requestId, details: { ip: meta.ip } });
      });
      return { mfa: challenge };
    }
    return this.startSession(user.id, user.password_hash, rehash, meta, 'password');
  }

  /** Second step: the authenticator code (or a recovery code) for a challenge from login(). */
  async verifyLoginCode(challenge: string | undefined, code: string, meta: RequestMeta): Promise<{ token: string; account: Account }> {
    const generic = new UnauthorizedException('The code is wrong or has expired. Sign in again if it keeps failing.');
    if (!challenge || challenge.length > 100) throw generic;
    const userId = await this.db.tx(async (c) => {
      const { rows } = await c.query(
        `SELECT ch.user_id, ch.attempts, u.totp_secret, u.totp_last_step, u.status, (u.locked_until > now()) AS locked FROM login_challenge ch JOIN app_user u ON u.id = ch.user_id
          WHERE ch.token_hash = $1 AND ch.used_at IS NULL AND ch.expires_at > now() FOR UPDATE OF ch, u`,
        [hashToken(challenge)],
      );
      const row = rows[0];
      if (!row || row.attempts >= MAX_CODE_TRIES || row.status !== 'active' || row.locked || !row.totp_secret) return null;
      const how = await this.checkSecondFactor(c, row.user_id, row.totp_secret, row.totp_last_step, code);
      if (!how) {
        await c.query('UPDATE login_challenge SET attempts = attempts + 1 WHERE token_hash = $1', [hashToken(challenge)]);
        await IdentityService.countFailure(c, row.user_id); // wrong codes count towards the same 15-minute lock as wrong passwords
        await audit(c, { actorType: 'user', actorId: row.user_id, action: 'auth.login_failed', entityType: 'app_user', entityId: row.user_id, requestId: meta.requestId, details: { reason: 'code', ip: meta.ip } });
        return null;
      }
      await c.query('UPDATE login_challenge SET used_at = now() WHERE token_hash = $1', [hashToken(challenge)]);
      return { id: row.user_id as string, how };
    });
    if (!userId) throw generic;
    const { rows } = await this.db.pool.query('SELECT password_hash FROM app_user WHERE id = $1', [userId.id]);
    return this.startSession(userId.id, rows[0].password_hash, null, meta, userId.how);
  }

  /** Accepts the current TOTP code (once per step) or an unused recovery code; records which. Runs inside a transaction holding the user row. */
  private async checkSecondFactor(c: PoolClient, userId: string, sealed: string, lastStep: string | null, code: string): Promise<'totp' | 'recovery_code' | null> {
    const digits = code.replace(/\s+/g, '');
    if (/^\d{6}$/.test(digits)) {
      const step = matchTotp(open(this.key(), sealed), digits);
      if (step === null || (lastStep !== null && step <= Number(lastStep))) return null;
      await c.query('UPDATE app_user SET totp_last_step = $2 WHERE id = $1', [userId, step]);
      return 'totp';
    }
    const used = await c.query('UPDATE mfa_recovery_code SET used_at = now() WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL', [userId, hashRecoveryCode(code)]);
    return used.rowCount ? 'recovery_code' : null;
  }

  private async recordFailure(userId: string, countIt: boolean, reason: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      if (countIt) await IdentityService.countFailure(c, userId);
      await audit(c, { actorType: 'user', actorId: userId, action: 'auth.login_failed', entityType: 'app_user', entityId: userId, requestId: meta.requestId, details: { reason, ip: meta.ip } });
    });
  }

  private static async countFailure(c: PoolClient, userId: string): Promise<void> {
    await c.query(
      `UPDATE app_user SET failed_logins = failed_logins + 1,
         locked_until = CASE WHEN failed_logins + 1 >= $2 THEN now() + make_interval(secs => $3) ELSE locked_until END,
         updated_at = now() WHERE id = $1`,
      [userId, MAX_FAILED_LOGINS, LOCK_MS / 1000],
    );
  }

  private async startSession(userId: string, checkedHash: string, rehash: string | null, meta: RequestMeta, method: string): Promise<{ token: string; account: Account }> {
    const generic = new UnauthorizedException('The sign-in details are wrong, or the account is locked for a while after too many attempts.');
    const token = randomBytes(32).toString('base64url');
    await this.db.tx(async (c) => {
      // Re-check under a row lock: a password reset or disable that committed after the check above wins.
      const now = await c.query('SELECT password_hash, status FROM app_user WHERE id = $1 FOR UPDATE', [userId]);
      if (now.rows[0]?.password_hash !== checkedHash || now.rows[0]?.status !== 'active') throw generic;
      await c.query('UPDATE app_user SET failed_logins = 0, locked_until = NULL, password_hash = coalesce($2, password_hash), updated_at = now() WHERE id = $1', [userId, rehash]);
      await c.query(
        `INSERT INTO user_session (token_hash, user_id, expires_at, ip, user_agent) VALUES ($1, $2, now() + make_interval(secs => $3), $4, $5)`,
        [hashToken(token), userId, SESSION_MAX_MS / 1000, meta.ip ?? null, meta.userAgent?.slice(0, 300) ?? null],
      );
      await audit(c, { actorType: 'user', actorId: userId, action: 'auth.login', entityType: 'app_user', entityId: userId, requestId: meta.requestId, details: { ip: meta.ip, method } });
    });
    return { token, account: (await this.account(userId))! };
  }

  /** The signed-in person for a cookie token, or null. Extends the idle window on use. */
  async principal(token: string | undefined): Promise<Principal | null> {
    if (!token || token.length > 100) return null;
    const { rows } = await this.db.pool.query(
      `UPDATE user_session s SET last_seen_at = now()
         FROM app_user u
        WHERE s.token_hash = $1 AND s.user_id = u.id AND s.revoked_at IS NULL AND u.status = 'active'
          AND s.expires_at > now() AND s.last_seen_at > now() - make_interval(secs => $2)
        RETURNING s.id, u.id AS user_id, u.email, u.display_name, u.must_change_password`,
      [hashToken(token), SESSION_IDLE_MS / 1000],
    );
    if (!rows[0]) return null;
    const roles = await this.db.pool.query('SELECT role_code FROM user_role WHERE user_id = $1 ORDER BY role_code', [rows[0].user_id]);
    const access = await this.accessFor(rows[0].user_id);
    return {
      permissions: access.usable, withheld: access.withheld, scopes: access.scopes, activeUntil: access.activeUntil,
      id: rows[0].user_id, email: rows[0].email, displayName: rows[0].display_name, roles: roles.rows.map((r) => r.role_code),
      sessionId: String(rows[0].id), mustChangePassword: rows[0].must_change_password,
    };
  }

  /** Permissions held, usable now, withheld and scopes for one person, under the current settings (DEC-16). */
  async accessFor(userId: string, q: Pool | PoolClient = this.db.pool): Promise<AccessState> {
    const [held, settings, user, act] = await Promise.all([
      q.query(`SELECT * FROM (${EFFECTIVE_SQL}) e ORDER BY code, source`, [userId]),
      loadSettings(q),
      q.query('SELECT totp_enabled_at IS NOT NULL AS mfa FROM app_user WHERE id = $1', [userId]),
      q.query('SELECT max(until) AS until FROM access_activation WHERE user_id = $1 AND ended_at IS NULL AND until > now()', [userId]),
    ]);
    const mfaEnabled = Boolean(user.rows[0]?.mfa);
    const activeUntil: Date | null = act.rows[0]?.until ?? null;
    const rows = held.rows as HeldRow[];
    return { ...resolve(rows, settings, { mfaEnabled, activeUntil }), rows, settings, mfaEnabled, activeUntil };
  }

  /**
   * Checks a two-step code (or a recovery code) for a signed-in person, e.g. to activate eligible permissions.
   * Wrong codes count towards the sign-in lock like at sign-in. Returns false when two-step sign-in is off.
   */
  async verifySecondFactor(userId: string, code: string, meta: RequestMeta): Promise<boolean> {
    return this.db.tx(async (c) => {
      const { rows } = await c.query('SELECT totp_secret, totp_last_step, status, (locked_until > now()) AS locked FROM app_user WHERE id = $1 FOR UPDATE', [userId]);
      // The sign-in lock applies here too, so a signed-in session cannot keep guessing codes.
      if (!rows[0]?.totp_secret || rows[0].locked || rows[0].status !== 'active') return false;
      const how = await this.checkSecondFactor(c, userId, rows[0].totp_secret, rows[0].totp_last_step, code);
      if (!how) {
        await IdentityService.countFailure(c, userId);
        await audit(c, { actorType: 'user', actorId: userId, action: 'auth.code_failed', entityType: 'app_user', entityId: userId, requestId: meta.requestId, details: { ip: meta.ip } });
      }
      return how !== null;
    });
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
      if (top.rowCount) throw new ForbiddenException('Only a Developer can change an Admin, Developer or Owner account.');
    }
  }

  private static requireDeveloperFor(by: Principal | null, roles: RoleCode[]): void {
    if (by && !by.roles.includes('developer') && roles.some((r) => (TOP_ROLES as readonly string[]).includes(r))) {
      throw new ForbiddenException('Only a Developer can grant or remove the Admin, Developer and Owner roles.');
    }
  }

  async grantRole(by: Principal | null, userId: string, role: RoleCode, reason: string, meta: RequestMeta): Promise<Account> {
    if (by && by.id === userId) throw new ForbiddenException('Nobody can grant a role to themselves. Ask another administrator.');
    IdentityService.requireDeveloperFor(by, [role]);
    await this.db.tx(async (c) => {
      await this.target(c, userId, by);
      await checkNoConflict(c, userId, `SELECT g.permission_code FROM permission_set s JOIN permission_set_version v ON v.set_id = s.id AND v.status = 'published'
                                           JOIN permission_set_grant g ON g.version_id = v.id WHERE s.role_code = $2`, [role]);
      const res = await c.query('INSERT INTO user_role (user_id, role_code, granted_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [userId, role, by?.id ?? null]);
      if (role === 'member') await IdentityService.giveMemberId(c, userId);
      if (role === 'member' || role === 'freelancer') await IdentityService.enrolByRole(c, userId, role, by?.id ?? null);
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
      `SELECT e.id::text, e.occurred_at, e.actor_type, coalesce(a.email, a.username, a.mobile) AS actor_email, e.action, e.entity_type, e.entity_id,
              coalesce(t.email, t.username, t.mobile) AS entity_label, e.reason, e.details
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

  /**
   * Server command line or an administrator: set a temporary password (to be changed at the next sign-in), clear the
   * lock and end every session.
   */
  async resetPassword(userId: string, password: string, reason: string, by: Principal | null = null, meta: RequestMeta = {}): Promise<void> {
    if (by && by.id === userId) throw new ForbiddenException('Change your own password from your account page.');
    const hash = await hashPassword(password);
    await this.db.tx(async (c) => {
      await this.target(c, userId, by);
      await c.query('UPDATE app_user SET password_hash = $2, must_change_password = true, failed_logins = 0, locked_until = NULL, updated_at = now() WHERE id = $1', [userId, hash]);
      await c.query('UPDATE user_session SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
      await c.query('UPDATE login_challenge SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [userId]);
      await audit(c, { actorType: by ? 'user' : 'system', actorId: by?.id ?? null, action: 'account.password_reset', entityType: 'app_user', entityId: userId, requestId: meta.requestId, reason });
    });
  }

  /** The person changes their own password (also ends a temporary password). Other sessions end; this one stays. */
  async changePassword(p: Principal, current: string, next: string, meta: RequestMeta): Promise<Account> {
    const { rows } = await this.db.pool.query('SELECT password_hash FROM app_user WHERE id = $1', [p.id]);
    if (!rows[0] || !(await verifyPassword(current, rows[0].password_hash))) {
      await this.recordFailure(p.id, true, 'password_change', meta);
      throw new ForbiddenException('Your current password is not right.');
    }
    if (current === next) throw new BadRequestException('Choose a new password that differs from the current one.');
    const hash = await hashPassword(next);
    await this.db.tx(async (c) => {
      const res = await c.query(
        'UPDATE app_user SET password_hash = $2, must_change_password = false, password_changed_at = now(), failed_logins = 0, updated_at = now() WHERE id = $1 AND password_hash = $3',
        [p.id, hash, rows[0].password_hash],
      );
      if (!res.rowCount) throw new ConflictException('Your password was changed somewhere else just now. Sign in again.');
      await c.query('UPDATE user_session SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL AND id <> $2', [p.id, p.sessionId]);
      await c.query('UPDATE login_challenge SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [p.id]); // a code step started with the old password ends
      await audit(c, { actorType: 'user', actorId: p.id, action: 'account.password_changed', entityType: 'app_user', entityId: p.id, requestId: meta.requestId });
    });
    return (await this.account(p.id))!;
  }

  /* ---------- Name and sign-in details (0.27.0, DEC-38) ---------- */

  /** Asks the signed-in person's password again before a sensitive change; a wrong one counts as a failed sign-in. */
  async confirmPassword(p: Principal, password: string, why: string, meta: RequestMeta): Promise<string> {
    const { rows } = await this.db.pool.query('SELECT password_hash FROM app_user WHERE id = $1', [p.id]);
    if (rows[0] && (await verifyPassword(password, rows[0].password_hash))) return rows[0].password_hash;
    await this.recordFailure(p.id, true, why, meta);
    throw new ForbiddenException('Your password is not right.');
  }

  /** Your own name, email and mobile. The password is asked again, and a wrong one counts as a failed sign-in. */
  async changeOwnDetails(p: Principal, password: string, input: AccountDetails, meta: RequestMeta): Promise<Account> {
    const hash = await this.confirmPassword(p, password, 'details_change', meta);
    await this.db.tx(async (c) => {
      const same = await c.query('SELECT 1 FROM app_user WHERE id = $1 AND password_hash = $2 FOR UPDATE', [p.id, hash]);
      if (!same.rowCount) throw new ConflictException('Your password was changed somewhere else just now. Sign in again.');
      await IdentityService.applyDetails(c, p.id, input, p, meta);
    });
    return (await this.account(p.id))!;
  }

  /** An administrator corrects someone else's name, email, mobile or user ID, with a reason. */
  async changeDetails(by: Principal, userId: string, input: AccountDetails, reason: string, meta: RequestMeta): Promise<Account> {
    if (by.id === userId) throw new ForbiddenException('Change your own details on your account page.');
    await this.db.tx(async (c) => {
      await this.target(c, userId, by);
      await IdentityService.applyDetails(c, userId, input, by, meta, reason);
    });
    return (await this.account(userId))!;
  }

  /** The row is locked by the caller. Audit keeps which details changed, with addresses and numbers masked. */
  private static async applyDetails(c: PoolClient, userId: string, input: AccountDetails, by: Principal, meta: RequestMeta, reason?: string): Promise<void> {
    const { rows } = await c.query('SELECT display_name, email, mobile, username FROM app_user WHERE id = $1', [userId]);
    const old = rows[0] as { display_name: string; email: string | null; mobile: string | null; username: string | null };
    const next = {
      display_name: input.displayName ?? old.display_name,
      email: input.email === undefined ? old.email : (input.email?.toLowerCase() ?? null),
      mobile: input.mobile === undefined ? old.mobile : input.mobile,
      username: input.username === undefined ? old.username : (input.username?.toLowerCase() ?? null),
    };
    const changed = (Object.keys(next) as (keyof typeof next)[]).filter((k) => next[k] !== old[k]);
    if (!changed.length) return;
    if (!next.email && !next.mobile && !next.username) throw new BadRequestException('Keep at least one of email, mobile number or user ID, so the account can be signed in to.');
    try {
      await c.query('UPDATE app_user SET display_name = $2, email = $3, mobile = $4, username = $5, updated_at = now() WHERE id = $1', [userId, next.display_name, next.email, next.mobile, next.username]);
    } catch (e) {
      const { code, constraint = '' } = e as { code?: string; constraint?: string };
      if (code !== '23505') throw e;
      const what = constraint.includes('mobile') ? 'mobile number' : constraint.includes('username') ? 'user ID' : 'email';
      throw new ConflictException(`Another account already uses this ${what}.`);
    }
    await audit(c, {
      actorType: 'user', actorId: by.id, action: 'account.details_changed', entityType: 'app_user', entityId: userId, requestId: meta.requestId, reason,
      details: { changed: changed.map((k) => ({ field: k, from: maskDetail(k, old[k]), to: maskDetail(k, next[k]) })) },
    });
  }

  /* ---------- Two-step sign-in (optional per account, DEC-14) ---------- */

  private key(): Buffer {
    if (!this.cfg.dataKey) throw new ServiceUnavailableException('Two-step sign-in is not set up on this server yet (DATA_KEY missing).');
    return this.cfg.dataKey;
  }

  /** Starts (or restarts) setup: a new secret, stored encrypted but not active until a code from the app confirms it. */
  async mfaSetup(p: Principal, meta: RequestMeta): Promise<MfaSetup> {
    const key = this.key();
    const account = (await this.account(p.id))!;
    if (account.mfaEnabled) throw new ConflictException('Two-step sign-in is already on. Turn it off first to move it to a new phone.');
    const secret = newTotpSecret();
    await this.db.tx(async (c) => {
      await c.query('UPDATE app_user SET totp_secret = $2, totp_last_step = NULL, updated_at = now() WHERE id = $1 AND totp_enabled_at IS NULL', [p.id, seal(key, secret)]);
      await audit(c, { actorType: 'user', actorId: p.id, action: 'mfa.setup_started', entityType: 'app_user', entityId: p.id, requestId: meta.requestId });
    });
    const url = otpauthUrl(secret, loginLabel(account) || account.displayName);
    return { secret, otpauthUrl: url, qrDataUrl: await toDataURL(url, { margin: 1, width: 220 }) };
  }

  /** Confirms setup with a code from the app; turns two-step sign-in on and returns recovery codes (shown once). */
  async mfaConfirm(p: Principal, code: string, meta: RequestMeta): Promise<string[]> {
    const key = this.key();
    const codes = newRecoveryCodes();
    await this.db.tx(async (c) => {
      const { rows } = await c.query('SELECT totp_secret, totp_enabled_at FROM app_user WHERE id = $1 FOR UPDATE', [p.id]);
      if (rows[0]?.totp_enabled_at) throw new ConflictException('Two-step sign-in is already on.');
      if (!rows[0]?.totp_secret) throw new BadRequestException('Start the setup first.');
      const step = matchTotp(open(key, rows[0].totp_secret), code.trim());
      if (step === null) throw new BadRequestException('That code does not match. Check the time on your phone and try the newest code.');
      await c.query('UPDATE app_user SET totp_enabled_at = now(), totp_last_step = $2, updated_at = now() WHERE id = $1', [p.id, step]);
      await c.query('DELETE FROM mfa_recovery_code WHERE user_id = $1', [p.id]);
      for (const rc of codes) await c.query('INSERT INTO mfa_recovery_code (user_id, code_hash) VALUES ($1, $2)', [p.id, hashRecoveryCode(rc)]);
      await audit(c, { actorType: 'user', actorId: p.id, action: 'mfa.enabled', entityType: 'app_user', entityId: p.id, requestId: meta.requestId });
    });
    return codes;
  }

  /** The person turns it off: needs the password and a current code (or a recovery code). */
  async mfaDisable(p: Principal, password: string, code: string, meta: RequestMeta): Promise<Account> {
    const { rows } = await this.db.pool.query('SELECT password_hash FROM app_user WHERE id = $1', [p.id]);
    if (!(await verifyPassword(password, rows[0]?.password_hash ?? (await DUMMY_HASH)))) {
      await this.recordFailure(p.id, true, 'mfa_disable', meta);
      throw new ForbiddenException('Your password is not right.');
    }
    await this.db.tx(async (c) => {
      const { rows: u } = await c.query('SELECT totp_secret, totp_last_step, totp_enabled_at FROM app_user WHERE id = $1 FOR UPDATE', [p.id]);
      if (!u[0]?.totp_enabled_at) throw new ConflictException('Two-step sign-in is already off.');
      if (!(await this.checkSecondFactor(c, p.id, u[0].totp_secret, u[0].totp_last_step, code))) throw new ForbiddenException('That code does not match.');
      await IdentityService.clearMfa(c, p.id);
      await audit(c, { actorType: 'user', actorId: p.id, action: 'mfa.disabled', entityType: 'app_user', entityId: p.id, requestId: meta.requestId });
    });
    return (await this.account(p.id))!;
  }

  /** Staff or the server: turn two-step sign-in off for someone who lost their phone and recovery codes. */
  async mfaReset(by: Principal | null, userId: string, reason: string, meta: RequestMeta): Promise<Account> {
    if (by && by.id === userId) throw new ForbiddenException('Turn off your own two-step sign-in from your account page.');
    await this.db.tx(async (c) => {
      await this.target(c, userId, by);
      await IdentityService.clearMfa(c, userId);
      await c.query('UPDATE user_session SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
      await audit(c, { actorType: by ? 'user' : 'system', actorId: by?.id ?? null, action: 'mfa.reset', entityType: 'app_user', entityId: userId, requestId: meta.requestId, reason });
    });
    return (await this.account(userId))!;
  }

  private static async clearMfa(c: PoolClient, userId: string): Promise<void> {
    await c.query('UPDATE app_user SET totp_secret = NULL, totp_enabled_at = NULL, totp_last_step = NULL, updated_at = now() WHERE id = $1', [userId]);
    await c.query('DELETE FROM mfa_recovery_code WHERE user_id = $1', [userId]);
    await c.query('UPDATE login_challenge SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [userId]);
  }
}
