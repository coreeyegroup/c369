/**
 * Phase 3 exit evidence (DEC-33), in the sandbox: one booked, paid, delivered and reconciled tour; one partial
 * passenger refund; one full cancellation; duplicated and delayed provider events; a late capture that cannot revive
 * a cancelled booking or oversell; plus offline payments (two people), refunds above the Owner threshold, waitlist
 * offers, phone bookings, supplier records, amendments and the money rules as pure functions.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import { createApp } from '../src/app';
import { migrate } from '../src/db/migrator';
import { IdentityService } from '../src/identity/identity.service';
import { currentStep, totpAt } from '../src/identity/mfa';
import { PAYMENT_PROVIDER } from '../src/payments/provider';
import { SandboxProvider } from '../src/payments/sandbox.provider';
import { PaymentService } from '../src/payments/payment.service';
import { WaitlistOffers } from '../src/aftercare/waitlist.offers';
import { cancellationCalc, payOptions, tierFor, travellerShare } from '../src/payments/money';
import { financialYear } from '../src/payments/document.service';
import { MIGRATIONS, client, resetDb, skipNoDb, testConfig } from './helpers';

const PW = 'test-pass-1';
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10);
type C = ReturnType<typeof client>;

describe('money rules (pure)', () => {
  const totals = (value: number, paid = 0, refunded = 0) => ({ value, paid, refunded, disputed: 0 });
  it('offers a deposit or full payment before the balance date, the balance after a payment, nothing when paid', () => {
    const p = { depositPercent: 25, startDate: '2027-03-01', balanceDueDays: 30, today: '2026-12-17' };
    assert.deepEqual(payOptions(totals(2_400_000), p).options.map((o) => [o.option, o.amount]), [['deposit', 600_000], ['full', 2_400_000]]);
    assert.equal(payOptions(totals(2_400_000), p).balanceDueDate, '2027-01-30');
    assert.deepEqual(payOptions(totals(2_400_000, 600_000), p).options.map((o) => [o.option, o.amount]), [['balance', 1_800_000]]);
    assert.deepEqual(payOptions(totals(2_400_000, 2_400_000), p).options, []);
    assert.deepEqual(payOptions(totals(2_400_000), { ...p, today: '2027-02-01' }).options.map((o) => o.option), ['full'], 'inside the balance period: full only');
    assert.deepEqual(payOptions(totals(2_400_000), { ...p, depositPercent: 0 }).options.map((o) => o.option), ['full']);
  });
  it('picks the tier with the most days not above the days left; no tier means no refund', () => {
    const tiers = [{ daysBefore: 7, refundPercent: 50 }, { daysBefore: 30, refundPercent: 90 }];
    assert.equal(tierFor(tiers, 45), 90);
    assert.equal(tierFor(tiers, 30), 90);
    assert.equal(tierFor(tiers, 10), 50);
    assert.equal(tierFor(tiers, 3), 0);
  });
  it('cancellation: charge from the policy, capped at what was paid; refund never above what was paid', () => {
    const tiers = [{ daysBefore: 30, refundPercent: 90 }, { daysBefore: 7, refundPercent: 50 }];
    const full = cancellationCalc({ tiers, startDate: '2027-01-30', today: '2026-12-17', base: 2_400_000, totals: totals(2_400_000, 2_400_000), capped: true, cause: 'customer', full: true });
    assert.deepEqual([full.refundPercent, full.charge, full.refund, full.valueReduction], [90, 240_000, 2_160_000, 2_160_000]);
    const deposit = cancellationCalc({ tiers, startDate: '2026-12-27', today: '2026-12-17', base: 2_400_000, totals: totals(2_400_000, 600_000), capped: true, cause: 'customer', full: true });
    assert.deepEqual([deposit.refundPercent, deposit.charge, deposit.chargeCapped, deposit.refund], [50, 600_000, true, 0], 'charge 50% capped at the deposit');
    const uncapped = cancellationCalc({ tiers, startDate: '2026-12-27', today: '2026-12-17', base: 2_400_000, totals: totals(2_400_000, 600_000), capped: false, cause: 'customer', full: true });
    assert.deepEqual([uncapped.charge, uncapped.refund], [1_200_000, 0]);
    const operator = cancellationCalc({ tiers, startDate: '2026-12-20', today: '2026-12-17', base: 2_400_000, totals: totals(2_400_000, 2_400_000), capped: true, cause: 'operator', full: true });
    assert.deepEqual([operator.rule, operator.charge, operator.refund], ['no-fault-full-refund-v1', 0, 2_400_000]);
    const partial = cancellationCalc({ tiers, startDate: '2027-01-30', today: '2026-12-17', base: 1_200_000, totals: totals(2_400_000, 2_400_000), capped: true, cause: 'customer', full: false });
    assert.deepEqual([partial.charge, partial.valueReduction, partial.refund], [120_000, 1_080_000, 1_080_000]);
  });
  it('a traveller share comes from their own line and an equal share of per-person extras', () => {
    const lines = [
      { label: 'Adult, double room (per person)', quantity: 2, unit: 1_200_000, amount: 2_400_000 },
      { label: 'Children without a bed', quantity: 1, unit: 500_000, amount: 500_000 },
      { label: 'Jeep safari (per person)', quantity: 3, unit: 150_000, amount: 450_000 },
      { label: 'Airport pickup', quantity: 1, unit: 250_000, amount: 250_000 },
    ];
    const party = { adult: 2, child_bed: 0, child_no_bed: 1, infant: 0 };
    assert.equal(travellerShare(lines, party, ['adult']), 1_350_000);
    assert.equal(travellerShare(lines, party, ['child_no_bed']), 650_000);
    // A per-person add-on added after booking (₹1,000 each) goes with the traveller; one removed comes off.
    assert.equal(travellerShare(lines, party, ['adult'], 100_000), 1_450_000);
    assert.equal(travellerShare(lines, party, ['adult'], -150_000), 1_200_000);
  });
  it('document numbers follow the Indian financial year', () => {
    assert.equal(financialYear(new Date('2026-12-17T00:00:00Z')), '2026-27');
    assert.equal(financialYear(new Date('2027-03-31T12:00:00Z')), '2026-27');
    assert.equal(financialYear(new Date('2027-03-31T19:00:00Z')), '2027-28', 'after midnight in India it is 1 April');
  });
});

describe('Phase 3 payments, refunds and aftercare (PostgreSQL)', { skip: skipNoDb }, () => {
  let app: INestApplication;
  let base: string;
  let pool: Pool;
  let ids: IdentityService;
  let sb: SandboxProvider;
  let desk: C;
  let approver: C;
  let owner: C;
  let finA: C;
  let finB: C;
  let supplierOp: C;
  let tourId: string;
  let dep: string;

  before(async () => {
    pool = await resetDb();
    await migrate(pool, MIGRATIONS);
    app = await createApp(testConfig());
    app.useLogger(false);
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
    ids = app.get(IdentityService);
    sb = app.get(PAYMENT_PROVIDER) as SandboxProvider;
    desk = await person('desk.p', ['booking_operator']);
    approver = await person('appr.p', ['independent_approver']);
    owner = await person('owner.p', ['owner']);
    finA = await person('fin.a', ['finance_preparer']);
    finB = await person('fin.b', ['finance_preparer']);
    supplierOp = await person('sup.p', ['supplier_operator']);
    await twoStep(approver);
    await twoStep(owner);

    const created = await desk.call('POST', '/api/admin/tours', {
      code: 'hampi-ruins',
      draft: {
        title: 'Hampi Ruins and River', summary: 'Three nights', category: 'domestic', destination: 'Hampi, Karnataka', nights: 3,
        itinerary: [{ day: 1, title: 'Arrive', details: 'Check in' }], inclusions: ['Hotel'], exclusions: ['Flights'], supplierName: 'River Stays', contractingModel: 'agent',
        priceSingle: 1_800_000, priceDouble: 1_200_000, priceTriple: 1_000_000, priceChildBed: 800_000, priceChildNoBed: 500_000, priceInfant: 0, childMaxAge: 11, infantMaxAge: 1,
        addons: [{ code: 'jeep', name: 'Jeep safari', price: 150_000, per: 'person' }],
        cancellation: [{ daysBefore: 30, refundPercent: 90 }, { daysBefore: 7, refundPercent: 50 }], policyText: 'Refunds as per the tiers.', note: 'first',
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    tourId = created.body.id;
    await desk.call('POST', `/api/admin/tours/${tourId}/submit`, { note: 'ready' });
    const vid = (await desk.call('GET', `/api/admin/tours/${tourId}`)).body.open.id;
    assert.equal((await approver.call('POST', `/api/admin/tours/${tourId}/versions/${vid}/decision`, { approve: true, note: 'all ok' })).status, 201);
    dep = await departure(40, 40, 20);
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
  async function twoStep(c: C) {
    const setup = await c.call('POST', '/api/auth/mfa/setup');
    assert.equal((await c.call('POST', '/api/auth/mfa/confirm', { code: totpAt(setup.body.secret, currentStep()) })).status, 200);
  }
  async function departure(days: number, seats: number, rooms: number): Promise<string> {
    const r = await desk.call('POST', `/api/admin/tours/${tourId}/departures`, { startDate: inDays(days), endDate: inDays(days + 3), seatsTotal: seats, roomsTotal: rooms, supplement: 0, allowDuplicate: true });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.departures.find((d: { startDate: string; seatsTotal: number }) => d.startDate === inDays(days) && d.seatsTotal === seats).id;
  }

  /** A guest books 2 adults in a double room; the desk confirms unless told not to. */
  async function book(departureId = dep, confirm = true, email = 'guest@example.com') {
    const g = client(base);
    const q = await g.call('POST', '/api/quotes', { departureId, adults: 2, rooms: { double: 1 } });
    assert.equal(q.status, 201, JSON.stringify(q.body));
    const h = await g.call('POST', '/api/holds', { quoteId: q.body.id });
    assert.equal(h.status, 201, JSON.stringify(h.body));
    const { booking, guestToken: token } = h.body;
    const co = await g.call('POST', `/api/bookings/${booking.reference}/checkout`, {
      token, contactName: 'Meera Rao', contactEmail: email, contactMobile: '9876543210',
      travellers: [{ fullName: 'Meera Rao', kind: 'adult', age: null }, { fullName: 'Arun Rao', kind: 'adult', age: null }],
    });
    assert.equal(co.status, 200, JSON.stringify(co.body));
    if (confirm) assert.equal((await desk.call('POST', `/api/admin/bookings/${booking.id}/decision`, { action: 'confirm', reason: 'Hotel confirmed' })).status, 200);
    return { g, ref: booking.reference as string, id: booking.id as string, token: token as string };
  }
  const view = async (b: { g: C; ref: string; token: string }) => (await b.g.call('GET', `/api/bookings/${b.ref}?t=${b.token}`)).body;
  const staffView = async (id: string) => (await desk.call('GET', `/api/admin/bookings/${id}`)).body;

  /** Starts an online payment and returns the sandbox order id. */
  async function start(b: { g: C; ref: string; token: string }, option: string) {
    const r = await b.g.call('POST', `/api/bookings/${b.ref}/payments`, { option, token: b.token });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return { paymentId: r.body.paymentId as string, orderId: r.body.checkoutUrl.split('/').pop() as string, amount: r.body.amount as number };
  }
  const payOnSandbox = (orderId: string, outcome = 'success') => client(base).call('POST', `/api/payments/sandbox/${orderId}`, { outcome });
  const deliver = (ev: { raw: string; signature: string }) =>
    fetch(`${base}/api/payments/webhook/sandbox`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-c369-signature': ev.signature }, body: ev.raw }).then((r) => r.json() as Promise<{ ok: boolean; outcome: string }>);

  it('a booking is paid by deposit and balance, documented, delivered and reconciled; duplicated events change nothing', async () => {
    const journeyDep = await departure(45, 10, 5);
    const b = await book(journeyDep);
    let v = await view(b);
    assert.equal(v.status, 'confirmed');
    assert.deepEqual(v.money.options.map((o: { option: string; amount: number }) => [o.option, o.amount]), [['deposit', 600_000], ['full', 2_400_000]]);
    assert.ok(v.documents.some((d: { kind: string }) => d.kind === 'invoice'), 'invoice at confirmation');
    assert.equal((await b.g.call('POST', `/api/bookings/${b.ref}/payments`, { option: 'deposit' })).status, 404, 'no proof, no payment');

    const dep1 = await start(b, 'deposit');
    assert.equal(dep1.amount, 600_000);
    const page = await client(base).call('GET', `/api/payments/sandbox/${dep1.orderId}`);
    assert.equal(page.body.amount, 600_000);
    assert.equal((await payOnSandbox(dep1.orderId)).status, 200);
    v = await view(b);
    assert.deepEqual([v.money.paid, v.money.due], [600_000, 1_800_000]);
    assert.ok(v.documents.some((d: { kind: string }) => d.kind === 'receipt'));
    assert.ok(!v.documents.some((d: { kind: string }) => d.kind === 'voucher'), 'no voucher before full payment');
    assert.equal(v.payments[0].providerPaymentId, null, 'provider ids are for staff');

    // The same capture again (a new event id) and the same event twice: recorded once, money unchanged.
    const pay = (await pool.query('SELECT provider_payment_id FROM payment WHERE id = $1', [dep1.paymentId])).rows[0];
    const again = sb.event('payment.captured', { orderId: dep1.orderId, paymentId: pay.provider_payment_id, amount: 600_000 });
    assert.equal((await deliver(again)).outcome, 'already_captured');
    assert.equal((await deliver(again)).outcome, 'duplicate:already_captured');
    assert.equal((await view(b)).money.paid, 600_000);

    const bal = await start(b, 'balance');
    assert.equal(bal.amount, 1_800_000);
    await payOnSandbox(bal.orderId);
    v = await view(b);
    assert.deepEqual([v.money.paid, v.money.due], [2_400_000, 0]);
    const voucher = v.documents.find((d: { kind: string }) => d.kind === 'voucher');
    assert.ok(voucher, 'voucher once fully paid');
    const doc = await b.g.call('POST', `/api/bookings/${b.ref}/documents/${encodeURIComponent(voucher.number)}`, { token: b.token });
    assert.equal(doc.status, 200);
    assert.equal(doc.body.content.test, true, 'sandbox documents say TEST');
    assert.equal(doc.body.content.travellers.length, 2);
    const notices = (await staffView(b.id)).notices.map((n: { template: string; channel: string }) => `${n.channel}:${n.template}`);
    for (const t of ['email:payment_received', 'email:voucher_ready', 'sms:payment_received', 'email:confirmed']) assert.ok(notices.includes(t), t);

    const today = inDays(0);
    const rec = await finA.call('POST', '/api/admin/payments/reconcile', { from: today, to: today });
    assert.equal(rec.status, 200, JSON.stringify(rec.body));
    assert.ok(rec.body.counts.matched >= 2);
    assert.equal(rec.body.counts.mismatch, 0);
    const rerun = await finA.call('POST', '/api/admin/payments/reconcile', { from: today, to: today });
    assert.equal(rerun.body.counts.matched, 0, 'a second run imports nothing twice');

    const early = await desk.call('POST', `/api/admin/bookings/${b.id}/fulfillment`, { outcome: 'completed', evidence: 'Group returned' });
    assert.equal(early.status, 409, 'not before the trip starts');
    await pool.query(`UPDATE departure SET start_date = $2, end_date = $3 WHERE id = $1`, [journeyDep, inDays(-3), inDays(0)]);
    const done = await desk.call('POST', `/api/admin/bookings/${b.id}/fulfillment`, { outcome: 'completed', evidence: 'Tour leader report; hotel checkout slips' });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal(done.body.fulfillment, 'completed');
  });

  it('a partial passenger cancellation refunds the policy amount after a second person approves', async () => {
    const b = await book();
    const p = await start(b, 'full');
    await payOnSandbox(p.orderId);
    const before = (await pool.query('SELECT seats_booked FROM departure WHERE id = $1', [dep])).rows[0].seats_booked;
    const est = await desk.call('POST', `/api/admin/bookings/${b.id}/cancellation-estimate`, { scope: 'travellers', positions: [2] });
    assert.deepEqual([est.body.base, est.body.refundPercent, est.body.charge, est.body.refund], [1_200_000, 90, 120_000, 1_080_000]);
    const req = await desk.call('POST', `/api/admin/bookings/${b.id}/cancellations`, { scope: 'travellers', positions: [2], cause: 'customer', reason: 'Arun cannot travel' });
    assert.equal(req.status, 200, JSON.stringify(req.body));
    const cid = req.body.cancellation.id;
    assert.equal((await desk.call('POST', `/api/admin/cancellations/${cid}/decision`, { approve: true, note: 'self' })).status, 403, 'the desk cannot approve');
    const ok = await approver.call('POST', `/api/admin/cancellations/${cid}/decision`, { approve: true, note: 'Policy applied' });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const v = await staffView(b.id);
    assert.deepEqual(v.travellerStatus, ['active', 'cancelled']);
    assert.equal(v.seats, 1);
    assert.equal(v.money.value, 1_320_000);
    assert.deepEqual(v.refunds.map((r: { status: string; amount: number; kind: string }) => [r.kind, r.status, r.amount]), [['partial_cancellation', 'succeeded', 1_080_000]]);
    assert.equal(v.money.due, 0);
    assert.ok(v.documents.some((d: { kind: string; amount: number }) => d.kind === 'credit_note' && d.amount === 1_080_000), 'credit note for the reduced value');
    assert.equal((await pool.query('SELECT seats_booked FROM departure WHERE id = $1', [dep])).rows[0].seats_booked, before - 1);
  });

  it('a full cancellation asked by the guest is approved within limits; above the Owner threshold only the Owner approves', async () => {
    const b = await book();
    const p = await start(b, 'full');
    await payOnSandbox(p.orderId);
    const est = await b.g.call('POST', `/api/bookings/${b.ref}/cancellation-estimate`, { scope: 'full', token: b.token });
    assert.equal(est.body.refund, 2_160_000);
    const asked = await b.g.call('POST', `/api/bookings/${b.ref}/cancellation-request`, { scope: 'full', reason: 'Plans changed', token: b.token });
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
    assert.equal(asked.body.cancellation.status, 'requested');
    assert.equal((await b.g.call('POST', `/api/bookings/${b.ref}/cancellation-request`, { scope: 'full', reason: 'again', token: b.token })).status, 409);
    const cid = asked.body.cancellation.id;
    await pool.query(`UPDATE access_setting SET value = '1000000' WHERE key = 'owner_approval_above_paise'`);
    const denied = await approver.call('POST', `/api/admin/cancellations/${cid}/decision`, { approve: true, note: 'all ok' });
    assert.equal(denied.status, 403);
    assert.match(denied.body.message, /Owner/);
    const ok = await owner.call('POST', `/api/admin/cancellations/${cid}/decision`, { approve: true, note: 'Owner approves' });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    await pool.query(`UPDATE access_setting SET value = '5000000' WHERE key = 'owner_approval_above_paise'`);
    const v = await view(b);
    assert.equal(v.status, 'cancelled');
    assert.deepEqual([v.money.value, v.money.refunded, v.money.due], [240_000, 2_160_000, 0]);
    assert.equal(v.refunds[0].status, 'succeeded');
    assert.ok((await staffView(b.id)).notices.some((n: { template: string }) => n.template === 'refund_sent'));
  });

  it('a capture that arrives after the booking was cancelled is recorded and refunded, never revives it or oversells', async () => {
    const b = await book();
    const p = await start(b, 'full');
    const held = await sb.simulate(p.orderId, 'success'); // the bank captured, the event is delayed
    assert.ok(held);
    const req = await desk.call('POST', `/api/admin/bookings/${b.id}/cancellations`, { scope: 'full', cause: 'customer', reason: 'Customer called to cancel' });
    assert.equal((await approver.call('POST', `/api/admin/cancellations/${req.body.cancellation.id}/decision`, { approve: true, note: 'nothing paid' })).status, 200);
    const seats = (await pool.query('SELECT seats_booked, rooms_booked FROM departure WHERE id = $1', [dep])).rows[0];
    assert.equal((await deliver(held)).outcome, 'late_capture');
    assert.equal((await deliver(held)).outcome, 'duplicate:late_capture');
    const v = await staffView(b.id);
    assert.equal(v.status, 'cancelled');
    assert.deepEqual((await pool.query('SELECT seats_booked, rooms_booked FROM departure WHERE id = $1', [dep])).rows[0], seats);
    assert.match(v.payments[0].review, /refund requested/);
    const refund = v.refunds.find((r: { kind: string }) => r.kind === 'late_capture');
    assert.equal(refund.status, 'requested');
    const ex = (await finA.call('GET', '/api/admin/payments/exceptions')).body.map((e: { kind: string; reference: string }) => `${e.kind}:${e.reference}`);
    assert.ok(ex.includes(`payment_review:${b.ref}`) && ex.includes(`refund_requested:${b.ref}`));
    assert.equal((await approver.call('POST', `/api/admin/refunds/${refund.id}/decision`, { approve: true, note: 'Return late payment' })).status, 200);
    assert.equal((await staffView(b.id)).refunds.find((r: { id: string }) => r.id === refund.id).status, 'succeeded');
  });

  it('a delayed webhook after the return check, a failed page and a forged event are each handled once', async () => {
    const b = await book();
    const p = await start(b, 'full');
    const held = await sb.simulate(p.orderId, 'success');
    const ret = await b.g.call('POST', `/api/bookings/${b.ref}/payments/${p.paymentId}/verify`, { token: b.token });
    assert.equal(ret.body.status, 'captured', 'the provider is asked; the return address proves nothing');
    assert.equal((await deliver(held!)).outcome, 'already_captured');
    const src = (await pool.query(`SELECT source, outcome FROM payment_event WHERE provider_order_id = $1 ORDER BY id`, [p.orderId])).rows;
    assert.deepEqual(src, [{ source: 'return', outcome: 'captured' }, { source: 'webhook', outcome: 'already_captured' }]);

    const forged = await fetch(`${base}/api/payments/webhook/sandbox`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-c369-signature': 'a'.repeat(64) }, body: held!.raw.replace('"amount":2400000', '"amount":1') });
    assert.equal(((await forged.json()) as { outcome: string }).outcome, 'rejected_signature');
    assert.equal((await pool.query(`SELECT count(*)::int AS n FROM payment_event WHERE signature_ok = false AND event_id IS NULL`)).rows[0].n, 1);

    const b2 = await book();
    const f = await start(b2, 'full');
    await payOnSandbox(f.orderId, 'failure');
    assert.equal((await view(b2)).payments[0].status, 'failed');
    const again = await start(b2, 'full');
    await sb.simulate(again.orderId, 'success'); // event lost entirely
    await pool.query(`UPDATE payment SET expires_at = now() - interval '1 minute' WHERE id = $1`, [again.paymentId]);
    await app.get(PaymentService).sweep();
    assert.equal((await view(b2)).money.due, 0, 'the sweep asked the provider before closing the page');
    await assert.rejects(pool.query(`UPDATE payment_event SET outcome = 'x'`), /append-only|not allowed|forbid/i);
  });

  it('payment waits for confirmation by default; an offline payment counts only after a second person verifies it', async () => {
    const b = await book(dep, false);
    const r = await b.g.call('POST', `/api/bookings/${b.ref}/payments`, { option: 'full', token: b.token });
    assert.equal(r.status, 409);
    assert.match(r.body.message, /once we confirm/);
    await desk.call('POST', `/api/admin/bookings/${b.id}/decision`, { action: 'confirm', reason: 'all ok' });
    assert.equal((await finA.call('POST', `/api/admin/bookings/${b.id}/payments/manual`, { amount: 2_400_000, method: 'bank_transfer', evidenceRef: '1234567890123456' })).status, 400, 'a 16-digit number looks like a card or account');
    const rec = await finA.call('POST', `/api/admin/bookings/${b.id}/payments/manual`, { amount: 2_400_000, method: 'bank_transfer', evidenceRef: 'UTR HDFC0012345', note: 'NEFT' });
    assert.equal(rec.status, 200, JSON.stringify(rec.body));
    assert.equal(rec.body.money.paid, 0, 'unverified money does not count');
    const pid = rec.body.payments[0].id;
    assert.equal((await finA.call('POST', `/api/admin/payments/${pid}/verify`, { approve: true, note: 'seen' })).status, 409);
    assert.equal((await desk.call('POST', `/api/admin/payments/${pid}/verify`, { approve: true, note: 'seen' })).status, 403);
    assert.equal((await finB.call('POST', `/api/admin/payments/${pid}/verify`, { approve: true, note: 'On the statement' })).status, 200);
    const v = await staffView(b.id);
    assert.equal(v.money.paid, 2_400_000);
    assert.ok(v.documents.some((d: { kind: string }) => d.kind === 'receipt'));
    // A goodwill refund from an offline payment: requested by finance, approved by another, paid by bank transfer.
    const rq = await finA.call('POST', `/api/admin/bookings/${b.id}/refunds`, { paymentId: pid, amount: 100_000, kind: 'goodwill', reason: 'Late pickup' });
    assert.equal(rq.status, 200, JSON.stringify(rq.body));
    assert.equal((await approver.call('POST', `/api/admin/refunds/${rq.body.id}/decision`, { approve: true, note: 'fair' })).status, 200);
    assert.equal((await finB.call('POST', `/api/admin/refunds/${rq.body.id}/offline-paid`, { reference: 'NEFT OUT 998877' })).status, 200);
    assert.equal((await staffView(b.id)).refunds[0].status, 'succeeded');
    // Two requests that each fit what is left (₹23,000) but not together: approved at the same moment, only one passes.
    const r1 = await finA.call('POST', `/api/admin/bookings/${b.id}/refunds`, { paymentId: pid, amount: 1_500_000, kind: 'goodwill', reason: 'Hotel downgrade' });
    const r2 = await finB.call('POST', `/api/admin/bookings/${b.id}/refunds`, { paymentId: pid, amount: 1_500_000, kind: 'goodwill', reason: 'Hotel downgrade again' });
    assert.equal(r1.status, 200, JSON.stringify(r1.body));
    assert.equal(r2.status, 200, JSON.stringify(r2.body));
    const both = await Promise.all([
      approver.call('POST', `/api/admin/refunds/${r1.body.id}/decision`, { approve: true, note: 'fair one' }),
      owner.call('POST', `/api/admin/refunds/${r2.body.id}/decision`, { approve: true, note: 'fair two' }),
    ]);
    assert.deepEqual(both.map((x) => x.status).sort(), [200, 409], JSON.stringify(both.map((x) => x.body)));
  });

  it('freed seats are offered to the waitlist in order; a phone booking goes through the same rules', async () => {
    const small = await departure(50, 2, 1);
    const b = await book(small);
    assert.equal((await client(base).call('POST', '/api/waitlist', { departureId: small, seats: 2, contactName: 'Kiran', contactEmail: 'kiran@example.com' })).status, 200);
    const req = await desk.call('POST', `/api/admin/bookings/${b.id}/cancellations`, { scope: 'full', cause: 'customer', reason: 'Called to cancel' });
    await approver.call('POST', `/api/admin/cancellations/${req.body.cancellation.id}/decision`, { approve: true, note: 'all ok' });
    const w = (await pool.query(`SELECT status, offer_expires_at > now() AS live FROM waitlist_entry WHERE departure_id = $1`, [small])).rows[0];
    assert.deepEqual(w, { status: 'offered', live: true });
    assert.equal((await pool.query(`SELECT count(*)::int AS n FROM notification WHERE template = 'waitlist_offer' AND recipient = 'kiran@example.com'`)).rows[0].n, 1);
    assert.equal(await app.get(WaitlistOffers).offer(small), 0, 'not offered twice');

    const phone = await desk.call('POST', '/api/admin/phone-bookings', {
      quote: { departureId: small, adults: 2, rooms: { double: 1 } },
      checkout: { contactName: 'Kiran Shah', contactEmail: 'kiran@example.com', travellers: [{ fullName: 'Kiran Shah', kind: 'adult' }, { fullName: 'Lata Shah', kind: 'adult' }] },
      note: 'Called from the waitlist offer',
    });
    assert.equal(phone.status, 200, JSON.stringify(phone.body));
    assert.deepEqual([phone.body.channel, phone.body.status], ['phone', 'pending_confirmation']);
    assert.ok(phone.body.notices.some((n: { template: string }) => n.template === 'phone_booking'));
    assert.equal((await approver.call('POST', '/api/admin/phone-bookings', {})).status, 403, 'needs bookings.create');
  });

  it('suppliers, confirmations, the manifest, substitutions and add-on changes', async () => {
    const s = await supplierOp.call('POST', '/api/admin/suppliers', { name: 'River Stays Hampi', kind: 'hotel', phone: '+91 80000 00000' });
    assert.equal(s.status, 200, JSON.stringify(s.body));
    assert.equal((await desk.call('POST', '/api/admin/suppliers', { name: 'X Desk', kind: 'hotel' })).status, 403);
    const b = await book();
    assert.equal((await desk.call('POST', `/api/admin/bookings/${b.id}/suppliers`, { supplierId: s.body.id, service: '1 double room, 3 nights', status: 'confirmed' })).status, 400, 'needs the confirmation number');
    const link = await desk.call('POST', `/api/admin/bookings/${b.id}/suppliers`, { supplierId: s.body.id, service: '1 double room, 3 nights', status: 'confirmed', confirmationRef: 'RS-4411' });
    assert.equal(link.status, 200, JSON.stringify(link.body));
    assert.equal(link.body.suppliers[0].confirmationRef, 'RS-4411');
    assert.deepEqual((await view(b)).suppliers, [], 'customers never see supplier records');
    const m = await supplierOp.call('GET', `/api/admin/manifests/${dep}`);
    assert.equal(m.status, 200);
    assert.ok(m.body.bookings.some((x: { reference: string; services: { ref: string }[] }) => x.reference === b.ref && x.services[0].ref === 'RS-4411'));

    const add = await desk.call('POST', `/api/admin/bookings/${b.id}/addons`, { code: 'jeep', action: 'add', reason: 'Asked on the phone' });
    assert.equal(add.status, 200, JSON.stringify(add.body));
    assert.equal(add.body.money.value, 2_700_000);
    assert.equal((await desk.call('POST', `/api/admin/bookings/${b.id}/addons`, { code: 'jeep', action: 'add', reason: 'again' })).status, 409);
    const sub = await desk.call('POST', `/api/admin/bookings/${b.id}/substitution`, { position: 2, traveller: { fullName: 'Divya Rao', kind: 'adult' }, reason: 'Name change' });
    assert.equal(sub.status, 200, JSON.stringify(sub.body));
    assert.deepEqual(sub.body.travellerStatus, ['active', 'substituted', 'active']);
    assert.equal((await desk.call('POST', `/api/admin/bookings/${b.id}/substitution`, { position: 1, traveller: { fullName: 'Baby', kind: 'infant', age: 1 }, reason: 'wrong kind' })).status, 400);
    const p = await start(b, 'full');
    assert.equal(p.amount, 2_700_000);
    await payOnSandbox(p.orderId);
    const v = await staffView(b.id);
    const voucher = v.documents.find((d: { kind: string; status: string }) => d.kind === 'voucher' && d.status === 'issued');
    const doc = await desk.call('POST', `/api/admin/bookings/${b.id}/documents/${encodeURIComponent(voucher.number)}`, {});
    assert.deepEqual(doc.body.content.travellers.map((t: { name: string }) => t.name), ['Meera Rao', 'Divya Rao']);
    assert.equal(doc.body.content.services[0].confirmation, 'RS-4411');
    const itin = await desk.call('POST', `/api/admin/bookings/${b.id}/itinerary`, { change: 'Day 2 river crossing moved to day 3 (water level)', reason: 'Supplier notice' });
    assert.equal(itin.status, 200);
    assert.equal(itin.body.documents.filter((d: { kind: string; status: string }) => d.kind === 'voucher' && d.status === 'issued').length, 1, 'one live voucher; the old one superseded');
  });

  it('a booking not confirmed after payment is refunded in full after approval; a paid guest cannot cancel directly', async () => {
    await pool.query(`UPDATE booking_setting SET value = 'true' WHERE key = 'pay_before_confirmation'`);
    try {
      const b = await book(dep, false);
      const p = await start(b, 'deposit');
      await payOnSandbox(p.orderId);
      assert.equal((await b.g.call('POST', `/api/bookings/${b.ref}/cancel`, { token: b.token })).status, 409);
      assert.equal((await desk.call('POST', `/api/admin/bookings/${b.id}/decision`, { action: 'reject', reason: 'Hotel full' })).status, 200);
      const v = await staffView(b.id);
      const r = v.refunds[0];
      assert.deepEqual([r.kind, r.status, r.amount], ['not_available', 'requested', 600_000]);
      assert.equal((await desk.call('POST', `/api/admin/refunds/${r.id}/decision`, { approve: true, note: 'not allowed' })).status, 403);
      assert.equal((await approver.call('POST', `/api/admin/refunds/${r.id}/decision`, { approve: true, note: 'Full refund' })).status, 200);
      assert.equal((await staffView(b.id)).refunds[0].status, 'succeeded');
    } finally {
      await pool.query(`UPDATE booking_setting SET value = 'false' WHERE key = 'pay_before_confirmation'`);
    }
  });

  it('a refund whose answer is lost is asked about before it is sent again, and never paid twice', async () => {
    const b = await book();
    const p = await start(b, 'full');
    await payOnSandbox(p.orderId);
    sb.refundMode = 'unknown';
    const req = await desk.call('POST', `/api/admin/bookings/${b.id}/cancellations`, { scope: 'full', cause: 'operator', reason: 'We cancelled the departure' });
    await approver.call('POST', `/api/admin/cancellations/${req.body.cancellation.id}/decision`, { approve: true, note: 'full refund' });
    let r = (await staffView(b.id)).refunds[0];
    assert.deepEqual([r.status, r.amount], ['processing', 2_400_000]);
    sb.refundMode = 'pending';
    await pool.query(`UPDATE refund SET next_attempt_at = now() WHERE id = $1`, [r.id]);
    await app.get(PaymentService).sweep();
    sb.refundMode = 'processed';
    await sb.settlePendingRefunds();
    await pool.query(`UPDATE refund SET next_attempt_at = now() WHERE id = $1`, [r.id]);
    await app.get(PaymentService).sweep();
    r = (await staffView(b.id)).refunds[0];
    assert.equal(r.status, 'succeeded');
    assert.equal((await pool.query(`SELECT count(*)::int AS n FROM sandbox_txn WHERE kind = 'refund' AND receipt = $1`, [r.id])).rows[0].n, 1, 'one refund at the provider');
  });
});
