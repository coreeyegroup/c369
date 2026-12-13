/**
 * Phase 2 exit evidence (DEC-17): an operator drafts and a second person publishes a tour; a Customer quotes, holds
 * and checks out without joining anything; two concurrent attempts at the last seat give one hold; an expired hold
 * releases capacity once; the booking keeps its agreed price and policy after the tour is repriced.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import { createApp } from '../src/app';
import { migrate } from '../src/db/migrator';
import { IdentityService } from '../src/identity/identity.service';
import { BookingService } from '../src/catalog/booking.service';
import { MIGRATIONS, client, resetDb, skipNoDb, testConfig } from './helpers';

const PW = 'test-pass-1';
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10);
const draft = (over: Record<string, unknown> = {}) => ({
  title: 'Coorg Coffee Trails', summary: 'Three nights in the hills', category: 'domestic', destination: 'Coorg, Karnataka', nights: 3,
  itinerary: [{ day: 1, title: 'Arrive Madikeri', details: 'Check in' }, { day: 2, title: 'Estate walk', details: '' }],
  inclusions: ['Hotel', 'Breakfast'], exclusions: ['Flights'], supplierName: 'Hill Stays', contractingModel: 'agent',
  priceSingle: 1_800_000, priceDouble: 1_200_000, priceTriple: 1_000_000, priceChildBed: 800_000, priceChildNoBed: 500_000, priceInfant: 0,
  childMaxAge: 11, infantMaxAge: 1,
  addons: [{ code: 'jeep', name: 'Jeep safari', price: 150_000, per: 'person' }, { code: 'pickup', name: 'Airport pickup', price: 250_000, per: 'booking' }],
  cancellation: [{ daysBefore: 30, refundPercent: 90 }, { daysBefore: 7, refundPercent: 50 }], policyText: 'Refunds as per the tiers.', note: 'first draft',
  ...over,
});

describe('tour catalogue and booking (PostgreSQL)', { skip: skipNoDb }, () => {
  let app: INestApplication;
  let base: string;
  let pool: Pool;
  let ids: IdentityService;
  let bookings: BookingService;
  let desk: ReturnType<typeof client>;
  let approver: ReturnType<typeof client>;
  let tourId: string;
  let depId: string;

  before(async () => {
    pool = await resetDb();
    await migrate(pool, MIGRATIONS);
    app = await createApp(testConfig());
    app.useLogger(false);
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
    ids = app.get(IdentityService);
    bookings = app.get(BookingService);
    desk = await person('desk.a', ['booking_operator']);
    approver = await person('appr.a', ['independent_approver']);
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
  const guest = () => client(base);
  const quoteFor = (c: ReturnType<typeof client>, over: Record<string, unknown> = {}) =>
    c.call('POST', '/api/quotes', { departureId: depId, adults: 2, rooms: { double: 1 }, ...over });

  it('a draft is not public; the submitter cannot publish; a second person publishes', async () => {
    const created = await desk.call('POST', '/api/admin/tours', { code: 'coorg-coffee', draft: draft() });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    tourId = created.body.id;
    assert.equal((await guest().call('GET', '/api/tours/coorg-coffee')).status, 404);
    assert.equal((await desk.call('POST', `/api/admin/tours/${tourId}/submit`, { note: 'ready' })).status, 201);
    const vid = (await desk.call('GET', `/api/admin/tours/${tourId}`)).body.open.id;
    assert.equal((await desk.call('POST', `/api/admin/tours/${tourId}/versions/${vid}/decision`, { approve: true, note: 'own' })).status, 403, 'no catalog.publish');
    const pub = await approver.call('POST', `/api/admin/tours/${tourId}/versions/${vid}/decision`, { approve: true, note: 'checked prices' });
    assert.equal(pub.status, 201, JSON.stringify(pub.body));
    const dep = await desk.call('POST', `/api/admin/tours/${tourId}/departures`, { startDate: inDays(40), endDate: inDays(43), seatsTotal: 3, roomsTotal: 2, supplement: 50_000 });
    assert.equal(dep.status, 201, JSON.stringify(dep.body));
    depId = dep.body.departures[0].id;
    const pubList = (await guest().call('GET', '/api/tours?category=domestic')).body;
    assert.equal(pubList.length, 1);
    assert.equal(pubList[0].fromPrice, 1_000_000);
    assert.equal(pubList[0].version.supplierName, undefined, 'supplier stays internal');
    assert.equal(pubList[0].departures[0].seatsLeft, 3);
    assert.equal((await guest().call('GET', '/api/tours?category=international')).body.length, 0);
  });

  it('the server prices the quote line by line; rooms must fit the adults', async () => {
    const q = await quoteFor(guest(), { childrenNoBed: 1, addons: ['jeep', 'pickup'] });
    assert.equal(q.status, 201, JSON.stringify(q.body));
    assert.deepEqual(q.body.lines.map((l: { amount: number }) => l.amount), [2_400_000, 500_000, 150_000, 450_000, 250_000]);
    assert.equal(q.body.total, 3_750_000);
    assert.equal(q.body.seats, 3);
    assert.equal(q.body.rooms, 1);
    assert.equal((await quoteFor(guest(), { rooms: { single: 1 } })).status, 400);
    assert.equal((await quoteFor(guest(), { addons: ['nope'] })).status, 400);
  });

  it('two concurrent attempts at the last seats give exactly one hold; the other may join the waitlist', async () => {
    const a = guest();
    const b = guest();
    const [qa, qb] = await Promise.all([quoteFor(a, { adults: 3, rooms: { triple: 1 } }), quoteFor(b, { adults: 3, rooms: { triple: 1 } })]);
    const res = await Promise.all([a.call('POST', '/api/holds', { quoteId: qa.body.id }), b.call('POST', '/api/holds', { quoteId: qb.body.id })]);
    assert.deepEqual(res.map((r) => r.status).sort(), [201, 409]);
    const lost = res.find((r) => r.status === 409)!;
    assert.equal(lost.body.code, 'sold_out');
    assert.equal(lost.body.waitlist, true);
    const d = (await pool.query('SELECT seats_held, seats_booked FROM departure WHERE id = $1', [depId])).rows[0];
    assert.deepEqual(d, { seats_held: 3, seats_booked: 0 });
    const tour = (await guest().call('GET', '/api/tours/coorg-coffee')).body;
    assert.equal(tour.departures[0].availability, 'sold_out');
    assert.equal((await b.call('POST', '/api/waitlist', { departureId: depId, seats: 3, contactName: 'Asha', contactEmail: 'asha@example.com' })).status, 200);
    assert.equal((await desk.call('GET', '/api/admin/waitlist')).body.length, 1);
    // The same quote cannot hold twice, even at once.
    const won = res.find((r) => r.status === 201)!;
    assert.equal((await (won === res[0] ? a : b).call('POST', '/api/holds', { quoteId: (won === res[0] ? qa : qb).body.id })).status, 409);
  });

  it('an expired hold releases capacity exactly once, however many sweeps run', async () => {
    await pool.query(`UPDATE booking SET hold_expires_at = now() - interval '1 second' WHERE status = 'held'`);
    const released = await Promise.all([bookings.releaseExpired(), bookings.releaseExpired(), bookings.releaseExpired(depId)]);
    assert.equal(released.reduce((t, n) => t + n, 0), 1);
    const d = (await pool.query('SELECT seats_held FROM departure WHERE id = $1', [depId])).rows[0];
    assert.equal(d.seats_held, 0);
    const ev = await pool.query(`SELECT count(*)::int AS n FROM booking_event WHERE to_status = 'hold_expired'`);
    assert.equal(ev.rows[0].n, 1);
  });

  it('a guest holds, checks out with matching travellers, and only the token holder or staff can see it', async () => {
    const g = guest();
    const q = await quoteFor(g, { addons: ['jeep'] });
    const h = await g.call('POST', '/api/holds', { quoteId: q.body.id });
    assert.equal(h.status, 201);
    const { booking, guestToken } = h.body;
    assert.match(booking.reference, /^C369-\d{6}$/);
    assert.equal(booking.status, 'held');
    assert.ok(guestToken && booking.holdExpiresAt);
    assert.equal((await guest().call('GET', `/api/bookings/${booking.reference}`)).status, 404);
    assert.equal((await guest().call('GET', `/api/bookings/${booking.reference}?t=wrong`)).status, 404);
    assert.equal((await g.call('GET', `/api/bookings/${booking.reference}?t=${guestToken}`)).status, 200);
    assert.equal((await desk.call('GET', `/api/bookings/${booking.reference}`)).status, 200);
    const travellers = [{ fullName: 'Ravi Kumar', kind: 'adult', age: 40 }, { fullName: 'Meena Ravi', kind: 'adult', age: null }];
    const bad = await g.call('POST', `/api/bookings/${booking.reference}/checkout`, { token: guestToken, contactName: 'Ravi', contactEmail: 'ravi@example.com', travellers: travellers.slice(0, 1) });
    assert.equal(bad.status, 400);
    const kid = await g.call('POST', `/api/bookings/${booking.reference}/checkout`, { token: guestToken, contactName: 'Ravi', contactEmail: 'ravi@example.com', travellers: [travellers[0], { fullName: 'Small Ravi', kind: 'adult', age: 5 }] });
    assert.equal(kid.status, 400, 'ages follow the tour limits');
    const ok = await g.call('POST', `/api/bookings/${booking.reference}/checkout`, { token: guestToken, contactName: 'Ravi Kumar', contactEmail: 'Ravi@Example.com', contactMobile: '98450 12345', travellers });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.status, 'pending_confirmation');
    assert.equal(ok.body.contactMobile, '+919845012345');
    assert.equal((await g.call('POST', `/api/bookings/${booking.reference}/checkout`, { token: guestToken, contactName: 'Ravi', contactEmail: 'ravi@example.com', travellers })).status, 409);
    const found = await guest().call('POST', '/api/bookings/lookup', { reference: booking.reference.toLowerCase(), email: 'ravi@example.com' });
    assert.equal(found.status, 200);
    assert.equal((await guest().call('POST', '/api/bookings/lookup', { reference: booking.reference, email: 'other@example.com' })).status, 404);
    const d = (await pool.query('SELECT seats_held, seats_booked, rooms_booked FROM departure WHERE id = $1', [depId])).rows[0];
    assert.deepEqual(d, { seats_held: 0, seats_booked: 2, rooms_booked: 1 });
  });

  it('the booking keeps its agreed price and policy after the tour is repriced and republished', async () => {
    const before = (await desk.call('GET', '/api/admin/bookings?status=pending_confirmation')).body[0];
    const saved = await desk.call('PUT', `/api/admin/tours/${tourId}/draft`, draft({ priceDouble: 1_500_000, cancellation: [{ daysBefore: 10, refundPercent: 0 }], note: 'season price' }));
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    await desk.call('POST', `/api/admin/tours/${tourId}/submit`, { note: 'new season' });
    const vid = (await desk.call('GET', `/api/admin/tours/${tourId}`)).body.open.id;
    assert.equal((await approver.call('POST', `/api/admin/tours/${tourId}/versions/${vid}/decision`, { approve: true, note: 'season approved' })).status, 201);
    const after = (await desk.call('GET', `/api/admin/bookings/${before.id}`)).body;
    assert.equal(after.total, before.total);
    assert.equal(after.versionNo, 1);
    assert.deepEqual(after.policy.cancellation, [{ daysBefore: 30, refundPercent: 90 }, { daysBefore: 7, refundPercent: 50 }]);
    const q = await quoteFor(guest());
    assert.equal(q.body.versionNo, 2);
    assert.equal(q.body.lines[0].amount, 3_000_000);
  });

  it('the tour desk confirms; a confirmed booking cannot be cancelled before refunds exist (Phase 3)', async () => {
    const b = (await desk.call('GET', '/api/admin/bookings?status=pending_confirmation')).body[0];
    const conf = await desk.call('POST', `/api/admin/bookings/${b.id}/decision`, { action: 'confirm', reason: 'Supplier confirmed rooms' });
    assert.equal(conf.status, 200);
    assert.equal(conf.body.status, 'confirmed');
    assert.deepEqual(conf.body.events.map((e: { to: string }) => e.to), ['held', 'pending_confirmation', 'confirmed']);
    assert.equal((await desk.call('POST', `/api/admin/bookings/${b.id}/decision`, { action: 'cancel', reason: 'try' })).status, 409);
    assert.equal((await approver.call('POST', `/api/admin/bookings/${b.id}/decision`, { action: 'confirm', reason: 'x' })).status, 403);
    assert.equal((await guest().call('GET', '/api/admin/bookings')).status, 401);
  });

  it('a signed-in Customer books under their account; cancelling a pending booking returns its seats', async () => {
    const reg = client(base);
    assert.equal((await reg.call('POST', '/api/auth/register', { displayName: 'Lata', email: 'lata@example.com', password: PW })).status, 201);
    const q = await quoteFor(reg, { adults: 1, rooms: { single: 1 } });
    const h = await reg.call('POST', '/api/holds', { quoteId: q.body.id });
    assert.equal(h.status, 201);
    assert.equal(h.body.guestToken, null);
    assert.equal((await guest().call('POST', '/api/holds', { quoteId: q.body.id })).status, 404, "another person's quote");
    const ref = h.body.booking.reference;
    assert.equal((await reg.call('POST', `/api/bookings/${ref}/checkout`, { contactName: 'Lata', contactMobile: '9845012346', travellers: [{ fullName: 'Lata Rao', kind: 'adult' }] })).status, 200);
    assert.equal((await reg.call('GET', '/api/me/bookings')).body.length, 1);
    const seats = async () => (await pool.query('SELECT seats_booked FROM departure WHERE id = $1', [depId])).rows[0].seats_booked;
    const was = await seats();
    const c = await reg.call('POST', `/api/bookings/${ref}/cancel`, {});
    assert.equal(c.status, 200);
    assert.equal(c.body.status, 'cancelled');
    assert.equal(await seats(), was - 1);
    assert.equal((await reg.call('POST', `/api/bookings/${ref}/cancel`, {})).status, 409);
  });

  it('staff see bookings only within their bookings.read scope (DEC-16)', async () => {
    const anyId = (await pool.query('SELECT id FROM booking LIMIT 1')).rows[0].id;
    const ownOnly = { id: '00000000-0000-4000-8000-000000000001', scopes: { 'bookings.read': ['own'], 'bookings.update': ['own'] } } as never;
    assert.equal((await bookings.queue(ownOnly)).length, 0);
    await assert.rejects(bookings.staffOne(ownOnly, anyId), /not found/i);
    await assert.rejects(bookings.decide(ownOnly, anyId, 'confirm', 'out of scope'), /not found/i);
    assert.equal((await bookings.waitlist(ownOnly)).length, 0, 'waitlist contacts follow the scope too');
    const everyone = { id: '00000000-0000-4000-8000-000000000002', scopes: { 'bookings.read': ['all'] } } as never;
    assert.ok((await bookings.queue(everyone)).length > 0);
    assert.ok((await bookings.waitlist(everyone)).length > 0);
  });

  it('options: departures inside the cut-off are closed; guest checkout can be switched off; settings are validated', async () => {
    const near = await desk.call('POST', `/api/admin/tours/${tourId}/departures`, { startDate: inDays(1), endDate: inDays(4), seatsTotal: 10, roomsTotal: 5 });
    const nearId = near.body.departures.find((d: { startDate: string }) => d.startDate === inDays(1)).id;
    assert.equal(near.body.departures.find((d: { id: string }) => d.id === nearId).availability, 'closed');
    assert.equal((await guest().call('POST', '/api/quotes', { departureId: nearId, adults: 2, rooms: { double: 1 } })).status, 410);
    assert.equal((await desk.call('PATCH', `/api/admin/departures/${depId}`, { seatsTotal: 1, reason: 'shrink' })).status, 409, 'not below seats sold');
    const dev = await person('dev.a', ['developer']);
    assert.equal((await desk.call('PUT', '/api/admin/booking-settings', { key: 'guest_checkout', value: false, reason: 'members only' })).status, 403);
    assert.equal((await dev.call('PUT', '/api/admin/booking-settings', { key: 'hold_minutes', value: 0, reason: 'bad' })).status, 400);
    assert.equal((await dev.call('PUT', '/api/admin/booking-settings', { key: 'guest_checkout', value: false, reason: 'pilot test' })).status, 200);
    assert.equal((await quoteFor(guest())).status, 403);
    assert.equal((await dev.call('PUT', '/api/admin/booking-settings', { key: 'guest_checkout', value: true, reason: 'back on' })).status, 200);
    const audit = await pool.query(`SELECT count(*)::int AS n FROM audit_event WHERE action = 'booking.setting_changed'`);
    assert.equal(audit.rows[0].n, 2);
  });

  it('checkout needs the age of every child and infant', async () => {
    const dep = await desk.call('POST', `/api/admin/tours/${tourId}/departures`, { startDate: inDays(50), endDate: inDays(53), seatsTotal: 10, roomsTotal: 5 });
    const id = dep.body.departures.find((d: { startDate: string }) => d.startDate === inDays(50)).id;
    const g = guest();
    const q = await g.call('POST', '/api/quotes', { departureId: id, adults: 1, childrenBed: 1, rooms: { single: 1 } });
    assert.equal(q.status, 201, JSON.stringify(q.body));
    const h = await g.call('POST', '/api/holds', { quoteId: q.body.id });
    const body = (age: number | null) => ({ token: h.body.guestToken, contactName: 'Uma', contactEmail: 'uma@example.com', travellers: [{ fullName: 'Uma Shetty', kind: 'adult', age: null }, { fullName: 'Little Shetty', kind: 'child_bed', age }] });
    assert.equal((await g.call('POST', `/api/bookings/${h.body.booking.reference}/checkout`, body(null))).status, 400);
    assert.equal((await g.call('POST', `/api/bookings/${h.body.booking.reference}/checkout`, body(7))).status, 200);
  });
});
