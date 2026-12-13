/**
 * Permission sets and access assignments (DEC-15): the catalogue matches the database, routes check permissions,
 * nobody approves their own set or access, conflicting duties are refused, power over access needs a Developer,
 * end dates take effect without a deploy, and effective access says where each permission comes from.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import { PERMISSION_CODES } from '@c369/contracts';
import { createApp } from '../src/app';
import { migrate } from '../src/db/migrator';
import { IdentityService } from '../src/identity/identity.service';
import { MIGRATIONS, client, resetDb, skipNoDb, testConfig } from './helpers';

const PW = 'test-pass-1';

describe('permission sets and access (PostgreSQL)', { skip: skipNoDb }, () => {
  let app: INestApplication;
  let base: string;
  let pool: Pool;
  let ids: IdentityService;

  before(async () => {
    pool = await resetDb();
    await migrate(pool, MIGRATIONS);
    // These tests are about sets and approvals; the two-step rule (default: on for every approve) has its own suite.
    await pool.query(`UPDATE access_setting SET value = '[]' WHERE key = 'two_step_required'`);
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

  const person = async (username: string, roles: Parameters<IdentityService['createAccount']>[1]) => {
    const account = await ids.createAccount({ username, displayName: username, password: PW }, roles, null, {}, 'test');
    const c = client(base);
    assert.equal((await c.call('POST', '/api/auth/login', { login: username, password: PW })).status, 200);
    return { account, c };
  };

  it('the permission table holds exactly the code catalogue; built-in sets mirror the staff roles', async () => {
    const { rows } = await pool.query('SELECT code FROM permission ORDER BY code');
    assert.deepEqual(rows.map((r) => r.code), [...PERMISSION_CODES].sort());
    const sets = await pool.query(`SELECT role_code FROM permission_set WHERE built_in ORDER BY role_code`);
    const staff = await pool.query(`SELECT code FROM role WHERE privileged ORDER BY code`);
    assert.deepEqual(sets.rows.map((r) => r.role_code), staff.rows.map((r) => r.code));
    const none = await pool.query(`SELECT code FROM permission WHERE code ~ '(enrol|recruit|placement).*(fee|reward|bonus)'`);
    assert.equal(none.rowCount, 0, 'no permission exists for enrolment, recruitment or placement money');
  });

  it('"me" lists permissions; routes check permissions; support reads one account but not the list', async () => {
    const { account: sup, c } = await person('sup.one', ['support']);
    const me = await c.call('GET', '/api/auth/me');
    assert.ok(me.body.permissions.includes('accounts.record.read'));
    assert.ok(!me.body.permissions.includes('access.users.read'));
    const other = await ids.createAccount({ username: 'cust.one', displayName: 'C', password: PW }, ['customer'], null, {}, 'test');
    assert.equal((await c.call('GET', `/api/accounts/${other.id}`)).status, 200);
    assert.equal((await c.call('GET', '/api/admin/accounts')).status, 403);
    assert.equal((await c.call('GET', '/api/access/sets')).status, 403);
    assert.ok(sup.id);
  });

  it('custom set: submitted, approved by someone else, then requested, approved, effective and removable', async () => {
    const { c: dev } = await person('dev.one', ['developer']);
    const { c: admin } = await person('admin.one', ['admin']);
    const { account: clerk, c: clerkC } = await person('clerk.one', ['customer']);

    const made = await admin.call('POST', '/api/access/sets', { name: 'Audit reader', description: 'Reads the audit log', permissions: ['audit.read', 'access.users.read'], note: 'office audit desk' });
    assert.equal(made.status, 201);
    assert.equal(made.body.publishedVersion, null);
    assert.equal(made.body.pending.status, 'submitted');
    const versionId = made.body.pending.versionId;
    assert.equal((await admin.call('POST', `/api/access/sets/${made.body.id}/versions/${versionId}/decision`, { approve: true, note: 'looks fine' })).status, 403, 'not your own');
    const { c: admin2 } = await person('admin.two', ['admin']);
    const byAdmin = await admin2.call('POST', `/api/access/sets/${made.body.id}/versions/${versionId}/decision`, { approve: true, note: 'looks fine' });
    assert.equal(byAdmin.status, 403, 'access.* in the set needs a Developer');
    assert.match(byAdmin.body.message, /Developer/);
    const ok = await dev.call('POST', `/api/access/sets/${made.body.id}/versions/${versionId}/decision`, { approve: true, note: 'approved' });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.publishedVersion, 1);
    assert.deepEqual(ok.body.permissions, ['access.users.read', 'audit.read']);

    const req = await admin.call('POST', '/api/access/assignments', { login: 'clerk.one', setId: made.body.id, validTo: '', reason: 'audit desk cover' });
    assert.equal(req.status, 201);
    assert.equal(req.body.status, 'pending');
    assert.equal((await clerkC.call('GET', '/api/admin/audit')).status, 403, 'pending gives nothing');
    assert.equal((await admin.call('POST', `/api/access/assignments/${req.body.id}/decision`, { approve: true, note: 'approved' })).status, 403, 'requester cannot approve');
    assert.equal((await admin2.call('POST', `/api/access/assignments/${req.body.id}/decision`, { approve: true, note: 'approved' })).status, 403, 'power over access → Developer');
    assert.equal((await dev.call('POST', `/api/access/assignments/${req.body.id}/decision`, { approve: true, note: 'approved' })).status, 201);
    assert.equal((await clerkC.call('GET', '/api/admin/audit')).status, 200, 'takes effect on the next request');

    const eff = await dev.call('GET', `/api/access/effective/${clerk.id}`);
    assert.deepEqual(eff.body.permissions.find((p: { code: string }) => p.code === 'audit.read').sources, ['Audit reader']);
    assert.equal((await admin.call('POST', `/api/access/assignments/${req.body.id}/revoke`, { reason: 'cover ended' })).status, 201);
    assert.equal((await clerkC.call('GET', '/api/admin/audit')).status, 403);
    const log = await pool.query(`SELECT action FROM audit_event WHERE action LIKE 'access.%' ORDER BY id`);
    assert.deepEqual(log.rows.map((r) => r.action), ['access.set_submitted', 'access.set_published', 'access.assignment_requested', 'access.assignment_approved', 'access.assignment_revoked']);
  });

  it('office admins approve sets without power over access; nobody approves their own access', async () => {
    const { c: admin } = await person('admin.three', ['admin']);
    const { account: admin4, c: admin4c } = await person('admin.four', ['admin']);
    const set = await admin.call('POST', '/api/access/sets', { name: 'Booking viewer', permissions: ['bookings.read', 'catalog.read'], note: 'front desk' });
    assert.equal((await admin4c.call('POST', `/api/access/sets/${set.body.id}/versions/${set.body.pending.versionId}/decision`, { approve: true, note: 'approved' })).status, 201);
    const forSelf = await admin4c.call('POST', '/api/access/assignments', { login: 'admin.four', setId: set.body.id, reason: 'need to look' });
    assert.equal(forSelf.status, 201);
    assert.equal((await admin4c.call('POST', `/api/access/assignments/${forSelf.body.id}/decision`, { approve: true, note: 'self' })).status, 403);
    const byOther = await admin.call('POST', `/api/access/assignments/${forSelf.body.id}/decision`, { approve: true, note: 'approved' });
    assert.equal(byOther.status, 403, 'changes to an Admin account need a Developer');
    assert.ok(admin4.id);
    const { rowCount } = await pool.query(`UPDATE access_assignment SET decided_by = user_id WHERE id = $1`, [forSelf.body.id]).catch(() => ({ rowCount: -1 }));
    assert.equal(rowCount, -1, 'the database refuses a self-approval too');
  });

  it('separation of duties: conflicting sets, requests and role grants are refused', async () => {
    const { c: dev } = await person('dev.two', ['developer']);
    const { c: admin } = await person('admin.five', ['admin']);
    const both = await admin.call('POST', '/api/access/sets', { name: 'Payout all', permissions: ['payouts.batch.prepare', 'payouts.batch.approve'], note: 'try' });
    assert.equal(both.status, 400);
    assert.match(both.body.message, /Preparing and approving payouts/);

    const { account: fin } = await person('fin.one', ['finance_preparer']);
    const grant = await dev.call('POST', `/api/admin/accounts/${fin.id}/roles`, { role: 'independent_approver', reason: 'cover approvals' });
    assert.equal(grant.status, 409, 'role grant: prepare + approve payouts');
    const approver = await admin.call('POST', '/api/access/sets', { name: 'Payout approver', permissions: ['payouts.read', 'payouts.batch.approve'], note: 'approvals desk' });
    await dev.call('POST', `/api/access/sets/${approver.body.id}/versions/${approver.body.pending.versionId}/decision`, { approve: true, note: 'approved' });
    const req = await admin.call('POST', '/api/access/assignments', { login: 'fin.one', setId: approver.body.id, reason: 'cover' });
    assert.equal(req.status, 409);
    assert.match(req.body.message, /Separation of duties/);
  });

  it('a revised set stays as published until approved; publishing cannot create a conflict for its holders', async () => {
    const { c: dev } = await person('dev.three', ['developer']);
    const { c: admin } = await person('admin.six', ['admin']);
    await person('fin.two', ['finance_preparer']);
    const set = await admin.call('POST', '/api/access/sets', { name: 'Payout viewer', permissions: ['payouts.read'], note: 'view' });
    await dev.call('POST', `/api/access/sets/${set.body.id}/versions/${set.body.pending.versionId}/decision`, { approve: true, note: 'approved' });
    const req = await admin.call('POST', '/api/access/assignments', { login: 'fin.two', setId: set.body.id, reason: 'view batches' });
    assert.equal((await dev.call('POST', `/api/access/assignments/${req.body.id}/decision`, { approve: true, note: 'approved' })).status, 201);
    const rev = await admin.call('POST', `/api/access/sets/${set.body.id}/versions`, { permissions: ['payouts.read', 'payouts.batch.approve'], note: 'add approval' });
    assert.equal(rev.status, 201);
    assert.deepEqual(rev.body.permissions, ['payouts.read'], 'still the published version');
    assert.equal((await admin.call('POST', `/api/access/sets/${set.body.id}/versions`, { permissions: ['payouts.read'], note: 'again' })).status, 409, 'one open change at a time');
    const pub = await dev.call('POST', `/api/access/sets/${set.body.id}/versions/${rev.body.pending.versionId}/decision`, { approve: true, note: 'approved' });
    assert.equal(pub.status, 409, 'fin.two would then prepare and approve payouts');
    const reject = await dev.call('POST', `/api/access/sets/${set.body.id}/versions/${rev.body.pending.versionId}/decision`, { approve: false, note: 'conflict' });
    assert.equal(reject.status, 201);
    assert.equal(reject.body.pending, null);
    const builtIn = (await dev.call('GET', '/api/access/sets')).body.find((s: { roleCode: string }) => s.roleCode === 'support');
    assert.equal((await admin.call('POST', `/api/access/sets/${builtIn.id}/versions`, { permissions: ['cases.read'], note: 'trim' })).status, 403);
  });

  it('an end date ends access without a deploy; a past end date is refused', async () => {
    const { c: dev } = await person('dev.four', ['developer']);
    const { c: admin } = await person('admin.seven', ['admin']);
    const { c: temp } = await person('temp.one', ['customer']);
    const set = await admin.call('POST', '/api/access/sets', { name: 'Catalogue viewer', permissions: ['catalog.read'], note: 'temp' });
    await dev.call('POST', `/api/access/sets/${set.body.id}/versions/${set.body.pending.versionId}/decision`, { approve: true, note: 'approved' });
    assert.equal((await admin.call('POST', '/api/access/assignments', { login: 'temp.one', setId: set.body.id, validTo: '2020-01-01', reason: 'old' })).status, 400);
    const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
    const req = await admin.call('POST', '/api/access/assignments', { login: 'temp.one', setId: set.body.id, validTo: today, reason: 'one day' });
    assert.equal(req.status, 201);
    await dev.call('POST', `/api/access/assignments/${req.body.id}/decision`, { approve: true, note: 'approved' });
    assert.ok((await temp.call('GET', '/api/auth/me')).body.permissions.includes('catalog.read'));
    await pool.query(`UPDATE access_assignment SET valid_to = now() - interval '1 second', valid_from = now() - interval '1 day' WHERE id = $1`, [req.body.id]);
    assert.ok(!(await temp.call('GET', '/api/auth/me')).body.permissions.includes('catalog.read'));
    const list = await dev.call('GET', '/api/access/assignments?status=expired');
    assert.ok(list.body.some((a: { id: string }) => a.id === req.body.id));
    const again = await admin.call('POST', '/api/access/assignments', { login: 'temp.one', setId: set.body.id, validTo: today, reason: 'another day of cover' });
    assert.equal(again.status, 201, 'after the last day a new period can be requested');
    const { rows } = await pool.query('SELECT status FROM access_assignment WHERE id = $1', [req.body.id]);
    assert.equal(rows[0].status, 'expired');
  });

  it('creating an account with conflicting roles is refused', async () => {
    const { c: dev } = await person('dev.five', ['developer']);
    const r = await dev.call('POST', '/api/admin/accounts', { username: 'both.sides', displayName: 'Both', roles: ['plan_author', 'independent_approver'], reason: 'try both' });
    assert.equal(r.status, 409);
    assert.match(r.body.message, /Separation of duties/);
    assert.equal((await pool.query(`SELECT 1 FROM app_user WHERE username = 'both.sides'`)).rowCount, 0);
  });

  it('a holder cannot approve a change to their own set; Admin holders need a Developer', async () => {
    const { c: dev } = await person('dev.six', ['developer']);
    const { c: admin } = await person('admin.eight', ['admin']);
    const { c: admin2 } = await person('admin.nine', ['admin']);
    const { c: holder } = await person('holder.one', ['developer']); // a Developer passes the access rule, so only the holder rule stops them
    const set = await admin.call('POST', '/api/access/sets', { name: 'Set reviewer', permissions: ['access.sets.read', 'access.sets.approve'], note: 'reviews sets' });
    await dev.call('POST', `/api/access/sets/${set.body.id}/versions/${set.body.pending.versionId}/decision`, { approve: true, note: 'approved' });
    const req = await admin.call('POST', '/api/access/assignments', { login: 'holder.one', setId: set.body.id, reason: 'reviewer' });
    assert.equal((await dev.call('POST', `/api/access/assignments/${req.body.id}/decision`, { approve: true, note: 'approved' })).status, 201);
    const rev = await admin.call('POST', `/api/access/sets/${set.body.id}/versions`, { permissions: ['access.sets.read', 'access.sets.approve', 'access.sets.draft'], note: 'also draft' });
    const own = await holder.call('POST', `/api/access/sets/${set.body.id}/versions/${rev.body.pending.versionId}/decision`, { approve: true, note: 'approved' });
    assert.equal(own.status, 403);
    assert.match(own.body.message, /You hold this set/);

    const desk = await admin.call('POST', '/api/access/sets', { name: 'Tour viewer', permissions: ['catalog.read'], note: 'tours' });
    await dev.call('POST', `/api/access/sets/${desk.body.id}/versions/${desk.body.pending.versionId}/decision`, { approve: true, note: 'approved' });
    const forAdmin = await admin.call('POST', '/api/access/assignments', { login: 'admin.nine', setId: desk.body.id, reason: 'see tours' });
    assert.equal((await dev.call('POST', `/api/access/assignments/${forAdmin.body.id}/decision`, { approve: true, note: 'approved' })).status, 201);
    const rev2 = await admin.call('POST', `/api/access/sets/${desk.body.id}/versions`, { permissions: ['catalog.read', 'bookings.read'], note: 'add bookings' });
    const byAdmin = await admin2.call('POST', `/api/access/sets/${desk.body.id}/versions/${rev2.body.pending.versionId}/decision`, { approve: true, note: 'approved' });
    assert.equal(byAdmin.status, 403, 'admin.nine holds it: also their own; and an Admin holder needs a Developer');
    const { c: admin3 } = await person('admin.ten', ['admin']);
    const byOther = await admin3.call('POST', `/api/access/sets/${desk.body.id}/versions/${rev2.body.pending.versionId}/decision`, { approve: true, note: 'approved' });
    assert.equal(byOther.status, 403);
    assert.match(byOther.body.message, /Developer/);
    assert.equal((await dev.call('POST', `/api/access/sets/${desk.body.id}/versions/${rev2.body.pending.versionId}/decision`, { approve: true, note: 'approved' })).status, 201);
  });

  it('concurrent approvals cannot give one person both sides of a duty', async () => {
    const { c: dev } = await person('dev.seven', ['developer']);
    const { c: dev2 } = await person('dev.eight', ['developer']);
    const { c: admin } = await person('admin.eleven', ['admin']);
    await person('both.one', ['customer']);
    const mk = async (name: string, perm: string) => {
      const s = await admin.call('POST', '/api/access/sets', { name, permissions: [perm], note: 'race' });
      await dev.call('POST', `/api/access/sets/${s.body.id}/versions/${s.body.pending.versionId}/decision`, { approve: true, note: 'approved' });
      return (await admin.call('POST', '/api/access/assignments', { login: 'both.one', setId: s.body.id, reason: 'race test' })).body.id as string;
    };
    const a = await mk('Race drafter', 'plans.draft');
    const b = await mk('Race approver', 'plans.approve');
    const results = await Promise.all([
      dev.call('POST', `/api/access/assignments/${a}/decision`, { approve: true, note: 'approved' }),
      dev2.call('POST', `/api/access/assignments/${b}/decision`, { approve: true, note: 'approved' }),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  });
});
