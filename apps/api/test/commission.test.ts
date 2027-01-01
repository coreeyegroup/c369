/**
 * Phase 5 exit evidence on a real database (DEC-39): a plan goes from draft to live through two people, a booking
 * freezes the plan that applies, an eligible sale is awarded once, refunds and corrections add entries, an explicit
 * No commission stops the fallback, a later version never changes history, and previews write no award.
 * The tour costs ₹30,000 for two with ₹5,000 left for the company, as in the build plan.
 * Must never: need a real payment company, or make anything payable.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import { PLAN_TEMPLATES, type PlanConfig } from '@c369/contracts';
import { createApp } from '../src/app';
import { CommissionService } from '../src/commission/commission.service';
import { migrate } from '../src/db/migrator';
import { IdentityService } from '../src/identity/identity.service';
import { currentStep, totpAt } from '../src/identity/mfa';
import { AttributionService } from '../src/programme/attribution.service';
import { MIGRATIONS, client, resetDb, skipNoDb, testConfig } from './helpers';

const PW = 'test-pass-1';
const R = 100;
type C = ReturnType<typeof client>;
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10);
const API = '/api/admin/commission';

describe('Commission Control Center (PostgreSQL)', { skip: skipNoDb }, () => {
  let app: INestApplication;
  let base: string;
  let pool: Pool;
  let ids: IdentityService;
  let svc: CommissionService;
  let desk: C, author: C, approver: C, finance: C, auditor: C;
  const members: { id: string; code: string; c: C }[] = [];
  let tourId: string;
  let versionId: string;
  let next = 30;

  before(async () => {
    pool = await resetDb();
    await migrate(pool, MIGRATIONS);
    app = await createApp(testConfig());
    app.useLogger(false);
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
    ids = app.get(IdentityService);
    svc = app.get(CommissionService);
    desk = await person('desk.c', ['booking_operator']);
    author = await person('author.c', ['plan_author']);
    approver = await person('appr.c', ['independent_approver']);
    finance = await person('fin.c', ['finance_preparer']);
    auditor = await person('aud.c', ['auditor']);
    await twoStep(approver);
    // Four Members in one sponsor line: m0 was introduced by m1, m1 by m2, m2 by m3.
    for (let i = 0; i < 4; i++) {
      const c = await person(`mem.c${i}`, ['customer', 'member'], `Member${i} Line`);
      const row = (await pool.query('SELECT id, member_code FROM app_user WHERE username = $1', [`mem.c${i}`])).rows[0];
      members.push({ id: row.id, code: row.member_code, c });
    }
    for (let i = 0; i < 3; i++) await pool.query(`INSERT INTO member_sponsor (member_id, sponsor_id, source, valid_from) VALUES ($1, $2, 'staff', now() - interval '1 day')`, [members[i]!.id, members[i + 1]!.id]);
    const created = await desk.call('POST', '/api/admin/tours', {
      code: 'hampi-stones',
      draft: {
        title: 'Hampi Stones', summary: 'Three nights', category: 'domestic', destination: 'Hampi, Karnataka', nights: 3, itinerary: [], inclusions: [], exclusions: [], supplierName: 'Hill Stays', contractingModel: 'principal',
        priceSingle: null, priceDouble: 15_000 * R, priceTriple: null, priceChildBed: null, priceChildNoBed: null, priceInfant: null, childMaxAge: 11, infantMaxAge: 1, addons: [], cancellation: [{ daysBefore: 1, refundPercent: 90 }], policyText: '', note: 'first',
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    tourId = created.body.id;
    await desk.call('POST', `/api/admin/tours/${tourId}/submit`, { note: 'ready' });
    const vid = (await desk.call('GET', `/api/admin/tours/${tourId}`)).body.open.id;
    assert.equal((await approver.call('POST', `/api/admin/tours/${tourId}/versions/${vid}/decision`, { approve: true, note: 'all ok' })).status, 201);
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
  async function twoStep(c: C) {
    const setup = await c.call('POST', '/api/auth/mfa/setup');
    assert.equal((await c.call('POST', '/api/auth/mfa/confirm', { code: totpAt(setup.body.secret, currentStep()) })).status, 200);
  }
  async function ok(p: Promise<{ status: number; body: any }>, status = 200) {
    const r = await p;
    assert.equal(r.status, status, JSON.stringify(r.body));
    return r.body;
  }
  async function departure(): Promise<string> {
    const d = next++;
    const r = await ok(desk.call('POST', `/api/admin/tours/${tourId}/departures`, { startDate: inDays(d), endDate: inDays(d + 3), seatsTotal: 20, roomsTotal: 10, supplement: 0 }), 201);
    return r.departures.find((x: { startDate: string }) => x.startDate === inDays(d)).id;
  }
  async function book(opts: { by?: C; code?: string; dep?: string; email?: string } = {}) {
    const g = opts.by ?? client(base);
    const dep = opts.dep ?? (await departure());
    const q = await ok(g.call('POST', '/api/quotes', { departureId: dep, adults: 2, rooms: { double: 1 } }), 201);
    const { booking, guestToken: token } = await ok(g.call('POST', '/api/holds', { quoteId: q.id }), 201);
    await ok(g.call('POST', `/api/bookings/${booking.reference}/checkout`, {
      token: token ?? undefined, contactName: 'Meera Rao', contactEmail: opts.email ?? 'meera@example.com', memberCode: opts.code ?? members[0]!.code,
      travellers: [{ fullName: 'Meera Rao', kind: 'adult', age: null }, { fullName: 'Arun Rao', kind: 'adult', age: null }],
    }));
    return { g, id: booking.id as string, ref: booking.reference as string, token: token as string, dep };
  }
  /** Confirmed, paid with test money, travelled and past the hold period. */
  async function complete(b: Awaited<ReturnType<typeof book>>) {
    await ok(desk.call('POST', `/api/admin/bookings/${b.id}/decision`, { action: 'confirm', reason: 'Hotel confirmed' }));
    const pay = await ok(b.g.call('POST', `/api/bookings/${b.ref}/payments`, { option: 'full', token: b.token ?? undefined }));
    await client(base).call('POST', `/api/payments/sandbox/${pay.checkoutUrl.split('/').pop()}`, { outcome: 'success' });
    await pool.query(`UPDATE departure SET start_date = $2, end_date = $3 WHERE id = $1`, [b.dep, inDays(-20), inDays(-17)]);
    await ok(desk.call('POST', `/api/admin/bookings/${b.id}/fulfillment`, { outcome: 'completed', evidence: 'Tour leader report' }));
    return b;
  }
  const sweep = async () => {
    await app.get(AttributionService).refreshAll();
    return svc.sweep();
  };
  const entries = async (bookingId: string) =>
    (await pool.query(`SELECT kind, slot, member_id, amount::int, test FROM commission_entry WHERE booking_id = $1 ORDER BY id`, [bookingId])).rows;
  const net = async (bookingId: string) => {
    const { rows } = await pool.query(`SELECT member_id, sum(amount)::int AS n FROM commission_entry WHERE booking_id = $1 GROUP BY member_id`, [bookingId]);
    return members.map((m) => (rows.find((r) => r.member_id === m.id)?.n ?? 0) / R);
  };
  const count = async (t: string) => (await pool.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n as number;
  async function assign(body: Record<string, unknown>) {
    const a = await ok(author.call('POST', `${API}/assignments`, { target: '', startsOn: '', reason: 'pilot', ...body }), 201);
    await ok(approver.call('POST', `${API}/assignments/${a.id}/decision`, { approve: true, note: 'Checked' }));
    return a.id as string;
  }
  async function approvedVersion(name: string, config: PlanConfig) {
    const p = await ok(author.call('POST', `${API}/plans`, { name, config, note: '' }), 201);
    await ok(author.call('POST', `${API}/simulate`, { versionId: p.versionId, case: sale }));
    await ok(author.call('POST', `${API}/versions/${p.versionId}/submit`));
    await ok(approver.call('POST', `${API}/versions/${p.versionId}/decision`, { approve: true, note: 'Figures checked' }));
    return p as { id: string; versionId: string };
  }
  const sale = { saleValue: 30_000 * R, contribution: 5_000 * R, travellers: 2, members: [0, 1, 2, 3].map((i) => ({ name: `M${i}`, eligible: true })) };

  it('a plan is written by one person, previewed, approved by another, and then fixed', async () => {
    assert.equal((await desk.call('GET', API)).status, 403);
    const p = await ok(author.call('POST', `${API}/plans`, { name: 'Sunflower test', config: PLAN_TEMPLATES.sunflower, note: 'build plan figures' }), 201);
    versionId = p.versionId;
    assert.equal((await author.call('POST', `${API}/plans`, { name: 'sunflower TEST', config: PLAN_TEMPLATES.sunflower })).status, 409, 'one plan per name');
    assert.equal((await author.call('POST', `${API}/plans`, { name: 'Broken', config: { ...PLAN_TEMPLATES.direct, maxPaidDepth: 3, traversalLimit: 3 } })).status, 400);
    assert.match((await author.call('POST', `${API}/versions/${versionId}/submit`)).body.message, /preview/i);

    const s = await ok(author.call('POST', `${API}/simulate`, { versionId, case: sale, afterRefund: { saleValue: 29_000 * R, contribution: 4_000 * R, travellers: 2 } }));
    assert.deepEqual(s.result.lines.map((l: { paid: number }) => l.paid / R), [1000, 250, 100, 50]);
    assert.deepEqual([s.result.total / R, s.result.companyKeeps / R, s.change / R], [1400, 3600, -270]);
    assert.deepEqual([await count('commission_entry'), await count('commission_calculation')], [0, 0], 'a preview awards nothing');

    await ok(author.call('POST', `${API}/versions/${versionId}/submit`));
    assert.equal((await author.call('PUT', `${API}/versions/${versionId}`, { config: PLAN_TEMPLATES.sunflower })).status, 409, 'no change while it waits');
    assert.equal((await author.call('POST', `${API}/versions/${versionId}/decision`, { approve: true, note: 'mine' })).status, 403);
    await ok(approver.call('POST', `${API}/versions/${versionId}/decision`, { approve: true, note: 'Figures checked' }));
    await assert.rejects(pool.query(`UPDATE commission_plan_version SET config = '{}' WHERE id = $1`, [versionId]), /cannot be changed/);
    await assert.rejects(pool.query(`UPDATE commission_plan_version SET status = 'draft' WHERE id = $1`, [versionId]), /cannot go from/);
    await assert.rejects(pool.query(`UPDATE commission_plan_version SET decided_by = created_by WHERE id = $1`, [versionId]), /check/i);
  });

  it('a plan that pays beyond the seller goes live only after counsel’s review is recorded', async () => {
    const a = await ok(author.call('POST', `${API}/assignments`, { scope: 'company', target: '', versionId, startsOn: '', reason: 'Company default' }), 201);
    assert.equal((await author.call('POST', `${API}/assignments/${a.id}/decision`, { approve: true, note: 'mine' })).status, 403);
    const no = await approver.call('POST', `${API}/assignments/${a.id}/decision`, { approve: true, note: 'Checked' });
    assert.equal(no.status, 409);
    assert.match(no.body.message, /counsel/i);
    assert.equal((await author.call('POST', `${API}/versions/${versionId}/counsel`, { reference: 'Letter 12 of Rao & Co', reviewedOn: inDays(0) })).status, 403);
    assert.equal((await approver.call('POST', `${API}/versions/${versionId}/counsel`, { reference: 'Letter 12 of Rao & Co', reviewedOn: inDays(3) })).status, 400, 'not in the future');
    await ok(approver.call('POST', `${API}/versions/${versionId}/counsel`, { reference: 'Letter 12 of Rao & Co', reviewedOn: inDays(0) }));
    await ok(approver.call('POST', `${API}/assignments/${a.id}/decision`, { approve: true, note: 'Checked' }));
    assert.equal((await approver.call('POST', `${API}/versions/${versionId}/retire`, { reason: 'try' })).status, 409, 'in use');
    const d = await ok(author.call('GET', API));
    assert.equal(d.assignments.find((x: { id: string }) => x.id === a.id).phase, 'live');
  });

  let first: Awaited<ReturnType<typeof book>>;
  it('without approved costs an eligible sale waits for a person; with them it is awarded once', async () => {
    first = await complete(await book());
    await sweep();
    assert.deepEqual(await entries(first.id), []);
    let e = await ok(finance.call('GET', `${API}/earnings`));
    assert.match(e.attention.find((x: { reference: string }) => x.reference === first.ref).why, /costs/i);

    const m = await ok(author.call('POST', `${API}/margins`, { scope: 'offer', target: tourId, costPerTraveller: 12_000 * R, costPerBooking: 400 * R, percentBps: 200, source: 'Quote HS-22' }), 201);
    await ok(approver.call('POST', `${API}/margins/${m.id}/decision`, { approve: true, note: 'Matches the quote' }));
    await Promise.all([sweep(), sweep(), sweep()]);
    await sweep();
    assert.deepEqual(await net(first.id), [1000, 250, 100, 50]);
    const rows = await entries(first.id);
    assert.equal(rows.length, 4, 'repeated calculations add nothing');
    assert.ok(rows.every((r) => r.kind === 'award' && r.test === true), 'paid with test money');
    e = await ok(finance.call('GET', `${API}/earnings`));
    assert.equal(e.attention.length, 0);
    assert.deepEqual([e.months[0].total, e.months[0].test], [1400 * R, 1400 * R], 'all of it from test payments');
    await assert.rejects(pool.query('UPDATE commission_entry SET amount = 1'), /append-only|not allowed|forbid/i);
    await assert.rejects(pool.query('DELETE FROM commission_calculation'), /append-only|not allowed|forbid/i);
    const trace = await ok(finance.call('GET', `${API}/bookings/${first.id}`));
    assert.equal(trace[0].result.companyKeeps, 3600 * R);
    assert.match(trace[0].planLabel, /Sunflower test, version 1/);
  });

  it('Members see their own awards and why, never the customer or the seller below them', async () => {
    const mine = await ok(members[0]!.c.call('GET', '/api/me/member/earnings'));
    assert.equal(mine.total, 1000 * R);
    assert.equal(mine.months[0].entries[0].what, 'Your own sale');
    assert.equal(Object.values(mine.earned)[0], 1000 * R);
    const up = await ok(members[1]!.c.call('GET', '/api/me/member/earnings'));
    assert.deepEqual([up.total, up.months[0].entries[0].what], [250 * R, 'Sale by a Member you introduced']);
    assert.ok(!/Meera|Member0|C369-|meera@/.test(JSON.stringify(up)));
    assert.equal((await desk.call('GET', '/api/me/member/earnings')).status, 403);
    const terms = await ok(members[0]!.c.call('GET', '/api/me/member/terms'));
    assert.match(terms[0].rules[0], /20% of what the company keeps/);
  });

  it('a smaller sale takes back the difference; a cancelled one takes back everything, and no more', async () => {
    const b = await complete(await book());
    await sweep();
    await pool.query(`INSERT INTO booking_amendment (booking_id, kind, price_delta, reason) VALUES ($1, 'itinerary_change', $2, 'Coach broke down')`, [b.id, -1_000 * R]);
    await sweep();
    // ₹29,000 less ₹24,000, ₹400 and 2% leaves ₹4,020.
    assert.deepEqual(await net(b.id), [804, 201, 80.4, 50]);
    assert.deepEqual((await entries(b.id)).slice(4).map((r) => [r.kind, r.slot, r.amount / R]), [['adjustment', 0, -196], ['adjustment', 1, -49], ['adjustment', 2, -19.6]]);
    await pool.query(`UPDATE booking SET status = 'cancelled' WHERE id = $1`, [b.id]);
    await sweep();
    await sweep();
    assert.deepEqual(await net(b.id), [0, 0, 0, 0]);
    assert.deepEqual(await net(first.id), [1000, 250, 100, 50], 'other sales are untouched');
  });

  it('a hold keeps what was awarded; a correction moves the award to the right Member', async () => {
    const b = await complete(await book());
    await sweep();
    await pool.query(`INSERT INTO programme_hold (booking_id, reason, placed_by) VALUES ($1, 'check', $2)`, [b.id, (await pool.query(`SELECT id FROM app_user WHERE username = 'aud.c'`)).rows[0].id]);
    await sweep();
    assert.deepEqual(await net(b.id), [1000, 250, 100, 50]);
    await pool.query(`UPDATE programme_hold SET released_at = now()`);
    await pool.query(`INSERT INTO sale_attribution (booking_id, version_no, member_id, source, rule) VALUES ($1, 2, $2, 'correction', 'test')`, [b.id, members[2]!.id]);
    await sweep();
    assert.deepEqual(await net(b.id), [0, 0, 1000, 250], 'm2 sold it, m3 introduced m2');
  });

  it('the sponsor line is the one at booking; a Member who bought the trip earns nothing from it', async () => {
    const b = await book({ by: members[1]!.c, email: 'own@example.com' });
    const later = await person('mem.late', ['customer', 'member'], 'Late Sponsor');
    void later;
    await pool.query(`INSERT INTO member_sponsor (member_id, sponsor_id, source) SELECT $1, id, 'staff' FROM app_user WHERE username = 'mem.late'`, [members[0]!.id]);
    await complete(b);
    await sweep();
    assert.deepEqual(await net(b.id), [1000, 0, 100, 50], 'm1 is the customer: skipped');
    const t = await ok(finance.call('GET', `${API}/bookings/${b.id}`));
    assert.match(t[0].result.lines[1].reason, /bought this trip/);
    await pool.query(`INSERT INTO member_sponsor (member_id, sponsor_id, source, reason) VALUES ($1, $2, 'staff', 'back')`, [members[0]!.id, members[1]!.id]);
  });

  it('the most specific assignment wins, No commission stops the search, and later plans never change a booking', async () => {
    const dep = await departure();
    await assign({ scope: 'departure', target: dep, versionId: null });
    const none = await complete(await book({ dep }));
    await sweep();
    assert.deepEqual(await entries(none.id), []);
    const frozen = (await pool.query('SELECT outcome, trace FROM booking_commission WHERE booking_id = $1', [none.id])).rows[0];
    assert.equal(frozen.outcome, 'no_commission');

    const before = await book();
    const d = await approvedVersion('Direct tour plan', { ...PLAN_TEMPLATES.direct, capBps: 5000, depths: [{ ...PLAN_TEMPLATES.direct.depths[0]!, rateBps: 1000 }] });
    await assign({ scope: 'offer', target: tourId, versionId: d.versionId });
    const after = await book();
    await complete(before);
    await complete(after);
    await sweep();
    assert.deepEqual(await net(before.id), [1000, 250, 100, 50], 'booked under the company plan');
    assert.deepEqual(await net(after.id), [500, 0, 0, 0], 'booked under the tour plan');

    // A second version replaces the first from now on, and only for new bookings.
    const v2 = await ok(author.call('POST', `${API}/plans/${d.id}/versions`, { config: { ...PLAN_TEMPLATES.direct, capBps: 5000 }, note: 'raise' }), 201);
    const old = await book();
    await ok(author.call('POST', `${API}/simulate`, { versionId: v2.versionId, case: sale }));
    await ok(author.call('POST', `${API}/versions/${v2.versionId}/submit`));
    await ok(approver.call('POST', `${API}/versions/${v2.versionId}/decision`, { approve: true, note: 'ok then' }));
    await assign({ scope: 'offer', target: tourId, versionId: v2.versionId });
    const fresh = await book();
    await complete(old);
    await complete(fresh);
    await sweep();
    assert.deepEqual([(await net(old.id))[0], (await net(fresh.id))[0]], [500, 1000]);
    const live = (await ok(author.call('GET', API))).assignments.filter((a: { scope: string; phase: string }) => a.scope === 'offer' && a.phase === 'live');
    assert.equal(live.length, 1, 'one live assignment per scope');
  });

  it('a start date in the past or an overlapping window is refused; ending an assignment needs an approver', async () => {
    assert.equal((await author.call('POST', `${API}/assignments`, { scope: 'category', target: 'domestic', versionId, startsOn: inDays(-2), reason: 'back date' })).status, 400);
    const cat = (startsOn: string) => author.call('POST', `${API}/assignments`, { scope: 'category', target: 'international', versionId, startsOn, reason: 'season' });
    const a = await ok(cat(inDays(20)), 201);
    await ok(approver.call('POST', `${API}/assignments/${a.id}/decision`, { approve: true, note: 'ok then' }));
    const b = await ok(cat(inDays(10)), 201);
    assert.equal((await approver.call('POST', `${API}/assignments/${b.id}/decision`, { approve: true, note: 'ok then' })).status, 409, 'a later one is already planned');
    assert.equal((await author.call('POST', `${API}/assignments/${a.id}/end`, { reason: 'stop' })).status, 403);
    await ok(approver.call('POST', `${API}/assignments/${a.id}/end`, { reason: 'Season dropped' }));
    await ok(approver.call('POST', `${API}/assignments/${b.id}/decision`, { approve: true, note: 'ok now' }));
  });

  it('a manual correction needs two people, stays in the booking budget and goes with the sale', async () => {
    const ask = (amount: number, by = finance) => by.call('POST', `${API}/adjustments`, { bookingReference: first.ref, memberCode: members[0]!.code, amount, reason: 'Agreed by phone' });
    assert.equal((await ask(50 * R, author)).status, 403);
    assert.equal((await ask(200 * R)).status, 400, 'only ₹100 of the ₹1,500 budget is left');
    assert.equal((await ask(-2_000 * R)).status, 400, 'more than was awarded');
    const a = await ok(ask(100 * R), 201);
    assert.equal((await finance.call('POST', `${API}/adjustments/${a.id}/decision`, { approve: true, note: 'mine' })).status, 403);
    await ok(approver.call('POST', `${API}/adjustments/${a.id}/decision`, { approve: true, note: 'Call notes checked' }));
    assert.equal((await approver.call('POST', `${API}/adjustments/${a.id}/decision`, { approve: true, note: 'again' })).status, 409);
    assert.equal((await net(first.id))[0], 1100);
    await pool.query(`UPDATE booking SET status = 'cancelled' WHERE id = $1`, [first.id]);
    await sweep();
    assert.deepEqual(await net(first.id), [0, 0, 0, 0], 'the correction goes back with the sale');
  });

  it('a correction never outlives the budget of a smaller sale, or a credit that moved to someone else', async () => {
    const b = await complete(await book());
    await sweep();
    assert.deepEqual(await net(b.id), [1000, 0, 0, 0], 'the tour plan: 20%, cap 50% of ₹5,000');
    const a = await ok(finance.call('POST', `${API}/adjustments`, { bookingReference: b.ref, memberCode: members[0]!.code, amount: 1_500 * R, reason: 'Agreed by phone' }), 201);
    await ok(approver.call('POST', `${API}/adjustments/${a.id}/decision`, { approve: true, note: 'Checked' }));
    await pool.query(`INSERT INTO booking_amendment (booking_id, kind, price_delta, reason) VALUES ($1, 'itinerary_change', $2, 'Coach broke down')`, [b.id, -1_000 * R]);
    await sweep();
    assert.deepEqual(await net(b.id), [2010, 0, 0, 0], 'cap 50% of ₹4,020, correction included');
    await pool.query(`INSERT INTO sale_attribution (booking_id, version_no, member_id, source, rule) VALUES ($1, 2, $2, 'correction', 'test')`, [b.id, members[2]!.id]);
    await sweep();
    assert.deepEqual(await net(b.id), [0, 0, 804, 0], 'the former seller keeps nothing');
  });

  it('sales that wait for costs never hold up the ones behind them', async () => {
    const main = tourId;
    const made = await pool.query(`INSERT INTO tour_package (code, created_by) SELECT 'no-costs', created_by FROM tour_package WHERE id = $1 RETURNING id`, [main]);
    tourId = made.rows[0].id;
    await pool.query(
      `INSERT INTO tour_version SELECT (jsonb_populate_record(v, jsonb_build_object('id', gen_random_uuid(), 'package_id', $2::text))).* FROM tour_version v WHERE v.package_id = $1 AND v.status = 'published'`,
      [main, tourId],
    );
    const waits = await complete(await book());
    tourId = main;
    const ready = await complete(await book());
    await app.get(AttributionService).refreshAll();
    await svc.sweep(1);
    assert.deepEqual([await net(waits.id), await net(ready.id)], [[0, 0, 0, 0], [1000, 0, 0, 0]]);
  });

  it('a replay keeps to the monthly limits across its bookings', async () => {
    const p = await ok(author.call('POST', `${API}/plans`, { name: 'Monthly limit', config: { ...PLAN_TEMPLATES.direct, planMonthCap: 1_500 * R }, note: '' }), 201);
    const r = await ok(author.call('POST', `${API}/replay`, { versionId: p.versionId, days: 30 }));
    const { rows } = await pool.query(`SELECT count(DISTINCT to_char(end_date, 'YYYY-MM'))::int AS n FROM departure`);
    assert.ok(r.bookings > 2 * rows[0].n, 'enough bookings to reach the limit');
    assert.ok(r.awards > 0 && r.awards <= 1_500 * R * rows[0].n, `${r.awards} in ${rows[0].n} months`);
  });

  it('a finished month is closed by two people and keeps its statement', async () => {
    const now = inDays(0).slice(0, 7);
    assert.equal((await finance.call('POST', `${API}/months/${now}/close`)).status, 400, 'the month is still running');
    const past = '2026-01';
    await assert.rejects(pool.query(`INSERT INTO commission_entry (booking_id, calculation_id, member_id, kind, component, slot, amount, month, reason) SELECT booking_id, calculation_id, member_id, 'adjustment', 'depth', 9, 5, $1, 'late' FROM commission_entry LIMIT 1`, [past]), /current month/);
    await pool.query('ALTER TABLE commission_entry DISABLE TRIGGER commission_entry_month');
    await pool.query(`INSERT INTO commission_entry (booking_id, calculation_id, member_id, kind, component, slot, amount, month, reason) SELECT booking_id, calculation_id, member_id, 'adjustment', 'depth', 9, 500, $1, 'fixture' FROM commission_entry WHERE calculation_id IS NOT NULL LIMIT 1`, [past]);
    await pool.query('ALTER TABLE commission_entry ENABLE TRIGGER commission_entry_month');
    const c = await ok(finance.call('POST', `${API}/months/${past}/close`), 201);
    assert.equal((await finance.call('POST', `${API}/closes/${c.id}/decision`, { approve: true, note: 'mine' })).status, 403);
    await ok(approver.call('POST', `${API}/closes/${c.id}/decision`, { approve: true, note: 'Totals agree' }));
    assert.equal((await finance.call('POST', `${API}/months/${past}/close`)).status, 409);
    const row = (await ok(finance.call('GET', `${API}/earnings`))).months.find((m: { month: string }) => m.month === past);
    assert.deepEqual([row.close.status, row.total], ['closed', 500]);
  });

  it('previews on a real booking and over past bookings write nothing; costs are hidden from readers', async () => {
    const before = [await count('commission_entry'), await count('commission_calculation')];
    const b = await book();
    const s = await ok(author.call('POST', `${API}/simulate`, { versionId, bookingReference: b.ref }));
    assert.equal(s.result.total, 1400 * R);
    assert.match(s.result.lines[0].memberName, /Member0/);
    const r = await ok(author.call('POST', `${API}/replay`, { versionId, days: 30 }));
    assert.ok(r.bookings >= 5 && r.awards > 0 && r.members.length >= 4, JSON.stringify(r));
    assert.deepEqual([await count('commission_entry'), await count('commission_calculation')], before);
    assert.equal((await ok(auditor.call('GET', API))).margins, null);
    assert.equal((await auditor.call('POST', `${API}/simulate`, { versionId, case: sale })).status, 403);
    const est = await ok(members[0]!.c.call('GET', '/api/me/member/earnings'));
    assert.ok(Object.values(est.estimates).includes(1000 * R), 'an estimate for the new booking');
  });
});
