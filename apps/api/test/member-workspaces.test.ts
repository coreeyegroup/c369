/**
 * Phase 4 exit evidence (DEC-34): a Customer booking with a valid code traces to one Member and reaches eligibility
 * only after payment, delivery and the hold period; conflicting codes and unattributed bookings are recorded as
 * specified; a Freelancer assignment earns an approved fee without creating any Member sale credit. Also: online
 * enrolment under a hashed agreement with a second-person approval, effective-dated sponsors without loops, corrections
 * by a second person, compliance holds, KYC sealed and revealed with an audit, Members see no customer details, and
 * Freelancers see only their own work.
 * Must never: need a real payment company (sandbox only) or create anything payable.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import { DEFAULT_PROGRAMME_SETTINGS } from '@c369/contracts';
import { createApp } from '../src/app';
import { migrate } from '../src/db/migrator';
import { IdentityService } from '../src/identity/identity.service';
import { currentStep, totpAt } from '../src/identity/mfa';
import { LedgerService } from '../src/finance/ledger.service';
import { AttributionService } from '../src/programme/attribution.service';
import { workOutEligibility } from '../src/programme/eligibility';
import { istMonth } from '../src/programme/programme.common';
import { MIGRATIONS, client, resetDb, skipNoDb, testConfig } from './helpers';

const PW = 'test-pass-1';
type C = ReturnType<typeof client>;
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10);

describe('statement months', () => {
  it('groups by the date in Asia/Kolkata, not UTC', () => {
    assert.equal(istMonth('2027-01-31T20:00:00.000Z'), '2027-02');
    assert.equal(istMonth('2027-01-31T18:29:00.000Z'), '2027-01');
  });
});

describe('eligibility-v1 (pure rules)', () => {
  const base = {
    selfPurchase: false, selfPurchaseCounts: false, bookingStatus: 'confirmed', fulfillment: 'completed', endDate: '2027-01-10', today: '2027-02-01', holdDays: 14,
    value: 2_400_000, paid: 2_400_000, refunded: 0, disputed: 0, openDisputes: 0, holds: [] as string[], memberActive: true,
  };
  it('is eligible only when paid, travelled and past the hold', () => {
    assert.deepEqual(workOutEligibility(base), { state: 'eligible', reason: 'Paid, travelled and past the hold period', basis: 2_400_000, eligibleFrom: '2027-01-24' });
    assert.equal(workOutEligibility({ ...base, today: '2027-01-23' }).state, 'estimated', 'inside the hold period');
    assert.equal(workOutEligibility({ ...base, today: '2027-01-24' }).state, 'eligible', 'from the first day after the hold');
    assert.equal(workOutEligibility({ ...base, paid: 600_000 }).reason, 'Waiting for full payment');
    assert.equal(workOutEligibility({ ...base, fulfillment: 'not_started' }).reason, 'Waiting for the trip to be completed');
    assert.equal(workOutEligibility({ ...base, bookingStatus: 'pending_confirmation' }).state, 'estimated');
  });
  it('holds, disputes, refunds, cancellations, no-shows and own purchases', () => {
    assert.equal(workOutEligibility({ ...base, holds: ['fraud review'] }).reason, 'On hold: fraud review');
    assert.equal(workOutEligibility({ ...base, openDisputes: 1 }).state, 'held');
    assert.equal(workOutEligibility({ ...base, memberActive: false }).state, 'held');
    assert.deepEqual([workOutEligibility({ ...base, bookingStatus: 'cancelled' }).state, workOutEligibility({ ...base, bookingStatus: 'cancelled' }).basis], ['not_eligible', 0]);
    assert.equal(workOutEligibility({ ...base, fulfillment: 'no_show' }).state, 'not_eligible');
    assert.equal(workOutEligibility({ ...base, selfPurchase: true }).state, 'not_eligible');
    assert.equal(workOutEligibility({ ...base, selfPurchase: true, selfPurchaseCounts: true }).state, 'eligible');
    // A goodwill refund lowers what was kept: the basis is what was paid and kept, never more than the value.
    const r = workOutEligibility({ ...base, value: 2_000_000, refunded: 400_000 });
    assert.deepEqual([r.state, r.basis], ['eligible', 2_000_000]);
    const short = workOutEligibility({ ...base, refunded: 500_000 });
    assert.deepEqual([short.state, short.basis], ['estimated', 1_900_000]);
    assert.equal(workOutEligibility({ ...base, fulfillment: 'partially_performed' }).state, 'eligible');
  });
});

describe('Member and Freelancer workspaces (PostgreSQL)', { skip: skipNoDb }, () => {
  let app: INestApplication;
  let base: string;
  let pool: Pool;
  let ids: IdentityService;
  let desk: C, approver: C, approver2: C, admin: C, compliance: C, dev: C;
  let asha: C, ravi: C, neha: C;
  let ashaId: string, raviId: string, nehaId: string;
  let ashaCode: string, raviCode: string;
  let dep: string;
  let tourId: string;

  before(async () => {
    pool = await resetDb();
    await migrate(pool, MIGRATIONS);
    app = await createApp(testConfig());
    app.useLogger(false);
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
    ids = app.get(IdentityService);
    desk = await person('desk.m', ['booking_operator']);
    approver = await person('appr.m', ['independent_approver']);
    approver2 = await person('appr.m2', ['independent_approver']);
    admin = await person('admin.m', ['admin']);
    compliance = await person('comp.m', ['compliance']);
    dev = await person('dev.m', ['developer']);
    for (const c of [approver, approver2, compliance, dev]) await twoStep(c);
    const created = await desk.call('POST', '/api/admin/tours', {
      code: 'coorg-coffee',
      draft: {
        title: 'Coorg Coffee Trails', summary: 'Three nights', category: 'domestic', destination: 'Coorg, Karnataka', nights: 3,
        itinerary: [{ day: 1, title: 'Arrive', details: 'Check in' }], inclusions: ['Hotel'], exclusions: ['Flights'], supplierName: 'Hill Stays', contractingModel: 'agent',
        priceSingle: 1_800_000, priceDouble: 1_200_000, priceTriple: 1_000_000, priceChildBed: 800_000, priceChildNoBed: 500_000, priceInfant: 0, childMaxAge: 11, infantMaxAge: 1,
        addons: [], cancellation: [{ daysBefore: 30, refundPercent: 90 }], policyText: 'Tiers.', note: 'first',
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    tourId = created.body.id;
    await desk.call('POST', `/api/admin/tours/${tourId}/submit`, { note: 'ready' });
    const vid = (await desk.call('GET', `/api/admin/tours/${tourId}`)).body.open.id;
    assert.equal((await approver.call('POST', `/api/admin/tours/${tourId}/versions/${vid}/decision`, { approve: true, note: 'all ok' })).status, 201);
    dep = await departure(40);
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
  async function departure(days: number): Promise<string> {
    const r = await desk.call('POST', `/api/admin/tours/${tourId}/departures`, { startDate: inDays(days), endDate: inDays(days + 3), seatsTotal: 60, roomsTotal: 30, supplement: 0, allowDuplicate: true });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.departures.find((d: { startDate: string }) => d.startDate === inDays(days)).id;
  }
  const setting = (key: string, value: unknown) => dev.call('PUT', '/api/admin/programme-settings', { key, value, reason: 'test' });
  const userId = async (username: string) => (await pool.query('SELECT id FROM app_user WHERE username = $1', [username])).rows[0].id as string;

  /** A guest (or the given client) books 2 adults; returns the checkout response too. */
  async function book(opts: { g?: C; memberCode?: string; share?: string; email?: string; expect?: number; departureId?: string } = {}) {
    const g = opts.g ?? client(base);
    const q = await g.call('POST', '/api/quotes', { departureId: opts.departureId ?? dep, adults: 2, rooms: { double: 1 } });
    assert.equal(q.status, 201, JSON.stringify(q.body));
    const extra: Record<string, string> = opts.share ? { cookie: `${g.cookie ? `${g.cookie}; ` : ''}c369_by=${opts.share}.${Math.floor(Date.now() / 1000) - 60}` } : {};
    const h = await g.call('POST', '/api/holds', { quoteId: q.body.id }, extra);
    assert.equal(h.status, 201, JSON.stringify(h.body));
    const { booking, guestToken: token } = h.body;
    const co = await g.call('POST', `/api/bookings/${booking.reference}/checkout`, {
      token: token ?? undefined, contactName: 'Meera Rao', contactEmail: opts.email ?? 'meera@example.com', contactMobile: '9876543210', memberCode: opts.memberCode ?? '',
      travellers: [{ fullName: 'Meera Rao', kind: 'adult', age: null }, { fullName: 'Arun Rao', kind: 'adult', age: null }],
    });
    assert.equal(co.status, opts.expect ?? 200, JSON.stringify(co.body));
    return { g, ref: booking.reference as string, id: booking.id as string, token: token as string };
  }
  const credit = async (bookingId: string) => (await pool.query(`SELECT * FROM sale_attribution WHERE booking_id = $1 ORDER BY version_no DESC`, [bookingId])).rows;

  it('migration: standard programme settings, counsel switches off, the new permission and the agreement pages', async () => {
    const s = (await desk.call('GET', '/api/admin/programme-settings')).body;
    assert.deepEqual(s, DEFAULT_PROGRAMME_SETTINGS);
    assert.equal(s.member_enrolment, false);
    assert.equal(s.kyc_collection, false);
    assert.equal((await desk.call('PUT', '/api/admin/programme-settings', { key: 'member_enrolment', value: true, reason: 'x' })).status, 403, 'only settings people');
    const page = await client(base).call('GET', '/api/site/pages/member-agreement');
    assert.equal(page.status, 200, JSON.stringify(page.body));
    assert.match(page.body.body, /never earns anything/);
  });

  it('online enrolment: switched off, then applied with a sponsor, approved by a second person, Member ID given', async () => {
    // Ravi becomes a Member through the accounts desk (role grant): an active staff enrolment is recorded.
    ravi = await person('ravi.m', ['customer'], 'Ravi Kumar');
    raviId = await userId('ravi.m');
    assert.equal((await dev.call('POST', `/api/admin/accounts/${raviId}/roles`, { role: 'member', reason: 'pilot Member' })).status, 201);
    const re = (await pool.query(`SELECT status, via FROM programme_enrolment WHERE user_id = $1`, [raviId])).rows[0];
    assert.deepEqual([re.status, re.via], ['active', 'staff']);
    ravi = client(base);
    assert.equal((await ravi.call('POST', '/api/auth/login', { login: 'ravi.m', password: PW })).status, 200);
    raviCode = (await pool.query('SELECT member_code FROM app_user WHERE id = $1', [raviId])).rows[0].member_code;

    asha = await person('asha.m', ['customer'], 'Asha Rao');
    ashaId = await userId('asha.m');
    const me = (await asha.call('GET', '/api/me/programme')).body;
    assert.equal(me.member.enrolment, null);
    assert.equal(me.member.agreement.versionNo, 0);
    const apply = { agreementVersion: 0, sponsorCode: raviCode, city: 'Mysuru', declarations: { noFeePaid: true, noPurchaseRequired: true, rulesRead: true } };
    assert.equal((await asha.call('POST', '/api/me/programme/member', apply)).status, 403, 'closed until switched on');
    assert.equal((await setting('member_enrolment', true)).status, 200);
    assert.equal((await asha.call('POST', '/api/me/programme/member', { ...apply, declarations: { noFeePaid: true, noPurchaseRequired: false, rulesRead: true } })).status, 400);
    assert.equal((await asha.call('POST', '/api/me/programme/member', { ...apply, agreementVersion: 3 })).status, 409, 'must accept the current text');
    assert.equal((await asha.call('POST', '/api/me/programme/member', { ...apply, sponsorCode: 'M999999' })).status, 400, 'unknown sponsor');
    const ok = await asha.call('POST', '/api/me/programme/member', apply);
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal(ok.body.status, 'applied');
    assert.equal((await asha.call('POST', '/api/me/programme/member', apply)).status, 409, 'one open enrolment');
    const acc = (await pool.query('SELECT slug, version_no, body_sha256 FROM agreement_acceptance WHERE user_id = $1', [ashaId])).rows[0];
    assert.deepEqual([acc.slug, acc.version_no], ['member-agreement', 0]);
    assert.match(acc.body_sha256, /^[0-9a-f]{64}$/);
    assert.equal((await asha.call('GET', '/api/me/member/sales')).status, 403, 'no Member data before approval');

    // Approval: the desk lacks the permission; an approver approves; Asha gets the role, an ID and her sponsor.
    assert.equal((await desk.call('POST', `/api/admin/enrolments/${ok.body.id}/decision`, { approve: true, note: 'looks fine' })).status, 403);
    assert.equal((await approver.call('POST', `/api/admin/enrolments/${ok.body.id}/decision`, { approve: true, note: 'Agreement and declarations checked' })).status, 200);
    asha = client(base);
    await asha.call('POST', '/api/auth/login', { login: 'asha.m', password: PW });
    const after = (await asha.call('GET', '/api/me/programme')).body;
    assert.equal(after.member.enrolment.status, 'active');
    assert.equal(after.member.agreement.current, true);
    assert.deepEqual([after.member.sponsor.name, after.member.sponsor.memberId], ['Ravi', raviCode]);
    ashaCode = (await pool.query('SELECT member_code FROM app_user WHERE id = $1', [ashaId])).rows[0].member_code;
    assert.match(ashaCode, /^M\d{6}$/);
    // No money, points or award anywhere for joining or sponsoring.
    for (const t of ['commission_entry', 'commission_calculation', 'commission_adjustment']) assert.equal((await pool.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n, 0, t);
    // 0.29.0: the ledger and payouts exist now; enrolling writes nothing to them, and there is still no table for points or bonuses.
    await app.get(LedgerService).sweep();
    for (const t of ['journal', 'payout_batch', 'payout_item', 'payout_source']) assert.equal((await pool.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n, 0, t);
    const tables = (await pool.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name ~ '(point|bonus)'`)).rows;
    assert.deepEqual(tables, []);
  });

  it('sponsors are effective-dated, append-only and never loop', async () => {
    neha = await person('neha.m', ['customer', 'member'], 'Neha Shah');
    nehaId = await userId('neha.m');
    // Neha under Asha (admin with members.profile.update); then Ravi under Neha would loop Ravi → Neha → Asha → Ravi.
    assert.equal((await admin.call('POST', `/api/admin/members/${nehaId}/sponsor`, { sponsorCode: ashaCode, reason: 'Introduced by Asha (email of 17 Dec)' })).status, 200);
    const loop = await admin.call('POST', `/api/admin/members/${raviId}/sponsor`, { sponsorCode: (await pool.query('SELECT member_code FROM app_user WHERE id = $1', [nehaId])).rows[0].member_code, reason: 'try' });
    assert.equal(loop.status, 400, JSON.stringify(loop.body));
    assert.match(loop.body.message, /loop/);
    assert.equal((await admin.call('POST', `/api/admin/members/${nehaId}/sponsor`, { sponsorCode: raviCode, reason: 'Corrected: Ravi introduced Neha' })).status, 200);
    const hist = (await admin.call('GET', `/api/admin/members/${nehaId}/sponsors`)).body;
    assert.equal(hist.length, 2, 'both rows kept');
    await assert.rejects(pool.query('DELETE FROM member_sponsor'), /append-only|not allowed|forbid/i);
    const people = (await admin.call('GET', '/api/admin/programme/member/people')).body;
    assert.equal(people.find((p: { userId: string }) => p.userId === raviId).introduced, 2, 'Asha and Neha, now');
  });

  it('a booking with a valid Member ID traces to one Member and becomes eligible only after the approved events', async () => {
    assert.equal((await book({ memberCode: 'M123456', expect: 400 })).ref.length > 0, true, 'an unknown ID is refused so the customer can fix it');
    const b = await book({ memberCode: ashaCode.toLowerCase(), departureId: await departure(50) });
    let rows = await credit(b.id);
    assert.equal(rows.length, 1);
    assert.deepEqual([rows[0].member_id, rows[0].source, rows[0].conflict, rows[0].self_purchase], [ashaId, 'code', false, false]);
    let sales = (await asha.call('GET', '/api/me/member/sales')).body;
    const sale = sales.sales.find((s: { id: string }) => s.id === rows[0].id);
    assert.equal(sale.state, 'estimated');
    assert.equal(sale.customer, 'M. R.', 'initials only');
    assert.ok(!JSON.stringify(sales).includes('Meera') && !JSON.stringify(sales).includes('meera@') && !JSON.stringify(sales).includes(b.ref), 'no name, email or reference');

    // Confirm, pay in full (sandbox), deliver: still estimated inside the hold period, eligible after it.
    assert.equal((await desk.call('POST', `/api/admin/bookings/${b.id}/decision`, { action: 'confirm', reason: 'Hotel confirmed' })).status, 200);
    const pay = await b.g.call('POST', `/api/bookings/${b.ref}/payments`, { option: 'full', token: b.token });
    assert.equal(pay.status, 200, JSON.stringify(pay.body));
    await client(base).call('POST', `/api/payments/sandbox/${pay.body.checkoutUrl.split('/').pop()}`, { outcome: 'success' });
    const s = { ...DEFAULT_PROGRAMME_SETTINGS, member_enrolment: true };
    await AttributionService.refreshOne(pool, b.id, s);
    let last = (await pool.query(`SELECT state, reason FROM attribution_eligibility WHERE booking_id = $1 ORDER BY id DESC LIMIT 1`, [b.id])).rows[0];
    assert.deepEqual([last.state, last.reason], ['estimated', 'Waiting for the trip to be completed']);
    await pool.query(`UPDATE departure SET start_date = $2, end_date = $3 WHERE id = (SELECT departure_id FROM booking WHERE id = $1)`, [b.id, inDays(-4), inDays(-1)]);
    assert.equal((await desk.call('POST', `/api/admin/bookings/${b.id}/fulfillment`, { outcome: 'completed', evidence: 'Tour leader report' })).status, 200);
    await AttributionService.refreshOne(pool, b.id, s);
    last = (await pool.query(`SELECT state, reason FROM attribution_eligibility WHERE booking_id = $1 ORDER BY id DESC LIMIT 1`, [b.id])).rows[0];
    assert.equal(last.state, 'estimated');
    assert.match(last.reason, /hold period/);
    await AttributionService.refreshOne(pool, b.id, s, inDays(30));
    last = (await pool.query(`SELECT state, basis, evidence FROM attribution_eligibility WHERE booking_id = $1 ORDER BY id DESC LIMIT 1`, [b.id])).rows[0];
    assert.deepEqual([last.state, Number(last.basis)], ['eligible', 2_400_000]);
    assert.equal(last.evidence.paid, 2_400_000, 'the evidence is kept with the state');
    const n = (await pool.query(`SELECT count(*)::int AS n FROM attribution_eligibility WHERE booking_id = $1`, [b.id])).rows[0].n;
    await AttributionService.refreshOne(pool, b.id, s, inDays(30));
    assert.equal((await pool.query(`SELECT count(*)::int AS n FROM attribution_eligibility WHERE booking_id = $1`, [b.id])).rows[0].n, n, 'no new row when nothing changed');

    // A compliance hold holds it; releasing (by anyone with holds.release) lets the sweep work it out again.
    const hold = await compliance.call('POST', '/api/admin/programme-holds', { bookingReference: b.ref, reason: 'Related-party check' });
    assert.equal(hold.status, 201, JSON.stringify(hold.body));
    rows = await credit(b.id);
    last = (await pool.query(`SELECT state, reason FROM attribution_eligibility WHERE booking_id = $1 ORDER BY id DESC LIMIT 1`, [b.id])).rows[0];
    assert.deepEqual([last.state, last.reason], ['held', 'On hold: Related-party check']);
    assert.equal((await compliance.call('POST', `/api/admin/programme-holds/${hold.body.id}/release`, { note: 'Checked, not related' })).status, 200);
    sales = (await asha.call('GET', '/api/me/member/sales')).body;
    assert.equal(sales.summary.estimated.count + sales.summary.eligible.count >= 1, true);
    assert.equal(sales.statements.length >= 1, true);
  });

  it('conflicting code and link: the code wins and the conflict is recorded; an unattributed booking is recorded as none', async () => {
    const raviShare = (await ravi.call('GET', '/api/me/share')).body.code;
    const b = await book({ memberCode: ashaCode, share: raviShare });
    const [a] = await credit(b.id);
    assert.deepEqual([a.member_id, a.source, a.conflict], [ashaId, 'code', true]);
    assert.deepEqual(a.candidates.map((c: { source: string; outcome: string }) => `${c.source}:${c.outcome}`), ['code:won', 'link:lost on priority']);
    const linkOnly = await book({ share: raviShare });
    assert.deepEqual((await credit(linkOnly.id)).map((r) => [r.member_id, r.source, r.conflict]), [[raviId, 'link', false]]);
    const none = await book();
    assert.deepEqual((await credit(none.id)).map((r) => [r.member_id, r.source]), [[null, 'none']]);
    const conflicts = (await approver.call('GET', '/api/admin/attributions?filter=conflict')).body;
    assert.ok(conflicts.some((r: { reference: string }) => r.reference === b.ref));
    const unattributed = (await approver.call('GET', '/api/admin/attributions?filter=unattributed')).body;
    assert.ok(unattributed.some((r: { reference: string }) => r.reference === none.ref));
    // Switching the checkout box off ignores a code (recorded as ignored), the link still counts.
    await setting('checkout_member_code', false);
    const ignored = await book({ memberCode: 'M000000', share: raviShare });
    const [ig] = await credit(ignored.id);
    assert.deepEqual([ig.member_id, ig.source], [raviId, 'link']);
    assert.equal(ig.candidates[0].outcome, 'ignored');
    await setting('checkout_member_code', true);
  });

  it('a Member buying with their own ID is recorded as their own purchase and never eligible; repeat bookings when switched on', async () => {
    const own = await book({ g: asha, memberCode: ashaCode });
    const [a] = await credit(own.id);
    assert.deepEqual([a.member_id, a.self_purchase], [ashaId, true]);
    const e = (await pool.query(`SELECT state FROM attribution_eligibility WHERE booking_id = $1 ORDER BY id DESC LIMIT 1`, [own.id])).rows[0];
    assert.equal(e.state, 'not_eligible');

    await setting('repeat_customer_days', 365);
    await book({ memberCode: raviCode, email: 'repeat@example.com' });
    const again = await book({ email: 'repeat@example.com' });
    assert.deepEqual((await credit(again.id)).map((r) => [r.member_id, r.source]), [[raviId, 'repeat']]);
    await setting('repeat_customer_days', 0);
  });

  it('a correction is asked by one person and decided by another, adding a version; suspension stops new credit', async () => {
    const b = await book({ memberCode: raviCode });
    const req = await admin.call('POST', `/api/admin/attributions/${b.id}/corrections`, { toMemberCode: ashaCode, reason: 'Customer says Asha helped (call 17 Dec)' });
    assert.equal(req.status, 201, JSON.stringify(req.body));
    assert.equal((await admin.call('POST', `/api/admin/attributions/${b.id}/corrections`, { toMemberCode: '', reason: 'again' })).status, 409, 'one open correction');
    assert.equal((await admin.call('POST', `/api/admin/attribution-corrections/${req.body.id}/decision`, { approve: true, note: 'ok' })).status, 403, 'not the asker');
    const dec = await approver.call('POST', `/api/admin/attribution-corrections/${req.body.id}/decision`, { approve: true, note: 'Call notes checked' });
    assert.equal(dec.status, 200, JSON.stringify(dec.body));
    const rows = await credit(b.id);
    assert.deepEqual(rows.map((r) => [r.version_no, r.member_id, r.source]), [[2, ashaId, 'correction'], [1, raviId, 'code']]);
    await assert.rejects(pool.query('UPDATE sale_attribution SET member_id = NULL'), /append-only|not allowed|forbid/i);

    // Suspended Ravi: his ID no longer credits; reinstated, it does again.
    assert.equal((await compliance.call('POST', `/api/admin/programme/member/people/${raviId}/status`, { action: 'suspend', reason: 'Complaint under review' })).status, 200);
    await book({ memberCode: raviCode, expect: 400 });
    assert.equal((await compliance.call('POST', `/api/admin/programme/member/people/${raviId}/status`, { action: 'reinstate', reason: 'Complaint closed' })).status, 200);
    await book({ memberCode: raviCode });
  });

  it('Members raise questions that someone else answers', async () => {
    const sales = (await asha.call('GET', '/api/me/member/sales')).body.sales;
    const d = await asha.call('POST', '/api/me/disputes', { programme: 'member', subject: 'credit', saleId: sales[0].id, message: 'Why is this still estimated?' });
    assert.equal(d.status, 201, JSON.stringify(d.body));
    assert.match(d.body.number, /^Q-\d{6}$/);
    assert.equal((await neha.call('POST', '/api/me/disputes', { programme: 'member', subject: 'credit', saleId: sales[0].id, message: 'Not mine to ask' })).status, 404, 'only own sales');
    const list = (await admin.call('GET', '/api/admin/programme-disputes')).body;
    assert.ok(list.some((x: { id: string; bookingReference: string }) => x.id === d.body.id && x.bookingReference.startsWith('C369-')), 'staff see the booking');
    assert.equal((await admin.call('POST', `/api/admin/programme-disputes/${d.body.id}/answer`, { answer: 'It becomes eligible 14 days after the trip ends.', close: true })).status, 200);
    const mine = (await asha.call('GET', '/api/me/disputes')).body;
    assert.equal(mine[0].status, 'closed');
  });

  it('KYC: switched off by default; PAN sealed, verified by someone else, revealed only with an audit', async () => {
    assert.equal((await asha.call('POST', '/api/me/kyc', { pan: 'ABCDE1234F', nameOnPan: 'Asha Rao' })).status, 403);
    await setting('kyc_collection', true);
    assert.equal((await asha.call('POST', '/api/me/kyc', { pan: 'ABCD1234F', nameOnPan: 'Asha Rao' })).status, 400);
    assert.equal((await asha.call('POST', '/api/me/kyc', { pan: 'abcde1234f', nameOnPan: 'Asha Rao' })).status, 200);
    const row = (await pool.query('SELECT pan_sealed, pan_last4, status FROM programme_kyc WHERE user_id = $1', [ashaId])).rows[0];
    assert.ok(!row.pan_sealed.includes('ABCDE1234F'), 'sealed at rest');
    assert.deepEqual([row.pan_last4, row.status], ['234F', 'submitted']);
    assert.equal((await compliance.call('POST', `/api/admin/kyc/${ashaId}/decision`, { approve: true, note: 'Matches the PAN card' })).status, 200);
    const reveal = await compliance.call('POST', `/api/admin/kyc/${ashaId}/reveal`, { reason: 'TDS filing check' });
    assert.equal(reveal.status, 200, JSON.stringify(reveal.body));
    assert.equal(reveal.body.pan, 'ABCDE1234F');
    assert.equal((await pool.query(`SELECT count(*)::int AS n FROM audit_event WHERE action = 'kyc.revealed' AND entity_id = $1`, [ashaId])).rows[0].n, 1);
    assert.equal((await admin.call('POST', `/api/admin/kyc/${ashaId}/reveal`, { reason: 'curious' })).status, 403);
  });

  it('a Freelancer assignment earns a fee approved by someone else, separately from any Member credit', async () => {
    const before = (await pool.query('SELECT count(*)::int AS n FROM sale_attribution')).rows[0].n;
    const f = await person('fr.k', ['customer', 'freelancer'], 'Kavya Iyer');
    const fid = await userId('fr.k');
    const other = await person('fr.o', ['customer', 'freelancer'], 'Omar Khan');
    const work = await desk.call('POST', '/api/admin/work', { freelancerId: fid, title: 'Coorg itinerary refresh', scope: 'Update day plans and hotel notes for the March departures', fee: 350_000, dueDate: inDays(10) });
    assert.equal(work.status, 201, JSON.stringify(work.body));
    const id = work.body.id;
    assert.equal((await other.call('POST', `/api/me/work/${id}/respond`, { action: 'accept' })).status, 404, 'not their assignment');
    assert.equal((await other.call('GET', '/api/me/work')).body.assignments.length, 0);
    assert.equal((await f.call('POST', `/api/me/work/${id}/submit`, { note: 'done' })).status, 409, 'accept first');
    assert.equal((await f.call('POST', `/api/me/work/${id}/respond`, { action: 'accept' })).status, 200);
    // A scope change sends it back for the Freelancer to accept the new terms.
    assert.equal((await desk.call('PUT', `/api/admin/work/${id}`, { title: 'Coorg itinerary refresh', scope: 'Update day plans, hotel notes and the packing list', fee: 400_000, dueDate: inDays(12), reason: 'Packing list added' })).status, 200);
    assert.equal((await f.call('GET', '/api/me/work')).body.assignments[0].status, 'offered');
    await f.call('POST', `/api/me/work/${id}/respond`, { action: 'accept' });
    assert.equal((await f.call('POST', `/api/me/work/${id}/submit`, { note: 'Updated all three files', evidence: 'Shared drive folder Coorg-March' })).status, 200);
    assert.equal((await desk.call('POST', `/api/admin/work/${id}/review`, { action: 'revision', note: 'Add the rain plan' })).status, 200);
    await f.call('POST', `/api/me/work/${id}/submit`, { note: 'Rain plan added', evidence: 'Same folder' });
    assert.equal((await desk.call('POST', `/api/admin/work/${id}/review`, { action: 'complete', note: 'Checked against the brief' })).status, 200);
    assert.equal((await dev.call('POST', `/api/admin/work/${id}/fee`, { approve: true, note: 'Fee as agreed' })).status, 200, 'the Developer did not create it');
    const w = (await f.call('GET', '/api/me/work')).body;
    assert.equal(w.assignments[0].status, 'approved');
    assert.equal(w.assignments[0].fee, 400_000);
    assert.deepEqual(w.statements.map((s: { approved: number; total: number }) => [s.approved, s.total]), [[1, 400_000]]);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM sale_attribution')).rows[0].n, before, 'no Member credit from work');

    // The creator can never approve the fee (service and database).
    const w2 = await desk.call('POST', '/api/admin/work', { freelancerId: fid, title: 'Supplier follow-up', scope: 'Call three hotels about rooms', fee: 50_000 });
    await f.call('POST', `/api/me/work/${w2.body.id}/respond`, { action: 'accept' });
    await f.call('POST', `/api/me/work/${w2.body.id}/submit`, { note: 'Called all three' });
    await approver.call('POST', `/api/admin/work/${w2.body.id}/review`, { action: 'complete', note: 'fine' }).then((r) => assert.equal(r.status, 403, 'approvers do not review work'));
    await desk.call('POST', `/api/admin/work/${w2.body.id}/review`, { action: 'complete', note: 'Notes received' });
    await assert.rejects(pool.query(`UPDATE work_assignment SET status = 'approved', fee_decided_by = created_by WHERE id = $1`, [w2.body.id]), /check/i);
    assert.equal((await approver2.call('POST', `/api/admin/work/${w2.body.id}/fee`, { approve: false, note: 'Not in scope for a fee' })).status, 200);
    assert.equal((await desk.call('POST', '/api/admin/work', { freelancerId: raviId, title: 'Not a freelancer', scope: 'Should fail', fee: 1 })).status, 400);
  });

  it('online Freelancer application and staff enrolment both need a second person', async () => {
    const p = await person('fr.new', ['customer'], 'Priya Das');
    const apply = { agreementVersion: 0, city: 'Kochi', skills: ['Itineraries'], languages: 'English, Malayalam', about: '' };
    assert.equal((await p.call('POST', '/api/me/programme/freelancer', apply)).status, 403);
    await setting('freelancer_applications', true);
    const ok = await p.call('POST', '/api/me/programme/freelancer', apply);
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal((await desk.call('POST', `/api/admin/enrolments/${ok.body.id}/decision`, { approve: true, note: 'Portfolio checked' })).status, 200);
    assert.ok((await pool.query(`SELECT 1 FROM user_role WHERE user_id = (SELECT id FROM app_user WHERE username = 'fr.new') AND role_code = 'freelancer'`)).rowCount);

    await person('walkin', ['customer'], 'Walk In');
    const st = await admin.call('POST', '/api/admin/enrolments', { login: 'walkin', programme: 'member', note: 'Signed paper agreement at office' });
    assert.equal(st.status, 201, JSON.stringify(st.body));
    assert.equal((await approver.call('POST', `/api/admin/enrolments/${st.body.id}/decision`, { approve: false, note: 'Agreement copy missing' })).status, 200);
    assert.equal((await pool.query('SELECT status FROM programme_enrolment WHERE id = $1', [st.body.id])).rows[0].status, 'rejected');
  });

  it('resigning removes the role, keeps the Member ID and records nothing owed', async () => {
    assert.equal((await neha.call('POST', '/api/me/programme/member/resign', { reason: 'No time' })).status, 200);
    assert.ok(!(await pool.query(`SELECT 1 FROM user_role WHERE user_id = $1 AND role_code = 'member'`, [nehaId])).rowCount);
    assert.ok((await pool.query('SELECT member_code FROM app_user WHERE id = $1', [nehaId])).rows[0].member_code);
  });
});
