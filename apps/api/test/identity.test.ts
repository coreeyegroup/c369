import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import { AccountSchema, ROLE_CODES, RoleCatalogSchema, classifyLogin, normaliseMobile } from '@c369/contracts';
import { createApp } from '../src/app';
import { migrate } from '../src/db/migrator';
import { DatabaseService } from '../src/db/database.service';
import { IdentityService } from '../src/identity/identity.service';
import { currentStep, fromBase32, matchTotp, totpAt } from '../src/identity/mfa';
import { MIGRATIONS, client, resetDb, skipNoDb, testConfig } from './helpers';

const PW = 'a long enough passphrase';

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

  it('people change their own name, mobile and email with their password; the audit log masks them', async () => {
    const c = client(base);
    const reg = (await c.call('POST', '/api/auth/register', { email: 'details@example.com', displayName: 'Detials', password: PW })).body;
    const other = client(base);
    await other.call('POST', '/api/auth/register', { mobile: '98111 22334', displayName: 'Other', password: PW });
    const put = (body: object) => c.call('POST', '/api/auth/details', { currentPassword: PW, ...body });
    assert.equal((await client(base).call('POST', '/api/auth/details', { currentPassword: PW, displayName: 'X' })).status, 401);
    assert.equal((await put({ currentPassword: 'wrong', displayName: 'X' })).status, 403);
    assert.equal((await pool.query('SELECT failed_logins FROM app_user WHERE id = $1', [reg.id])).rows[0].failed_logins, 1);
    const taken = await put({ mobile: '+91 98111 22334' });
    assert.equal(taken.status, 409);
    assert.match(taken.body.message, /mobile number/);
    assert.equal((await put({ email: '' })).status, 400, 'one way to sign in must stay');
    assert.equal((await put({ mobile: 'abc' })).status, 400);
    assert.equal((await put({ displayName: '  ' })).status, 400);
    const ok = await put({ displayName: 'Details', email: 'New.Details@Example.com', mobile: '98111 22335', username: 'sneaky', roles: ['admin'] });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.deepEqual([ok.body.displayName, ok.body.email, ok.body.mobile, ok.body.username, ok.body.roles], ['Details', 'new.details@example.com', '+919811122335', null, ['customer']]);
    assert.equal((await put({ email: '' })).body.email, null);
    assert.equal((await client(base).call('POST', '/api/auth/login', { login: '9811122335', password: PW })).status, 200);
    assert.equal((await client(base).call('POST', '/api/auth/login', { login: 'details@example.com', password: PW })).status, 401);
    const { rows } = await pool.query("SELECT details FROM audit_event WHERE entity_id = $1 AND action = 'account.details_changed' ORDER BY id", [reg.id]);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows[0].details.changed.map((x: { field: string }) => x.field), ['display_name', 'email', 'mobile']);
    assert.ok(!JSON.stringify(rows).includes('details@') && !JSON.stringify(rows).includes('98111'));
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

  it('an administrator corrects details with a reason, but not their own or a Developer\'s', async () => {
    const { account: self, c } = await admin('details-admin@example.com');
    const target = await ids.createAccount({ email: 'fixme@example.com', displayName: 'Fix', password: PW }, ['customer'], null, {}, 'test');
    const dev = await ids.createAccount({ email: 'details-dev@example.com', displayName: 'Dev', password: PW }, ['developer'], null, {}, 'test');
    const url = (id: string) => `/api/admin/accounts/${id}/details`;
    assert.equal((await c.call('POST', url(target.id), { displayName: 'No reason' })).status, 400);
    const ok = await c.call('POST', url(target.id), { email: 'fixed@example.com', username: 'Fixed.One', reason: 'typed wrongly at the counter' });
    assert.ok(ok.status < 300, JSON.stringify(ok.body));
    assert.deepEqual([ok.body.displayName, ok.body.email, ok.body.username], ['Fix', 'fixed@example.com', 'fixed.one']);
    assert.equal((await c.call('POST', url(self.id), { displayName: 'Me', reason: 'testing' })).status, 403);
    assert.equal((await c.call('POST', url(dev.id), { displayName: 'Dev 2', reason: 'testing' })).status, 403);
    const cust = client(base);
    await cust.call('POST', '/api/auth/login', { login: 'fixed.one', password: PW });
    assert.equal((await cust.call('POST', url(self.id), { displayName: 'Hack', reason: 'testing' })).status, 403);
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
    assert.equal(r.body.length, ROLE_CODES.length);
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

  it('recognises Member IDs, mobile numbers, emails and user IDs typed in one box', () => {
    assert.equal(normaliseMobile('98765 43210'), '+919876543210');
    assert.equal(normaliseMobile('098765-43210'), '+919876543210');
    assert.equal(normaliseMobile('+91 98765 43210'), '+919876543210');
    assert.equal(normaliseMobile('919876543210'), '+919876543210');
    assert.equal(normaliseMobile('+1 (415) 555-0100'), '+14155550100');
    assert.equal(normaliseMobile('12345'), null);
    assert.deepEqual(classifyLogin(' m000012 '), { kind: 'memberId', value: 'M000012' });
    assert.deepEqual(classifyLogin('Admin.C369'), { kind: 'username', value: 'admin.c369' });
    assert.deepEqual(classifyLogin('A@B.in'), { kind: 'email', value: 'a@b.in' });
    assert.equal(classifyLogin('no spaces allowed')?.kind, undefined);
  });

  it('signs in with user ID, mobile number, Member ID or email; 6 characters is the shortest password', async () => {
    const c = client(base);
    assert.equal((await c.call('POST', '/api/auth/register', { mobile: '98450 12345', displayName: 'Short', password: '12345' })).status, 400);
    const reg = await c.call('POST', '/api/auth/register', { mobile: '98450 12345', displayName: 'Mobile only', password: '123456' });
    assert.equal(reg.status, 201);
    assert.equal(reg.body.mobile, '+919845012345');
    assert.equal(reg.body.email, null);
    assert.equal((await c.call('POST', '/api/auth/register', { mobile: '+91 98450-12345', displayName: 'Again', password: '123456' })).status, 409);
    assert.equal((await c.call('POST', '/api/auth/register', { displayName: 'Nothing', password: '123456' })).status, 400);

    const u = await ids.createAccount({ username: 'ops.desk', email: 'desk@example.com', mobile: '+919000000001', displayName: 'Desk', password: 'coreeye' }, ['member'], null, {}, 'test');
    assert.match(u.memberId!, /^M\d{6}$/);
    for (const login of ['ops.desk', 'OPS.DESK', '90000 00001', '+919000000001', 'desk@example.com', u.memberId!.toLowerCase()]) {
      const r = await client(base).call('POST', '/api/auth/login', { login, password: 'coreeye' });
      assert.equal(r.status, 200, login);
      assert.equal(r.body.id, u.id);
    }
    const unknown = await client(base).call('POST', '/api/auth/login', { login: 'M999999', password: 'coreeye' });
    const nonsense = await client(base).call('POST', '/api/auth/login', { login: 'not an id!', password: 'coreeye' });
    assert.equal(unknown.status, 401);
    assert.deepEqual(nonsense.body, unknown.body);
  });

  it('Member IDs are given with the Member role, once, and never reused', async () => {
    const a = await ids.createAccount({ email: 'later.member@example.com', displayName: 'Later', password: PW }, ['customer'], null, {}, 'test');
    assert.equal(a.memberId, null);
    const granted = await ids.grantRole(null, a.id, 'member', 'joins', {});
    assert.match(granted.memberId!, /^M\d{6}$/);
    await ids.revokeRole(null, a.id, 'member', 'leaves', {});
    const again = await ids.grantRole(null, a.id, 'member', 'rejoins', {});
    assert.equal(again.memberId, granted.memberId);
    const other = await ids.createAccount({ email: 'next.member@example.com', displayName: 'Next', password: PW }, ['member'], null, {}, 'test');
    assert.ok(Number(other.memberId!.slice(1)) > Number(granted.memberId!.slice(1)));
  });

  it('a temporary password allows only "me" and a password change; the change ends other sessions', async () => {
    const { c } = await admin('root6@example.com');
    const made = await c.call('POST', '/api/admin/accounts', { username: 'temp.staff', displayName: 'Temp', roles: ['support'], reason: 'new hire' });
    assert.equal(made.status, 201);
    assert.equal(made.body.account.mustChangePassword, true);
    const t = client(base);
    const other = client(base);
    assert.equal((await t.call('POST', '/api/auth/login', { login: 'temp.staff', password: made.body.oneTimePassword })).body.mustChangePassword, true);
    await other.call('POST', '/api/auth/login', { login: 'temp.staff', password: made.body.oneTimePassword });
    assert.equal((await t.call('GET', '/api/auth/me')).status, 200);
    const blocked = await t.call('GET', `/api/accounts/${made.body.account.id}`);
    assert.equal(blocked.status, 403);
    assert.match(blocked.body.message, /temporary password/);
    assert.equal((await t.call('POST', '/api/auth/password', { currentPassword: 'wrong', newPassword: 'newpass1' })).status, 403);
    assert.equal((await t.call('POST', '/api/auth/password', { currentPassword: made.body.oneTimePassword, newPassword: '12345' })).status, 400);
    const changed = await t.call('POST', '/api/auth/password', { currentPassword: made.body.oneTimePassword, newPassword: 'newpass1' });
    assert.equal(changed.status, 200);
    assert.equal(changed.body.mustChangePassword, false);
    assert.equal((await t.call('GET', `/api/accounts/${made.body.account.id}`)).status, 200);
    assert.equal((await other.call('GET', '/api/auth/me')).status, 401, 'the other session ended');

    const reset = await c.call('POST', `/api/admin/accounts/${made.body.account.id}/password-reset`, { reason: 'forgot it' });
    assert.equal(reset.status, 201);
    assert.equal((await t.call('GET', '/api/auth/me')).status, 401, 'reset ends sessions');
    const again = await client(base).call('POST', '/api/auth/login', { login: 'temp.staff', password: reset.body.oneTimePassword });
    assert.equal(again.body.mustChangePassword, true);
  });

  it('TOTP matches RFC 6238 test vectors', () => {
    // RFC 6238 Appendix B, SHA-1 secret "12345678901234567890"; 8-digit values there, last 6 digits here.
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    assert.equal(fromBase32(secret).toString(), '12345678901234567890');
    assert.equal(totpAt(secret, Math.floor(59 / 30)), '287082');
    assert.equal(totpAt(secret, Math.floor(1111111109 / 30)), '081804');
    assert.equal(totpAt(secret, Math.floor(1234567890 / 30)), '005924');
    assert.equal(matchTotp(secret, totpAt(secret, currentStep() + 2)), null, 'two steps away is refused');
  });

  it('optional two-step sign-in: setup, code at sign-in, no reuse, recovery codes once, turn off, staff reset', async () => {
    const acc = await ids.createAccount({ email: 'twostep@example.com', displayName: 'Two', password: PW }, ['customer'], null, {}, 'test');
    const c = client(base);
    await c.call('POST', '/api/auth/login', { login: 'twostep@example.com', password: PW });
    const setup = await c.call('POST', '/api/auth/mfa/setup');
    assert.equal(setup.status, 200);
    assert.match(setup.body.otpauthUrl, /^otpauth:\/\/totp\/LinkUp369%3Atwostep%40example\.com\?secret=[A-Z2-7]{32}&issuer=LinkUp369/);
    assert.match(setup.body.qrDataUrl, /^data:image\/png;base64,/);
    const { rows } = await pool.query('SELECT totp_secret FROM app_user WHERE id = $1', [acc.id]);
    assert.ok(!rows[0].totp_secret.includes(setup.body.secret), 'stored encrypted');
    assert.equal((await c.call('POST', '/api/auth/mfa/confirm', { code: '000000' === totpAt(setup.body.secret, currentStep()) ? '111111' : '000000' })).status, 400);
    const confirmStep = currentStep(); // reused below, so a 30-second boundary between the two calls cannot flip the result
    const confirm = await c.call('POST', '/api/auth/mfa/confirm', { code: totpAt(setup.body.secret, confirmStep) });
    assert.equal(confirm.status, 200);
    assert.equal(confirm.body.recoveryCodes.length, 10);
    assert.equal((await c.call('GET', '/api/auth/me')).body.mfaEnabled, true);

    // Sign-in now needs the code; the password alone gives no session.
    const d = client(base);
    const step1 = await d.call('POST', '/api/auth/login', { login: 'twostep@example.com', password: PW });
    assert.deepEqual(step1.body, { mfaRequired: true });
    assert.match(step1.setCookie!, /c369_mfa=.+; Max-Age=300; Path=\/api\/auth; .*HttpOnly; SameSite=Strict/);
    assert.ok(!/c369_session=/.test(step1.setCookie!));
    assert.equal((await d.call('GET', '/api/auth/me')).status, 401);
    const sameStep = totpAt(setup.body.secret, confirmStep);
    assert.equal((await d.call('POST', '/api/auth/login/code', { code: sameStep })).status, 401, 'the code used to confirm cannot be used again');
    const recovery = confirm.body.recoveryCodes[0];
    const ok = await d.call('POST', '/api/auth/login/code', { code: recovery.toUpperCase() });
    assert.equal(ok.status, 200);
    assert.equal((await d.call('GET', '/api/auth/me')).status, 200);
    const e = client(base);
    await e.call('POST', '/api/auth/login', { login: 'twostep@example.com', password: PW });
    assert.equal((await e.call('POST', '/api/auth/login/code', { code: recovery })).status, 401, 'a recovery code works once');
    assert.equal((await client(base).call('POST', '/api/auth/login/code', { code: '123456' })).status, 401, 'no challenge, no session');

    // Turning it off needs the password and a code.
    assert.equal((await d.call('POST', '/api/auth/mfa/disable', { password: 'wrong', code: confirm.body.recoveryCodes[1] })).status, 403);
    const off = await d.call('POST', '/api/auth/mfa/disable', { password: PW, code: confirm.body.recoveryCodes[1] });
    assert.equal(off.status, 200);
    assert.equal(off.body.mfaEnabled, false);
    assert.equal((await client(base).call('POST', '/api/auth/login', { login: 'twostep@example.com', password: PW })).body.id, acc.id);

    // Staff reset for a lost phone.
    await d.call('POST', '/api/auth/mfa/setup');
    const s2 = (await pool.query('SELECT totp_secret FROM app_user WHERE id = $1', [acc.id])).rows[0].totp_secret;
    assert.ok(s2);
    await ids.mfaReset(null, acc.id, 'lost phone', {});
    assert.equal((await ids.account(acc.id))!.mfaEnabled, false);
    const audit = await pool.query(`SELECT action FROM audit_event WHERE entity_id = $1 AND action LIKE 'mfa.%' ORDER BY id`, [acc.id]);
    assert.deepEqual(audit.rows.map((r) => r.action), ['mfa.setup_started', 'mfa.enabled', 'mfa.disabled', 'mfa.setup_started', 'mfa.reset']);
  });

  it('a code step started before a password change or reset cannot finish afterwards', async () => {
    const acc = await ids.createAccount({ email: 'stale@example.com', displayName: 'S', password: PW }, ['customer'], null, {}, 'test');
    const c = client(base);
    await c.call('POST', '/api/auth/login', { login: 'stale@example.com', password: PW });
    const setup = await c.call('POST', '/api/auth/mfa/setup');
    await c.call('POST', '/api/auth/mfa/confirm', { code: totpAt(setup.body.secret, currentStep()) });
    const confirmCodes = await pool.query('SELECT count(*)::int AS n FROM mfa_recovery_code WHERE user_id = $1', [acc.id]);
    assert.equal(confirmCodes.rows[0].n, 10);
    const attacker = client(base);
    assert.deepEqual((await attacker.call('POST', '/api/auth/login', { login: 'stale@example.com', password: PW })).body, { mfaRequired: true });
    assert.equal((await c.call('POST', '/api/auth/password', { currentPassword: PW, newPassword: 'brand new pw' })).status, 200);
    assert.equal((await attacker.call('POST', '/api/auth/login/code', { code: totpAt(setup.body.secret, currentStep() + 1) })).status, 401);
    const again = client(base);
    await again.call('POST', '/api/auth/login', { login: 'stale@example.com', password: 'brand new pw' });
    await ids.resetPassword(acc.id, 'temporary1', 'test');
    assert.equal((await again.call('POST', '/api/auth/login/code', { code: totpAt(setup.body.secret, currentStep() + 1) })).status, 401);
  });

  it('wrong authenticator codes count towards the account lock', async () => {
    const acc = await ids.createAccount({ email: 'codelock@example.com', displayName: 'CL', password: PW }, ['customer'], null, {}, 'test');
    const c = client(base);
    await c.call('POST', '/api/auth/login', { login: 'codelock@example.com', password: PW });
    const setup = await c.call('POST', '/api/auth/mfa/setup');
    await c.call('POST', '/api/auth/mfa/confirm', { code: totpAt(setup.body.secret, currentStep()) });
    for (let i = 0; i < 5; i++) {
      const d = client(base);
      await d.call('POST', '/api/auth/login', { login: 'codelock@example.com', password: PW });
      await d.call('POST', '/api/auth/login/code', { code: 'aaaa-bbbb-cccc' });
    }
    const after = await client(base).call('POST', '/api/auth/login', { login: 'codelock@example.com', password: PW });
    assert.equal(after.status, 401, 'locked');
    assert.ok((await pool.query('SELECT locked_until FROM app_user WHERE id = $1', [acc.id])).rows[0].locked_until);
  });

  it('screens tolerate role codes this release does not know (a code-only rollback stays usable)', () => {
    const parsed = AccountSchema.parse({ id: '00000000-0000-4000-8000-000000000000', email: 'x@example.com', displayName: 'X', status: 'active', roles: ['member', 'future_role'], createdAt: new Date().toISOString() });
    assert.deepEqual(parsed.roles, ['member']);
    assert.deepEqual(RoleCatalogSchema.parse([{ code: 'member', name: 'Member', privileged: false, description: '' }, { code: 'future_role', name: 'F', privileged: true, description: '' }]).map((r) => r.code), ['member']);
  });
});
