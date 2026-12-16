/**
 * 0.21.0 evidence (DEC-31): a Member gets one share link; a booking made after opening it within the window records
 * which Member shared it, once and append-only; a Member's own link is flagged self_share; expired, unknown or
 * non-Member links record nothing; the price never changes; the shared-by name is the first name only.
 * Must never: create money, points or awards (there is no such table here to touch), or need a real customer.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import { createApp } from '../src/app';
import { migrate } from '../src/db/migrator';
import { IdentityService } from '../src/identity/identity.service';
import { parseShareCookie } from '../src/catalog/share.service';
import { MIGRATIONS, client, resetDb, skipNoDb, testConfig } from './helpers';

const PW = 'test-pass-1';
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10);
const now = () => Math.floor(Date.now() / 1000);
const draft = {
  title: 'Hampi Ruins Walk', summary: 'Two nights among the boulders', category: 'domestic', destination: 'Hampi, Karnataka', nights: 2,
  itinerary: [{ day: 1, title: 'Arrive Hampi', details: 'Check in' }], inclusions: ['Hotel'], exclusions: ['Flights'],
  supplierName: 'Stone Stays', contractingModel: 'agent',
  priceSingle: 900_000, priceDouble: 700_000, priceTriple: 600_000, priceChildBed: 400_000, priceChildNoBed: 300_000, priceInfant: 0,
  childMaxAge: 11, infantMaxAge: 1, addons: [], cancellation: [{ daysBefore: 7, refundPercent: 50 }], policyText: 'Tiers.', note: 'draft',
};

describe('share links (PostgreSQL)', { skip: skipNoDb }, () => {
  let app: INestApplication;
  let base: string;
  let pool: Pool;
  let ids: IdentityService;
  let depId: string;
  let member: ReturnType<typeof client>;
  let code: string;

  before(async () => {
    pool = await resetDb();
    await migrate(pool, MIGRATIONS);
    app = await createApp(testConfig());
    app.useLogger(false);
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
    ids = app.get(IdentityService);
    const desk = await person('desk.s', ['booking_operator']);
    const appr = await person('appr.s', ['independent_approver']);
    const t = await desk.call('POST', '/api/admin/tours', { code: 'hampi-walk', draft });
    assert.equal(t.status, 201, JSON.stringify(t.body));
    await desk.call('POST', `/api/admin/tours/${t.body.id}/submit`, { note: 'ready' });
    const vid = (await desk.call('GET', `/api/admin/tours/${t.body.id}`)).body.open.id;
    assert.equal((await appr.call('POST', `/api/admin/tours/${t.body.id}/versions/${vid}/decision`, { approve: true, note: 'checked prices' })).status, 201);
    const dep = await desk.call('POST', `/api/admin/tours/${t.body.id}/departures`, { startDate: inDays(40), endDate: inDays(42), seatsTotal: 40, roomsTotal: 20, supplement: 0 });
    assert.equal(dep.status, 201, JSON.stringify(dep.body));
    depId = dep.body.departures[0].id;
    member = await person('asha.m', ['member'], 'Asha Rao');
  });
  after(async () => {
    await app.close();
    await pool.end();
  });

  async function person(username: string, roles: Parameters<IdentityService['createAccount']>[1], displayName = username) {
    await ids.createAccount({ username, displayName, password: PW }, roles, null, {}, 'test');
    const c = client(base);
    assert.equal((await c.call('POST', '/api/auth/login', { login: username, password: PW })).status, 200);
    return c;
  }
  const withShare = (c: ReturnType<typeof client>, value: string) => ({ cookie: `${c.cookie ? `${c.cookie}; ` : ''}c369_by=${value}` });
  async function holdVia(c: ReturnType<typeof client>, share?: string) {
    const q = await c.call('POST', '/api/quotes', { departureId: depId, adults: 2, rooms: { double: 1 } });
    assert.equal(q.status, 201, JSON.stringify(q.body));
    const h = await c.call('POST', '/api/holds', { quoteId: q.body.id }, share ? withShare(c, share) : {});
    assert.equal(h.status, 201, JSON.stringify(h.body));
    const row = await pool.query('SELECT * FROM booking_share WHERE booking_id = (SELECT id FROM booking WHERE reference = $1)', [h.body.booking.reference]);
    return { booking: h.body.booking, quoteTotal: q.body.total, share: row.rows[0] };
  }

  it('parses only well-formed, recent cookies', () => {
    const t = Date.now();
    assert.equal(parseShareCookie('abcd2345.' + Math.floor(t / 1000), t, 30)?.code, 'abcd2345');
    assert.equal(parseShareCookie('abcd2345.' + Math.floor((t - 31 * 86_400_000) / 1000), t, 30), null, 'older than the window');
    assert.equal(parseShareCookie('abcd2345.' + Math.floor((t + 3_600_000) / 1000), t, 30), null, 'from the future');
    assert.equal(parseShareCookie('ABCD2345.' + Math.floor(t / 1000), t, 30), null);
    assert.equal(parseShareCookie(undefined, t, 30), null);
  });

  it('a Member gets one stable link; others cannot', async () => {
    const a = await member.call('GET', '/api/me/share');
    assert.equal(a.status, 200, JSON.stringify(a.body));
    code = a.body.code;
    assert.match(code, /^[a-z0-9]{8}$/);
    assert.equal(a.body.path, `/s/${code}`);
    assert.deepEqual([a.body.bookings, a.body.confirmed, a.body.windowDays], [0, 0, 30]);
    assert.equal((await member.call('GET', '/api/me/share')).body.code, code, 'same link every time');
    assert.equal((await client(base).call('GET', '/api/me/share')).status, 401);
    const customer = await person('cust.s', []);
    assert.equal((await customer.call('GET', '/api/me/share')).status, 403);
  });

  it('shows only the first name, and only for a live Member link', async () => {
    const g = client(base);
    assert.deepEqual((await g.call('GET', '/api/share/by', undefined, withShare(g, `${code}.${now()}`))).body, { name: 'Asha' });
    assert.deepEqual((await g.call('GET', '/api/share/by', undefined, withShare(g, `zzzz9999.${now()}`))).body, { name: '' });
    assert.deepEqual((await g.call('GET', '/api/share/by', undefined, withShare(g, `${code}.${now() - 40 * 86_400}`))).body, { name: '' });
    assert.deepEqual((await g.call('GET', '/api/share/by')).body, { name: '' });
  });

  it('a guest booking after the link records the Member once, at the same price', async () => {
    const plain = await holdVia(client(base));
    assert.equal(plain.share, undefined);
    const shared = await holdVia(client(base), `${code}.${now() - 3600}`);
    assert.equal(shared.quoteTotal, plain.quoteTotal, 'sharing never changes the price');
    assert.equal(shared.booking.total ?? shared.quoteTotal, plain.booking.total ?? plain.quoteTotal);
    assert.ok(shared.share);
    assert.equal(shared.share.code, code);
    assert.equal(shared.share.self_share, false);
    assert.match(shared.share.rule, /^latest-link-v1 \(30 days\)$/);
    const mine = (await member.call('GET', '/api/me/share')).body;
    assert.equal(mine.bookings, 1);
  });

  it('expired, unknown and non-Member links record nothing', async () => {
    assert.equal((await holdVia(client(base), `${code}.${now() - 31 * 86_400}`)).share, undefined);
    assert.equal((await holdVia(client(base), `zzzz9999.${now()}`)).share, undefined);
    assert.equal((await holdVia(client(base), 'garbage')).share, undefined);
    await pool.query(`INSERT INTO site_setting (key, value) VALUES ('share_window_days', '5') ON CONFLICT (key) DO UPDATE SET value = '5'`);
    assert.equal((await holdVia(client(base), `${code}.${now() - 6 * 86_400}`)).share, undefined, 'the Website window applies');
  });

  it("a Member's own link is recorded as self_share and never counted", async () => {
    const own = await holdVia(member, `${code}.${now()}`);
    assert.equal(own.share.self_share, true);
    assert.equal((await member.call('GET', '/api/me/share')).body.bookings, 1);
  });

  it('the record is append-only', async () => {
    await assert.rejects(pool.query('UPDATE booking_share SET member_id = member_id'));
    await assert.rejects(pool.query('DELETE FROM booking_share'));
  });
});
