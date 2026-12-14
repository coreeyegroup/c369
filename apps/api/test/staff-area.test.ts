/**
 * 0.8.0 "usable staff area": the Developer holds every control except approving or releasing what it could prepare
 * (DEC-18); a version sent back comes back to the editor with the reviewer's note; the same departure dates are only
 * added twice on purpose. Runs against a real PostgreSQL database (TEST_DATABASE_URL).
 * Must never: relax a separation-of-duties pair or the two-person publish rule to make a test pass.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import { CONFLICTS, PERMISSION_CATALOGUE } from '@c369/contracts';
import { createApp } from '../src/app';
import { migrate } from '../src/db/migrator';
import { IdentityService } from '../src/identity/identity.service';
import { MIGRATIONS, client, resetDb, skipNoDb, testConfig } from './helpers';

const PW = 'test-pass-1';
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10);
const draft = (title: string) => ({
  title, summary: '', category: 'domestic', destination: 'Hampi', nights: 1, itinerary: [], inclusions: [], exclusions: [],
  supplierName: 'Internal supplier', contractingModel: 'principal', priceSingle: null, priceDouble: 900_000, priceTriple: null,
  priceChildBed: null, priceChildNoBed: null, priceInfant: null, childMaxAge: 11, infantMaxAge: 1, addons: [], cancellation: [], policyText: '',
});
const NEVER_DEVELOPER = ['payouts.batch.approve', 'payouts.batch.release', 'plans.approve', 'refunds.approve', 'members.kyc.approve', 'adjustments.approve', 'ledger.journal.post'];

describe('0.8.0 staff area (PostgreSQL)', { skip: skipNoDb }, () => {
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

  async function person(username: string, roles: Parameters<IdentityService['createAccount']>[1]) {
    await ids.createAccount({ username, displayName: username, password: PW }, roles, null, {}, 'test');
    const c = client(base);
    assert.equal((await c.call('POST', '/api/auth/login', { login: username, password: PW })).status, 200);
    return c;
  }

  it('the Developer set holds every permission except one side of each separation-of-duties pair', async () => {
    const { rows } = await pool.query(
      `SELECT g.permission_code AS code FROM permission_set s JOIN permission_set_version v ON v.set_id = s.id AND v.status = 'published'
         JOIN permission_set_grant g ON g.version_id = v.id WHERE s.code = 'developer'`,
    );
    const held = new Set(rows.map((r) => r.code as string));
    for (const p of PERMISSION_CATALOGUE) assert.equal(held.has(p.code), !NEVER_DEVELOPER.includes(p.code), p.code);
    for (const [a, b, why] of CONFLICTS) assert.ok(!(held.has(a) && held.has(b)), `both sides of ${why}`);
    // Granting the role is not refused as a separation-of-duties conflict, and the screens' permissions come through.
    const dev = await person('dev.full', ['developer']);
    const me = (await dev.call('GET', '/api/auth/me')).body;
    for (const code of ['catalog.tours.update', 'catalog.publish', 'catalog.departures.update', 'bookings.read', 'bookings.update', 'system.settings.configure', 'access.users.create']) {
      assert.ok(me.permissions.includes(code), code);
    }
    const roleText = await pool.query(`SELECT description FROM role WHERE code = 'booking_operator'`);
    assert.match(roleText.rows[0].description, /second person publishes/);
  });

  it('a Developer works the tour flow, but never publishes a version it submitted', async () => {
    const dev = await person('dev.tours', ['developer']);
    const other = await person('dev.other', ['developer']);
    const t = await dev.call('POST', '/api/admin/tours', { code: 'dev-hampi', draft: draft('Hampi by Developer') });
    assert.equal(t.status, 201, JSON.stringify(t.body));
    assert.equal((await dev.call('POST', `/api/admin/tours/${t.body.id}/submit`, { note: '' })).status, 201);
    const vid = (await dev.call('GET', `/api/admin/tours/${t.body.id}`)).body.open.id;
    assert.equal((await dev.call('POST', `/api/admin/tours/${t.body.id}/versions/${vid}/decision`, { approve: true, note: 'mine' })).status, 403);
    assert.equal((await other.call('POST', `/api/admin/tours/${t.body.id}/versions/${vid}/decision`, { approve: true, note: 'checked' })).status, 201);
    assert.equal((await dev.call('GET', '/api/admin/bookings')).status, 200);
    assert.equal((await dev.call('PUT', '/api/admin/booking-settings', { key: 'hold_minutes', value: 45, reason: 'pilot' })).status, 200);
  });

  it('a version sent back returns to the editor with the note; saving makes the next version', async () => {
    const desk = await person('desk.sb', ['booking_operator']);
    const appr = await person('appr.sb', ['independent_approver']);
    const t = await desk.call('POST', '/api/admin/tours', { code: 'sent-back', draft: draft('Badami caves') });
    await desk.call('POST', `/api/admin/tours/${t.body.id}/submit`, { note: 'ready' });
    const v1 = (await desk.call('GET', `/api/admin/tours/${t.body.id}`)).body.open.id;
    assert.equal((await appr.call('POST', `/api/admin/tours/${t.body.id}/versions/${v1}/decision`, { approve: false, note: 'Add the itinerary' })).status, 201);
    const after1 = (await desk.call('GET', `/api/admin/tours/${t.body.id}`)).body;
    assert.equal(after1.open, null);
    assert.equal(after1.returned.versionNo, 1);
    assert.equal(after1.returned.title, 'Badami caves');
    assert.equal(after1.returned.decisionNote, 'Add the itinerary');
    const saved = await desk.call('PUT', `/api/admin/tours/${t.body.id}/draft`, { ...draft('Badami caves'), itinerary: [{ day: 1, title: 'Caves', details: '' }] });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.body.open.versionNo, 2);
    assert.equal(saved.body.returned, null);
    // The public never sees review notes.
    await desk.call('POST', `/api/admin/tours/${t.body.id}/submit`, { note: '' });
    await appr.call('POST', `/api/admin/tours/${t.body.id}/versions/${saved.body.open.id}/decision`, { approve: true, note: 'internal note' });
    const pub = (await client(base).call('GET', '/api/tours/sent-back')).body;
    assert.equal(pub.version.decisionNote, undefined);
    assert.equal(JSON.stringify(pub).includes('internal note'), false);
  });

  it('the same departure dates are refused unless added on purpose', async () => {
    const desk = await person('desk.dup', ['booking_operator']);
    const t = await desk.call('POST', '/api/admin/tours', { code: 'dup-dates', draft: draft('Gokarna') });
    const d = { startDate: inDays(30), endDate: inDays(31), seatsTotal: 10, roomsTotal: 5 };
    assert.equal((await desk.call('POST', `/api/admin/tours/${t.body.id}/departures`, d)).status, 201);
    const again = await desk.call('POST', `/api/admin/tours/${t.body.id}/departures`, d);
    assert.equal(again.status, 409);
    assert.match(again.body.message, /already exists/);
    const onPurpose = await desk.call('POST', `/api/admin/tours/${t.body.id}/departures`, { ...d, allowDuplicate: true, supplement: -50_000 });
    assert.equal(onPurpose.status, 201);
    assert.equal(onPurpose.body.departures.length, 2);
  });
});
