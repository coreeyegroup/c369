import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import { AccountSchema } from '@c369/contracts';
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
    assert.equal(r.body.length, 12);
    assert.deepEqual(r.body.filter((x: { privileged: boolean }) => !x.privileged).map((x: { code: string }) => x.code).sort(), ['customer', 'freelancer', 'member']);
  });
});
