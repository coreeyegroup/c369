import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import { AccountSchema, RoleCatalogSchema } from '@c369/contracts';
import { createApp } from '../src/app';
import { migrate } from '../src/db/migrator';
import { DatabaseService } from '../src/db/database.service';
import { IdentityService } from '../src/identity/identity.service';
import { MIGRATIONS, resetDb, skipNoDb, testConfig } from './helpers';

const PW = 'a long enough passphrase';

/** A tiny cookie-keeping client for one browser. */
function client(base: string) {
  let cookie = '';
  return {
    get cookie() {
      return cookie;
    },
    async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
      const res = await fetch(`${base}${path}`, {
        method,
        headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
      const text = await res.text();
      return { status: res.status, body: text ? JSON.parse(text) : null, setCookie: set };
    },
  };
}

describe('identity and access (PostgreSQL)', { skip: skipNoDb }, () => {
  let app: INestApplication;
  let base: string;
  let pool: Pool;
  let ids: IdentityService;

  before(async () => {
    pool = await resetDb();
    await migrate(pool, MIGRATIONS);
    app = await createApp(testConfig());
    app.useLogger(false);
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
    ids = app.get(IdentityService);
  });
  after(async () => {
    await app.close();
    await pool.end();
  });

  const admin = async (email: string) => {
    const a = await ids.createAccount({ email, displayName: 'Admin', password: PW }, ['admin'], null, {}, 'test');
    const c = client(base);
    assert.equal((await c.call('POST', '/api/auth/login', { email, password: PW })).status, 200);
    return { account: a, c };
  };

  it('register creates a Customer only, signs in with an HttpOnly cookie and never returns secrets', async () => {
    const c = client(base);
    const r = await c.call('POST', '/api/auth/register', { email: 'Asha@Example.com', displayName: 'Asha', password: PW, roles: ['admin'] });
    assert.equal(r.status, 201);
    const acc = AccountSchema.parse(r.body);
    assert.deepEqual(acc.roles, ['customer']);
    assert.equal(acc.email, 'asha@example.com');
    assert.match(r.setCookie!, /c369_session=.+; Max-Age=604800; Path=\/; Expires=.+; HttpOnly; SameSite=Lax/);
    assert.ok(!JSON.stringify(r.body).includes('scrypt'));
    const me = await c.call('GET', '/api/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.body.id, acc.id);
    const { rows } = await pool.query('SELECT token_hash FROM user_session WHERE user_id = $1', [acc.id]);
    assert.equal(rows[0].token_hash.length, 32); // only the SHA-256 is stored
    assert.ok(!c.cookie.includes(rows[0].token_hash.toString('base64url')));
  });

  it('rejects short passwords, bad emails and a duplicate email', async () => {
    const c = client(base);
    assert.equal((await c.call('POST', '/api/auth/register', { email: 'b@example.com', displayName: 'B', password: 'short' })).status, 400);
    assert.equal((await c.call('POST', '/api/auth/register', { email: 'not-an-email', displayName: 'B', password: PW })).status, 400);
    assert.equal((await c.call('POST', '/api/auth/register', { email: 'asha@example.com', displayName: 'Again', password: PW })).status, 409);
  });

  it('sign-out ends the session; the old cookie no longer works', async () => {
    const c = client(base);
    await c.call('POST', '/api/auth/login', { email: 'asha@example.com', password: PW });
    const stolen = c.cookie;
    assert.equal((await c.call('POST', '/api/auth/logout')).status, 204);
    const replay = await fetch(`${base}/api/auth/me`, { headers: { cookie: stolen } });
    assert.equal(replay.status, 401);
  });

  it('the same answer for a wrong password and an unknown email; five failures lock the account', async () => {
    await ids.createAccount({ email: 'lock@example.com', displayName: 'L', password: PW }, ['customer'], null, {});
    const c = client(base);
    const unknown = await c.call('POST', '/api/auth/login', { email: 'nobody@example.com', password: PW });
    const wrong = await c.call('POST', '/api/auth/login', { email: 'lock@example.com', password: 'wrong password!' });
    assert.equal(unknown.status, 401);
    assert.deepEqual(wrong.body, unknown.body);
    for (let i = 0; i < 4; i++) await c.call('POST', '/api/auth/login', { email: 'lock@example.com', password: 'wrong password!' });
    const right = await c.call('POST', '/api/auth/login', { email: 'lock@example.com', password: PW });
    assert.equal(right.status, 401, 'locked even with the right password');
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM audit_event WHERE action = 'auth.login_failed'`);
    assert.ok(rows[0].n >= 6);
  });

  it('record access: one Customer cannot read another (404); support can; malformed ids are 400', async () => {
    const a = client(base);
    const b = client(base);
    const ra = await a.call('POST', '/api/auth/register', { email: 'ravi@example.com', displayName: 'Ravi', password: PW });
    const rb = await b.call('POST', '/api/auth/register', { email: 'meera@example.com', displayName: 'Meera', password: PW });
    assert.equal((await a.call('GET', `/api/accounts/${ra.body.id}`)).status, 200);
    const cross = await a.call('GET', `/api/accounts/${rb.body.id}`);
    assert.equal(cross.status, 404);
    assert.deepEqual(cross.body, (await a.call('GET', '/api/accounts/00000000-0000-4000-8000-000000000000')).body);
    assert.equal((await a.call('GET', '/api/accounts/not-a-uuid')).status, 400);
    await ids.createAccount({ email: 'help@example.com', displayName: 'Help', password: PW }, ['support'], null, {});
    const s = client(base);
    await s.call('POST', '/api/auth/login', { email: 'help@example.com', password: PW });
    assert.equal((await s.call('GET', `/api/accounts/${rb.body.id}`)).status, 200);
  });

  it('signed-out and wrong-role requests are refused', async () => {
    const anon = client(base);
    assert.equal((await anon.call('GET', '/api/auth/me')).status, 401);
    assert.equal((await anon.call('GET', '/api/admin/accounts')).status, 401);
    const cust = client(base);
    await cust.call('POST', '/api/auth/login', { email: 'ravi@example.com', password: PW });
    assert.equal((await cust.call('GET', '/api/admin/accounts')).status, 403);
    const target = await ids.accountByEmail('meera@example.com');
    assert.equal((await cust.call('POST', `/api/admin/accounts/${target!.id}/roles`, { role: 'admin', reason: 'please' })).status, 403);
  });

  it('administrators grant and revoke roles with a reason and an audit row, never to themselves', async () => {
    const { account: me, c } = await admin('root@example.com');
    await ids.createAccount({ email: 'dev0@example.com', displayName: 'Dev zero', password: PW }, ['developer'], null, {}, 'test');
    const target = (await ids.accountByEmail('meera@example.com'))!;
    const g = await c.call('POST', `/api/admin/accounts/${target.id}/roles`, { role: 'booking_operator', reason: 'runs bookings' });
    assert.equal(g.status, 201);
    assert.deepEqual(g.body.roles, ['booking_operator', 'customer']);
    assert.equal((await c.call('POST', `/api/admin/accounts/${target.id}/roles`, { role: 'auditor' })).status, 400, 'reason required');
    assert.equal((await c.call('POST', `/api/admin/accounts/${me.id}/roles`, { role: 'auditor', reason: 'myself' })).status, 403);
    const r = await c.call('DELETE', `/api/admin/accounts/${target.id}/roles/booking_operator`, { reason: 'moved team' });
    assert.deepEqual(r.body.roles, ['customer']);
    const { rows } = await pool.query(`SELECT action, actor_id, reason, details FROM audit_event WHERE entity_id = $1 AND action LIKE 'role.%' ORDER BY id`, [target.id]);
    assert.deepEqual(rows.map((x) => [x.action, x.actor_id, x.reason, x.details.role]), [
      ['role.granted', me.id, 'runs bookings', 'booking_operator'],
      ['role.revoked', me.id, 'moved team', 'booking_operator'],
    ]);
    const { rowCount } = await pool.query(`SELECT 1 FROM user_role WHERE granted_by = user_id`);
    assert.equal(rowCount, 0);
  });

  it('the last active administrator cannot lose the role', async () => {
    const db = app.get(DatabaseService);
    const roots = await db.pool.query(`SELECT user_id FROM user_role WHERE role_code = 'admin'`);
    assert.equal(roots.rowCount, 1);
    await assert.rejects(ids.revokeRole(null, roots.rows[0].user_id, 'admin', 'test', {}), /last active administrator/);
  });

  it('disabling an account ends its sessions at once', async () => {
    const { c } = await admin('root2@example.com');
    const u = client(base);
    const reg = await u.call('POST', '/api/auth/register', { email: 'temp@example.com', displayName: 'Temp', password: PW });
    assert.equal((await u.call('GET', '/api/auth/me')).status, 200);
    assert.equal((await c.call('POST', `/api/admin/accounts/${reg.body.id}/status`, { status: 'disabled', reason: 'left' })).status, 201);
    assert.equal((await u.call('GET', '/api/auth/me')).status, 401);
    assert.equal((await u.call('POST', '/api/auth/login', { email: 'temp@example.com', password: PW })).status, 401);
  });

  it('expired and idle sessions are refused', async () => {
    const c = client(base);
    await c.call('POST', '/api/auth/login', { email: 'ravi@example.com', password: PW });
    await pool.query(`UPDATE user_session SET last_seen_at = now() - interval '13 hours' WHERE revoked_at IS NULL`);
    assert.equal((await c.call('GET', '/api/auth/me')).status, 401);
  });

  it('a state-changing request from another site is refused; same-site and no-Origin requests pass', async () => {
    const c = client(base);
    const host = new URL(base).host;
    assert.equal((await c.call('POST', '/api/auth/login', { email: 'ravi@example.com', password: PW }, { origin: 'https://evil.example' })).status, 403);
    assert.equal((await c.call('POST', '/api/auth/login', { email: 'ravi@example.com', password: PW }, { origin: `http://${host}` })).status, 200);
    assert.equal((await c.call('GET', '/api/auth/me', undefined, { origin: 'https://evil.example' })).status, 200, 'reads are not blocked');
  });

  it('roles list is the full Phase 1 set', async () => {
    const c = client(base);
    await c.call('POST', '/api/auth/login', { email: 'ravi@example.com', password: PW });
    const r = await c.call('GET', '/api/roles');
    assert.equal(r.body.length, 13);
    assert.deepEqual(r.body.filter((x: { privileged: boolean }) => !x.privileged).map((x: { code: string }) => x.code).sort(), ['customer', 'freelancer', 'member']);
  });

  it('administrators create staff accounts with a one-time password that works once handed over', async () => {
    const { c } = await admin('root3@example.com');
    const r = await c.call('POST', '/api/admin/accounts', { email: 'Ops@Example.com', displayName: 'Ops', roles: ['booking_operator', 'booking_operator'], reason: 'new hire' });
    assert.equal(r.status, 201);
    assert.deepEqual(r.body.account.roles, ['booking_operator']);
    assert.equal(r.body.oneTimePassword.length, 20);
    const ops = client(base);
    assert.equal((await ops.call('POST', '/api/auth/login', { email: 'ops@example.com', password: r.body.oneTimePassword })).status, 200);
    assert.equal((await c.call('POST', '/api/admin/accounts', { email: 'ops@example.com', displayName: 'Again', roles: ['support'], reason: 'dup' })).status, 409);
    assert.equal((await c.call('POST', '/api/admin/accounts', { email: 'x@example.com', displayName: 'X', roles: [], reason: 'none' })).status, 400);
    assert.equal((await ops.call('POST', '/api/admin/accounts', { email: 'y@example.com', displayName: 'Y', roles: ['admin'], reason: 'sneaky' })).status, 403);
  });

  it('the audit log is readable by admin, auditor and compliance only, newest first, with readable names', async () => {
    const { c } = await admin('root4@example.com');
    const log = await c.call('GET', '/api/admin/audit?limit=5');
    assert.equal(log.status, 200);
    assert.equal(log.body.length, 5);
    assert.ok(Number(log.body[0].id) > Number(log.body[4].id));
    const created = (await c.call('GET', '/api/admin/audit?limit=500')).body.find((e: { action: string; entityLabel: string }) => e.action === 'account.created' && e.entityLabel === 'ops@example.com');
    assert.equal(created.actorEmail, 'root3@example.com');
    assert.equal(created.reason, 'new hire');
    const older = await c.call('GET', `/api/admin/audit?limit=2&before=${log.body[4].id}`);
    assert.ok(older.body.every((e: { id: string }) => Number(e.id) < Number(log.body[4].id)));
    assert.equal((await c.call('GET', '/api/admin/audit?limit=0')).status, 400);
    assert.equal((await c.call('GET', '/api/admin/audit?before=1;drop')).status, 400);
    const cust = client(base);
    await cust.call('POST', '/api/auth/login', { email: 'ravi@example.com', password: PW });
    assert.equal((await cust.call('GET', '/api/admin/audit')).status, 403);
  });

  it('only a Developer manages Admin and Developer roles and accounts; office admins manage everyone else', async () => {
    const { account: officeAdmin, c: office } = await admin('office@example.com');
    const dev = await ids.createAccount({ email: 'dev@example.com', displayName: 'Dev', password: PW }, ['developer'], null, {}, 'test');
    const d = client(base);
    assert.equal((await d.call('POST', '/api/auth/login', { email: 'dev@example.com', password: PW })).status, 200);
    const staff = (await ids.accountByEmail('meera@example.com'))!;

    assert.equal((await office.call('POST', `/api/admin/accounts/${staff.id}/roles`, { role: 'admin', reason: 'promote' })).status, 403);
    assert.equal((await office.call('POST', `/api/admin/accounts/${staff.id}/roles`, { role: 'developer', reason: 'promote' })).status, 403);
    assert.equal((await office.call('POST', '/api/admin/accounts', { email: 'a2@example.com', displayName: 'A2', roles: ['admin'], reason: 'needs admin' })).status, 403);
    assert.equal((await office.call('POST', `/api/admin/accounts/${dev.id}/status`, { status: 'disabled', reason: 'left team' })).status, 403);
    assert.equal((await office.call('POST', `/api/admin/accounts/${staff.id}/roles`, { role: 'support', reason: 'helps customers' })).status, 201);

    const promoted = await d.call('POST', `/api/admin/accounts/${staff.id}/roles`, { role: 'admin', reason: 'office lead' });
    assert.equal(promoted.status, 201);
    assert.ok(promoted.body.roles.includes('admin'));
    assert.equal((await office.call('DELETE', `/api/admin/accounts/${staff.id}/roles/support`, { reason: 'now an admin' })).status, 403, 'an Admin account is the Developer\'s to change');
    assert.equal((await d.call('POST', `/api/admin/accounts/${officeAdmin.id}/status`, { status: 'disabled', reason: 'left' })).status, 201);
    assert.equal((await d.call('POST', `/api/admin/accounts/${dev.id}/roles`, { role: 'auditor', reason: 'myself please' })).status, 403, 'no self-grant for developers either');
    const accounts = await d.call('GET', '/api/admin/accounts');
    assert.ok(accounts.body.some((a: { email: string }) => a.email === 'dev@example.com'));
  });

  it('the last active developer cannot be removed or disabled', async () => {
    const devs = await pool.query(`SELECT r.user_id FROM user_role r JOIN app_user u ON u.id = r.user_id WHERE r.role_code = 'developer' AND u.status = 'active'`);
    for (const row of devs.rows.slice(1)) await ids.setStatus(null, row.user_id, 'disabled', 'test', {});
    const last = devs.rows[0].user_id;
    await assert.rejects(ids.revokeRole(null, last, 'developer', 'test', {}), /last active developer/);
    await assert.rejects(ids.setStatus(null, last, 'disabled', 'test', {}), /last active developer/);
  });

  it('two Developers removing each other at the same moment leave one active (changes are serialised)', async () => {
    const a = await ids.createAccount({ email: 'race-a@example.com', displayName: 'A', password: PW }, ['developer'], null, {}, 'test');
    const b = await ids.createAccount({ email: 'race-b@example.com', displayName: 'B', password: PW }, ['developer'], null, {}, 'test');
    const others = await pool.query(`SELECT r.user_id FROM user_role r JOIN app_user u ON u.id = r.user_id WHERE r.role_code = 'developer' AND u.status = 'active' AND r.user_id <> ALL($1)`, [[a.id, b.id]]);
    for (const row of others.rows) await ids.setStatus(null, row.user_id, 'disabled', 'test', {});
    const activeDevs = async () => (await pool.query(`SELECT count(*)::int AS n FROM user_role r JOIN app_user u ON u.id = r.user_id WHERE r.role_code = 'developer' AND u.status = 'active'`)).rows[0].n;

    const disabled = await Promise.allSettled([ids.setStatus(null, a.id, 'disabled', 'race', {}), ids.setStatus(null, b.id, 'disabled', 'race', {})]);
    assert.equal(disabled.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(await activeDevs(), 1);

    const survivor = disabled[0].status === 'fulfilled' ? b : a;
    const c = await ids.createAccount({ email: 'race-c@example.com', displayName: 'C', password: PW }, ['developer'], null, {}, 'test');
    const revoked = await Promise.allSettled([ids.revokeRole(null, survivor.id, 'developer', 'race', {}), ids.revokeRole(null, c.id, 'developer', 'race', {})]);
    assert.equal(revoked.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(await activeDevs(), 1);
  });

  it('account search reaches every account, not only the newest page; the summary counts every account', async () => {
    const { c } = await admin('root5@example.com');
    const oldest = (await pool.query('SELECT email FROM app_user ORDER BY created_at LIMIT 1')).rows[0].email as string;
    const page = await c.call('GET', '/api/admin/accounts?limit=1');
    assert.equal(page.body.length, 1);
    assert.notEqual(page.body[0].email, oldest);
    const found = await c.call('GET', `/api/admin/accounts?q=${encodeURIComponent(oldest.slice(0, 6).toUpperCase())}`);
    assert.ok(found.body.some((a: { email: string }) => a.email === oldest));
    const byRole = await c.call('GET', '/api/admin/accounts?q=admin');
    assert.ok(byRole.body.length > 0 && byRole.body.every((a: { roles: string[]; email: string }) => a.roles.includes('admin') || a.email.includes('admin')));
    assert.equal((await c.call('GET', '/api/admin/accounts?q=%25')).body.length, 0, '% is matched literally');
    assert.equal((await c.call('GET', '/api/admin/accounts?limit=501')).status, 400);
    const total = (await pool.query('SELECT count(*)::int AS n FROM app_user')).rows[0].n;
    const summary = await c.call('GET', '/api/admin/accounts/summary');
    assert.equal(summary.status, 200);
    assert.equal(summary.body.total, total);
    const cust = client(base);
    await cust.call('POST', '/api/auth/login', { email: 'ravi@example.com', password: PW });
    assert.equal((await cust.call('GET', '/api/admin/accounts/summary')).status, 403);
  });

  it('screens tolerate role codes this release does not know (a code-only rollback stays usable)', () => {
    const parsed = AccountSchema.parse({ id: '00000000-0000-4000-8000-000000000000', email: 'x@example.com', displayName: 'X', status: 'active', roles: ['member', 'future_role'], createdAt: new Date().toISOString() });
    assert.deepEqual(parsed.roles, ['member']);
    assert.deepEqual(RoleCatalogSchema.parse([{ code: 'member', name: 'Member', privileged: false, description: '' }, { code: 'future_role', name: 'F', privileged: true, description: '' }]).map((r) => r.code), ['member']);
  });
});
