/**
 * Permission options (DEC-16), each with its default and its setting: two-step sign-in required for approvals, the
 * Owner, scopes, amount limits with the Owner threshold, eligible mode with activation. Settings changes are audited
 * and need system.settings.configure. Pure policy functions are tested on their own too.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import { createApp } from '../src/app';
import { migrate } from '../src/db/migrator';
import { IdentityService } from '../src/identity/identity.service';
import { AccessService } from '../src/identity/access.service';
import { currentStep, totpAt } from '../src/identity/mfa';
import { DEFAULT_SETTINGS, amountAllowed, inScope, resolve, type HeldRow } from '../src/identity/policy';
import { MIGRATIONS, client, resetDb, skipNoDb, testConfig } from './helpers';

const PW = 'test-pass-1';
const row = (code: string, extra: Partial<HeldRow> = {}): HeldRow => ({ code, source: 'S', scope: 'all', scope_ref: null, mode: 'always', limit_paise: null, ...extra });

describe('access policy (pure)', () => {
  const s = { ...DEFAULT_SETTINGS, two_step_required: ['refunds.approve'], eligible_permissions: ['payouts.batch.release'] };
  it('two-step and activation withhold permissions; scopes collapse to "all"', () => {
    const rows = [row('refunds.approve'), row('payouts.batch.release'), row('bookings.read', { scope: 'branch', scope_ref: 'Mysuru' }), row('bookings.read', { scope: 'own' }), row('catalog.read', { scope: 'own' }), row('catalog.read')];
    const off = resolve(rows, s, { mfaEnabled: false, activeUntil: null });
    assert.deepEqual(off.withheld, [{ code: 'payouts.batch.release', why: 'activation' }, { code: 'refunds.approve', why: 'two_step' }]);
    assert.deepEqual(off.scopes['bookings.read'], ['branch:Mysuru', 'own']);
    assert.deepEqual(off.scopes['catalog.read'], ['all']);
    const on = resolve(rows, s, { mfaEnabled: true, activeUntil: new Date(Date.now() + 60_000) });
    assert.deepEqual(on.withheld, []);
    const lapsed = resolve(rows, s, { mfaEnabled: true, activeUntil: new Date(Date.now() - 1) });
    assert.deepEqual(lapsed.withheld, [{ code: 'payouts.batch.release', why: 'activation' }]);
    const eligibleSet = resolve([row('catalog.read', { mode: 'eligible' })], s, { mfaEnabled: true, activeUntil: null });
    assert.deepEqual(eligibleSet.withheld, [{ code: 'catalog.read', why: 'activation' }]);
  });
  it('inScope covers a record only by all, own, its region or its branch', () => {
    assert.ok(inScope(['all'], 'u1', {}));
    assert.ok(inScope(['own'], 'u1', { ownerId: 'u1' }));
    assert.ok(!inScope(['own'], 'u1', { ownerId: 'u2' }));
    assert.ok(inScope(['branch:Mysuru'], 'u1', { branch: 'Mysuru' }));
    assert.ok(!inScope(['branch:Mysuru'], 'u1', { branch: 'Bengaluru' }));
    assert.ok(inScope(['region:South'], 'u1', { region: 'South' }));
    assert.ok(!inScope(['region:South', 'own'], 'u1', {}));
    assert.ok(!inScope(undefined, 'u1', {}));
  });
  it('amount limits: the highest limit among sources, no limit wins, the Owner above the threshold', () => {
    const t = { ...DEFAULT_SETTINGS };
    const rows = [row('refunds.approve', { limit_paise: '2500000' }), row('refunds.approve', { source: 'T', limit_paise: '1000000' })];
    const r = resolve(rows, t, { mfaEnabled: true, activeUntil: null });
    assert.deepEqual(amountAllowed('refunds.approve', 2_500_000, rows, r, t, false), { allowed: true });
    assert.equal(amountAllowed('refunds.approve', 2_500_001, rows, r, t, false).allowed, false);
    const open = [row('refunds.approve')];
    const ro = resolve(open, t, { mfaEnabled: true, activeUntil: null });
    assert.match((amountAllowed('refunds.approve', 5_000_001, open, ro, t, false) as { reason: string }).reason, /Owner/);
    assert.deepEqual(amountAllowed('refunds.approve', 5_000_001, open, ro, t, true), { allowed: true });
    assert.equal(amountAllowed('payouts.batch.approve', 1, open, ro, t, true).allowed, false, 'not held');
    // An eligible source that is not activated cannot raise the current allowance.
    const mixed = [row('refunds.approve', { limit_paise: '100' }), row('refunds.approve', { source: 'E', mode: 'eligible' })];
    const rm = resolve(mixed, t, { mfaEnabled: true, activeUntil: null });
    assert.equal(amountAllowed('refunds.approve', 1000, mixed, rm, t, false).allowed, false);
    const rmOn = resolve(mixed, t, { mfaEnabled: true, activeUntil: new Date(Date.now() + 60_000) });
    assert.deepEqual(amountAllowed('refunds.approve', 1000, mixed, rmOn, t, false), { allowed: true });
  });
});

describe('permission options (PostgreSQL)', { skip: skipNoDb }, () => {
  let app: INestApplication;
  let base: string;
  let pool: Pool;
  let ids: IdentityService;
  let access: AccessService;

  before(async () => {
    pool = await resetDb();
    await migrate(pool, MIGRATIONS);
    app = await createApp(testConfig());
    app.useLogger(false);
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
    ids = app.get(IdentityService);
    access = app.get(AccessService);
  });
  after(async () => {
    await app.close();
    await pool.end();
  });

  const person = async (username: string, roles: Parameters<IdentityService['createAccount']>[1]) => {
    const account = await ids.createAccount({ username, displayName: username, password: PW }, roles, null, {}, 'test');
    const c = client(base);
    assert.equal((await c.call('POST', '/api/auth/login', { login: username, password: PW })).status, 200);
    return { account, c };
  };
  /** Turns on two-step sign-in; returns recovery codes for later code prompts (each works once). */
  const twoStep = async (c: ReturnType<typeof client>): Promise<string[]> => {
    const setup = await c.call('POST', '/api/auth/mfa/setup');
    const confirm = await c.call('POST', '/api/auth/mfa/confirm', { code: totpAt(setup.body.secret, currentStep()) });
    assert.equal(confirm.status, 200);
    return confirm.body.recoveryCodes;
  };

  it('defaults: settings as recorded in DEC-16; Owner and Payout releaser are built-in sets', async () => {
    const { c } = await person('dev.a', ['developer']);
    const s = (await c.call('GET', '/api/access/settings')).body.values;
    assert.deepEqual(s.scope_levels, ['all', 'own']);
    assert.equal(s.owner_approval_above_paise, 5_000_000);
    assert.deepEqual(s.eligible_permissions, ['payouts.batch.release']);
    assert.equal(s.activation_max_hours, 8);
    assert.ok(s.two_step_required.includes('access.sets.approve') && s.two_step_required.includes('payouts.batch.release') && s.two_step_required.includes('members.kyc.reveal'));
    assert.ok(s.two_step_required.every((code: string) => /\.(approve|release|reveal)$/.test(code)));
    const sets = (await c.call('GET', '/api/access/sets')).body;
    const owner = sets.find((x: { roleCode: string }) => x.roleCode === 'owner');
    assert.ok(owner.permissions.includes('payouts.batch.approve') && owner.permissions.includes('access.assignments.approve'));
    assert.ok(!owner.permissions.some((p: string) => /\.(prepare|release|draft|request)$/.test(p)), 'the Owner approves; it never prepares or releases');
    assert.deepEqual(sets.find((x: { roleCode: string }) => x.roleCode === 'payout_releaser').permissions, ['payouts.batch.release', 'payouts.read']);
  });

  it('two-step sign-in is required for approvals by default; switching it on makes them usable', async () => {
    const { c } = await person('dev.b', ['developer']);
    const me = (await c.call('GET', '/api/auth/me')).body;
    assert.ok(me.withheld.some((w: { code: string; why: string }) => w.code === 'access.sets.approve' && w.why === 'two_step'));
    assert.ok(!me.permissions.includes('access.sets.approve'));
    assert.ok(me.permissions.includes('access.users.create'), 'everything else keeps working');
    const { c: admin } = await person('admin.b', ['admin']);
    const set = await admin.call('POST', '/api/access/sets', { name: 'Tour reader B', permissions: ['catalog.read'], note: 'tours' });
    const decide = () => c.call('POST', `/api/access/sets/${set.body.id}/versions/${set.body.pending.versionId}/decision`, { approve: true, note: 'approved' });
    assert.equal((await decide()).status, 403);
    await twoStep(c);
    assert.equal((await decide()).status, 201);
  });

  it('settings change only with system.settings.configure, validated, audited with before and after', async () => {
    const { c: dev } = await person('dev.c', ['developer']);
    const { c: admin } = await person('admin.c', ['admin']);
    assert.equal((await admin.call('PUT', '/api/access/settings', { key: 'activation_max_hours', value: 4, reason: 'shorter' })).status, 403);
    assert.equal((await dev.call('PUT', '/api/access/settings', { key: 'activation_max_hours', value: 48, reason: 'too long' })).status, 400);
    assert.equal((await dev.call('PUT', '/api/access/settings', { key: 'scope_levels', value: ['own'], reason: 'no all' })).status, 400);
    assert.equal((await dev.call('PUT', '/api/access/settings', { key: 'eligible_permissions', value: ['payouts.nonsense'], reason: 'bad' })).status, 400);
    const ok = await dev.call('PUT', '/api/access/settings', { key: 'activation_max_hours', value: 4, reason: 'shorter cover' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.values.activation_max_hours, 4);
    const log = await pool.query(`SELECT reason, details FROM audit_event WHERE action = 'access.setting_changed' ORDER BY id DESC LIMIT 1`);
    assert.deepEqual(log.rows[0].details, { key: 'activation_max_hours', before: 8, after: 4 });
    await dev.call('PUT', '/api/access/settings', { key: 'activation_max_hours', value: 8, reason: 'back to default' });
  });

  it('the Owner: only a Developer gives the role; the Owner approves power over access like a Developer', async () => {
    const { c: dev } = await person('dev.d', ['developer']);
    const { c: admin } = await person('admin.d', ['admin']);
    const { account: own } = await person('owner.d', ['customer']);
    assert.equal((await admin.call('POST', `/api/admin/accounts/${own.id}/roles`, { role: 'owner', reason: 'owner' })).status, 403);
    await twoStep(dev);
    assert.equal((await dev.call('POST', `/api/admin/accounts/${own.id}/roles`, { role: 'owner', reason: 'business owner' })).status, 201);
    const ownerC = client(base);
    await ownerC.call('POST', '/api/auth/login', { login: 'owner.d', password: PW });
    await twoStep(ownerC);
    const set = await admin.call('POST', '/api/access/sets', { name: 'Account reader D', permissions: ['access.users.read'], note: 'reads accounts' });
    const r = await ownerC.call('POST', `/api/access/sets/${set.body.id}/versions/${set.body.pending.versionId}/decision`, { approve: true, note: 'approved' });
    assert.equal(r.status, 201);
    // Office admins cannot change the Owner's account.
    assert.equal((await admin.call('POST', `/api/admin/accounts/${own.id}/status`, { status: 'disabled', reason: 'try' })).status, 403);
  });

  it('scopes: off levels are refused; when switched on, region and branch need a name and show in effective access', async () => {
    const { c: dev } = await person('dev.e', ['developer']);
    const { c: admin } = await person('admin.e', ['admin']);
    const { account: desk } = await person('desk.e', ['customer']);
    await twoStep(dev);
    const set = await admin.call('POST', '/api/access/sets', { name: 'Booking viewer E', permissions: ['bookings.read'], note: 'branch desk' });
    await dev.call('POST', `/api/access/sets/${set.body.id}/versions/${set.body.pending.versionId}/decision`, { approve: true, note: 'approved' });
    const ask = (body: Record<string, unknown>) => admin.call('POST', '/api/access/assignments', { login: 'desk.e', setId: set.body.id, reason: 'branch desk', ...body });
    const off = await ask({ scope: 'branch', scopeRef: 'Mysuru' });
    assert.equal(off.status, 400);
    assert.match(off.body.message, /switched off/);
    assert.equal((await dev.call('PUT', '/api/access/settings', { key: 'scope_levels', value: ['all', 'branch', 'own'], reason: 'second office' })).status, 200);
    assert.equal((await ask({ scope: 'branch' })).status, 400);
    assert.equal((await ask({ scope: 'own', scopeRef: 'x' })).status, 400);
    const req = await ask({ scope: 'branch', scopeRef: 'Mysuru' });
    assert.equal(req.status, 201);
    assert.equal(req.body.scopeRef, 'Mysuru');
    await dev.call('POST', `/api/access/assignments/${req.body.id}/decision`, { approve: true, note: 'approved' });
    const eff = (await dev.call('GET', `/api/access/effective/${desk.id}`)).body;
    assert.deepEqual(eff.permissions.find((p: { code: string }) => p.code === 'bookings.read').scopes, ['branch:Mysuru']);
    await dev.call('PUT', '/api/access/settings', { key: 'scope_levels', value: ['all', 'own'], reason: 'back to default' });
  });

  it('amount limits: only on money permissions in the set; checked with the Owner threshold', async () => {
    const { c: dev } = await person('dev.f', ['developer']);
    const { c: admin } = await person('admin.f', ['admin']);
    const { account: fin } = await person('fin.f', ['customer']);
    const fc = client(base);
    await fc.call('POST', '/api/auth/login', { login: 'fin.f', password: PW });
    await twoStep(dev);
    await twoStep(fc);
    assert.equal((await admin.call('POST', '/api/access/sets', { name: 'Bad limit', permissions: ['catalog.read'], limits: { 'catalog.read': 100 }, note: 'x' })).status, 400);
    assert.equal((await admin.call('POST', '/api/access/sets', { name: 'Bad limit 2', permissions: ['refunds.approve'], limits: { 'payouts.batch.approve': 100 }, note: 'x' })).status, 400);
    const set = await admin.call('POST', '/api/access/sets', { name: 'Small refunds', permissions: ['refunds.approve'], limits: { 'refunds.approve': 2_500_000 }, note: 'desk refunds up to 25k' });
    assert.equal(set.status, 201);
    assert.deepEqual(set.body.pending.limits, { 'refunds.approve': 2_500_000 });
    await dev.call('POST', `/api/access/sets/${set.body.id}/versions/${set.body.pending.versionId}/decision`, { approve: true, note: 'approved' });
    const req = await admin.call('POST', '/api/access/assignments', { login: 'fin.f', setId: set.body.id, reason: 'refund desk' });
    await dev.call('POST', `/api/access/assignments/${req.body.id}/decision`, { approve: true, note: 'approved' });
    const chk = async (paise: number) => (await dev.call('GET', `/api/access/amount-check?userId=${fin.id}&code=refunds.approve&paise=${paise}`)).body;
    assert.deepEqual(await chk(2_500_000), { allowed: true });
    assert.equal((await chk(2_500_001)).allowed, false);
    assert.equal((await access.checkAmount(fin.id, 'refunds.approve', 2_000_000)).allowed, true);
    assert.equal((await dev.call('GET', `/api/access/amount-check?userId=${fin.id}&code=refunds.approve&paise=1.5`)).status, 400);
  });

  it('eligible mode: payout release works only while activated with a two-step code, a reason and a time limit', async () => {
    const { c: rel } = await person('rel.g', ['payout_releaser']);
    let me = (await rel.call('GET', '/api/auth/me')).body;
    assert.deepEqual(me.withheld, [{ code: 'payouts.batch.release', why: 'two_step' }]);
    assert.equal((await rel.call('POST', '/api/access/activation', { hours: 2, reason: 'release batch 12', code: '123456' })).status, 403);
    const codes = await twoStep(rel);
    me = (await rel.call('GET', '/api/auth/me')).body;
    assert.deepEqual(me.withheld, [{ code: 'payouts.batch.release', why: 'activation' }]);
    assert.equal((await rel.call('POST', '/api/access/activation', { hours: 9, reason: 'too long', code: codes[0] })).status, 400);
    assert.equal((await rel.call('POST', '/api/access/activation', { hours: 2, reason: 'release batch 12', code: '000000' })).status, 403);
    const on = await rel.call('POST', '/api/access/activation', { hours: 2, reason: 'release batch 12', code: codes[1] });
    assert.equal(on.status, 200);
    assert.ok(on.body.activeUntil);
    me = (await rel.call('GET', '/api/auth/me')).body;
    assert.ok(me.permissions.includes('payouts.batch.release'));
    assert.deepEqual(me.withheld, []);
    const log = await pool.query(`SELECT reason, details FROM audit_event WHERE action = 'access.activated' ORDER BY id DESC LIMIT 1`);
    assert.equal(log.rows[0].reason, 'release batch 12');
    assert.equal((await rel.call('POST', '/api/access/activation/end')).status, 200);
    me = (await rel.call('GET', '/api/auth/me')).body;
    assert.ok(!me.permissions.includes('payouts.batch.release'));
    assert.equal((await rel.call('POST', '/api/access/activation', { hours: 2, reason: 'again', code: codes[1] })).status, 403, 'a recovery code works once');
  });

  it('eligible mode per assignment: a set given as eligible works only while activated', async () => {
    const { c: dev } = await person('dev.h', ['developer']);
    const { c: admin } = await person('admin.h', ['admin']);
    const { c: user } = await person('user.h', ['customer']);
    await twoStep(dev);
    const codes = await twoStep(user);
    const set = await admin.call('POST', '/api/access/sets', { name: 'Audit reader H', permissions: ['audit.read'], note: 'audits' });
    await dev.call('POST', `/api/access/sets/${set.body.id}/versions/${set.body.pending.versionId}/decision`, { approve: true, note: 'approved' });
    const req = await admin.call('POST', '/api/access/assignments', { login: 'user.h', setId: set.body.id, reason: 'audit on demand', mode: 'eligible' });
    assert.equal(req.body.mode, 'eligible');
    await dev.call('POST', `/api/access/assignments/${req.body.id}/decision`, { approve: true, note: 'approved' });
    assert.equal((await user.call('GET', '/api/admin/audit')).status, 403);
    const stored = await pool.query('SELECT status FROM access_assignment WHERE id = $1', [req.body.id]);
    assert.equal(stored.rows[0].status, 'conditional', 'an older release (reads only "active") never treats it as always on');
    assert.equal((await dev.call('GET', '/api/access/assignments?status=active')).body.some((x: { id: string }) => x.id === req.body.id), true);
    await user.call('POST', '/api/access/activation', { hours: 1, reason: 'monthly audit', code: codes[0] });
    assert.equal((await user.call('GET', '/api/admin/audit')).status, 200);
  });

  it('activation codes respect the sign-in lock', async () => {
    const { account, c } = await person('rel.lock', ['payout_releaser']);
    const codes = await twoStep(c);
    await pool.query(`UPDATE app_user SET locked_until = now() + interval '15 minutes' WHERE id = $1`, [account.id]);
    assert.equal((await c.call('POST', '/api/access/activation', { hours: 1, reason: 'try while locked', code: codes[0] })).status, 403);
    await pool.query('UPDATE app_user SET locked_until = NULL WHERE id = $1', [account.id]);
    assert.equal((await c.call('POST', '/api/access/activation', { hours: 1, reason: 'after the lock', code: codes[0] })).status, 200, 'the code was not used up while locked');
  });
});
