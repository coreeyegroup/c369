/**
 * 0.17.0 exit evidence (DEC-27, website audit fixes): trip facts travel from the draft to the public tour; an
 * international checkout asks nationality, date of birth and the passport check (never a passport number) and takes
 * an optional GSTIN; reviews are off until switched on, come only from a confirmed booking whose journey has ended,
 * one per booking, and show to the public only after a second person publishes them; questions about a journey and
 * custom-trip requests reach the enquiries desk.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import { createApp } from '../src/app';
import { migrate } from '../src/db/migrator';
import { ReviewService } from '../src/catalog/review.service';
import { IdentityService } from '../src/identity/identity.service';
import { MIGRATIONS, client, resetDb, skipNoDb, testConfig } from './helpers';

const PW = 'test-pass-1';
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10);
const details = {
  startPoint: 'Dubai airport, 2 PM', endPoint: 'Dubai airport, noon', groupSize: 'Up to 12', guide: 'English and Hindi-speaking guide', meals: 'Breakfast daily',
  fitness: 'easy', bestSeason: 'November to March', stays: [{ nights: 4, place: 'Dubai', hotel: 'Marina hotel or similar' }], documents: '',
  faqs: [{ q: 'Is the desert safari included?', a: 'Yes, on day 3.' }],
};
const draft = (over: Record<string, unknown> = {}) => ({
  title: 'Dubai City and Desert', category: 'international', destination: 'Dubai, United Arab Emirates', nights: 4, priceDouble: 6_200_000, priceSingle: 8_000_000,
  cancellation: [{ daysBefore: 30, refundPercent: 90 }], details, ...over,
});

describe('traveller trust: tour facts, international checkout, reviews, enquiries (PostgreSQL)', { skip: skipNoDb }, () => {
  let app: INestApplication;
  let base: string;
  let pool: Pool;
  let ids: IdentityService;
  let desk: ReturnType<typeof client>;
  let appr: ReturnType<typeof client>;
  let dev: ReturnType<typeof client>;
  let depId: string;
  let ref = '';
  let token = '';

  before(async () => {
    pool = await resetDb();
    await migrate(pool, MIGRATIONS);
    app = await createApp(testConfig());
    app.useLogger(false);
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
    ids = app.get(IdentityService);
    desk = await person('desk.trust', ['booking_operator']);
    appr = await person('appr.trust', ['independent_approver']);
    dev = await person('dev.trust', ['developer']);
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

  it('trip facts, stays, documents and questions go from the draft to the public tour; a bad fitness level is refused', async () => {
    assert.equal((await desk.call('POST', '/api/admin/tours', { code: 'dubai-bad', draft: draft({ details: { ...details, fitness: 'extreme' } }) })).status, 400);
    const t = await desk.call('POST', '/api/admin/tours', { code: 'dubai-escape', draft: draft() });
    assert.equal(t.status, 201, JSON.stringify(t.body));
    await desk.call('POST', `/api/admin/tours/${t.body.id}/submit`, { note: 'ready' });
    const vid = (await desk.call('GET', `/api/admin/tours/${t.body.id}`)).body.open.id;
    assert.equal((await appr.call('POST', `/api/admin/tours/${t.body.id}/versions/${vid}/decision`, { approve: true, note: 'checked' })).status, 201);
    const d = await desk.call('POST', `/api/admin/tours/${t.body.id}/departures`, { startDate: inDays(40), endDate: inDays(44), seatsTotal: 10, roomsTotal: 5 });
    depId = d.body.departures[0].id;
    const pub = (await guest().call('GET', '/api/tours/dubai-escape')).body;
    assert.deepEqual(pub.version.details, details);
    // A tour saved without details (older editor) gets the empty set, not an error.
    const old = await desk.call('POST', '/api/admin/tours', { code: 'goa-old', draft: { title: 'Goa', category: 'domestic', destination: 'Goa', nights: 2, priceDouble: 900_000 } });
    assert.equal(old.status, 201);
    assert.equal(old.body.open.details.stays.length, 0);
  });

  it('an international checkout needs nationality, date of birth and the passport check, keeps no passport number, and takes an optional GSTIN', async () => {
    const g = guest();
    const q = await g.call('POST', '/api/quotes', { departureId: depId, adults: 2, rooms: { double: 1 } });
    const h = await g.call('POST', '/api/holds', { quoteId: q.body.id });
    ref = h.body.booking.reference;
    token = h.body.guestToken;
    assert.equal(h.body.booking.category, 'international');
    const base2 = { token, contactName: 'Asha Rao', contactEmail: 'asha@example.com' };
    const plain = [{ fullName: 'Asha Rao', kind: 'adult' }, { fullName: 'Ravi Rao', kind: 'adult' }];
    let r = await g.call('POST', `/api/bookings/${ref}/checkout`, { ...base2, travellers: plain, passportsValid: true });
    assert.equal(r.status, 400);
    assert.match(r.body.message, /nationality/);
    const full = plain.map((t, i) => ({ ...t, nationality: 'Indian', dateOfBirth: i ? '1988-02-03' : '1990-05-06' }));
    r = await g.call('POST', `/api/bookings/${ref}/checkout`, { ...base2, travellers: full });
    assert.equal(r.status, 400);
    assert.match(r.body.message, /passport/);
    r = await g.call('POST', `/api/bookings/${ref}/checkout`, { ...base2, travellers: full, passportsValid: true, gstin: 'NOT-A-GSTIN' });
    assert.equal(r.status, 400, 'GSTIN shape is checked');
    r = await g.call('POST', `/api/bookings/${ref}/checkout`, { ...base2, travellers: full, passportsValid: true, gstin: '29abcde1234f1z5' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.gstin, '29ABCDE1234F1Z5');
    assert.deepEqual(r.body.travellers.map((t: { nationality: string; dateOfBirth: string }) => [t.nationality, t.dateOfBirth]), [['Indian', '1990-05-06'], ['Indian', '1988-02-03']]);
    const cols = (await pool.query(`SELECT column_name FROM information_schema.columns WHERE table_name IN ('booking', 'booking_traveller') AND column_name LIKE '%passport%'`)).rows.map((x) => x.column_name);
    assert.deepEqual(cols, ['passports_valid'], 'no passport number is stored');
  });

  it('reviews: off until switched on; only after a confirmed journey has ended; one per booking; public only once a second person publishes', async () => {
    const g = guest();
    const body = { token, rating: 5, title: 'Wonderful trip', body: 'Everything was arranged beautifully and the desert evening was magical.', displayName: 'Asha R., Bengaluru' };
    assert.equal((await g.call('POST', `/api/bookings/${ref}/review`, body)).status, 403, 'reviews are off by default');
    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'reviews_enabled', value: true, reason: 'launch reviews' })).status, 200);
    let r = await g.call('POST', `/api/bookings/${ref}/review`, body);
    assert.equal(r.status, 400, 'not confirmed yet');
    const id = (await pool.query('SELECT id FROM booking WHERE reference = $1', [ref])).rows[0].id;
    assert.equal((await desk.call('POST', `/api/admin/bookings/${id}/decision`, { action: 'confirm', reason: 'hotel confirmed' })).status, 200);
    r = await g.call('POST', `/api/bookings/${ref}/review`, body);
    assert.equal(r.status, 400, 'the journey has not ended');
    assert.match(r.body.message, /once it has ended/);
    await pool.query(`UPDATE departure SET start_date = current_date - 10, end_date = current_date - 6 WHERE id = $1`, [depId]);
    assert.equal((await guest().call('GET', `/api/bookings/${ref}/review`)).status, 404, 'a stranger cannot see the review state');
    assert.equal((await g.call('GET', `/api/bookings/${ref}/review?t=${token}`)).body.canReview, true);
    assert.equal((await g.call('GET', `/api/bookings/${ref}/review?email=asha@example.com`)).body.canReview, true, 'reference and checkout email work too');
    assert.equal((await g.call('POST', `/api/bookings/${ref}/review`, { ...body, rating: 6 })).status, 400);
    r = await g.call('POST', `/api/bookings/${ref}/review`, body);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.review.status, 'pending');
    assert.equal(r.body.canReview, false);
    assert.equal((await g.call('POST', `/api/bookings/${ref}/review`, body)).status, 409, 'one review per booking');
    assert.equal((await guest().call('GET', '/api/reviews?tour=dubai-escape')).body.count, 0, 'not public before a decision');
    const list = await desk.call('GET', '/api/admin/reviews');
    assert.equal(list.status, 403, 'publishing reviews needs catalog.publish');
    const queue = (await appr.call('GET', '/api/admin/reviews?status=pending')).body;
    assert.equal(queue.length, 1);
    // Reviews have no region, branch or owner: a catalog.publish scope narrower than "all" sees and decides none.
    const reviews = app.get(ReviewService);
    const ownOnly = { id: '00000000-0000-4000-8000-000000000001', scopes: { 'catalog.publish': ['own'] } } as never;
    assert.equal((await reviews.list(ownOnly)).length, 0, 'an own-only scope lists no reviews');
    await assert.rejects(reviews.decide(ownOnly, queue[0].id, 'published', 'out of scope', {} as never), /not found/i);
    assert.equal((await appr.call('POST', `/api/admin/reviews/${queue[0].id}/decision`, { status: 'published', note: '' })).status, 400, 'a note is required');
    assert.equal((await appr.call('POST', `/api/admin/reviews/${queue[0].id}/decision`, { status: 'published', note: 'genuine, no personal details' })).status, 201);
    const pub = (await guest().call('GET', '/api/reviews?tour=dubai-escape')).body;
    assert.equal(pub.count, 1);
    assert.equal(pub.average, 5);
    assert.equal(pub.items[0].displayName, 'Asha R., Bengaluru');
    assert.equal(pub.items[0].bookingReference, undefined, 'the public never sees the booking');
    const audit = await pool.query(`SELECT action FROM audit_event WHERE action LIKE 'review.%' ORDER BY id`);
    assert.deepEqual(audit.rows.map((x) => x.action), ['review.received', 'review.published']);
    // Switching reviews off hides them again; nothing is deleted.
    await dev.call('PUT', '/api/admin/site-settings', { key: 'reviews_enabled', value: false, reason: 'pause' });
    assert.equal((await guest().call('GET', '/api/reviews')).body.count, 0);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM tour_review')).rows[0].n, 1);
  });

  it('a question about a journey and a custom-trip request reach the enquiries desk', async () => {
    const q = await guest().call('POST', '/api/enquiries', {
      service: 'journey_question', name: 'Meera', email: 'meera@example.com', interest: 'Dubai City and Desert (dubai-escape)', message: 'Is there a vegetarian option?', consent: true,
    });
    assert.equal(q.status, 201, JSON.stringify(q.body));
    const c = await guest().call('POST', '/api/enquiries', { service: 'custom_trip', name: 'Kiran', email: 'kiran@example.com', destinations: 'Japan', message: 'Ten days in April for two.', consent: true });
    assert.equal(c.status, 201);
    const rows = (await pool.query('SELECT service FROM enquiry ORDER BY created_at')).rows.map((x) => x.service);
    assert.deepEqual(rows, ['journey_question', 'custom_trip']);
  });

  it('new Website settings have safe defaults: reviews and search engines off, international details on', async () => {
    const site = (await guest().call('GET', '/api/site')).body;
    assert.equal(site.search_indexing, false);
    assert.equal(site.international_details, true);
    assert.ok(site.tcs_note.includes('TCS'));
    assert.ok(!JSON.stringify(site).toLowerCase().includes('tour desk'), 'no staff wording in public texts');
  });
});
