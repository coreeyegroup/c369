// Run by `npm test` (node --test). The signed-in area's rules (DEC-38): trips, attention list, months.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attention, countdown, earningsCsv, groupTerms, groupTrips, nextTrip, readableReason, saleMonth, statementCsv, tripStatus } from './my-space.ts';

const now = new Date('2027-01-10T06:00:00Z');
const money = (o = {}) => ({ value: 100000, paid: 0, refunded: 0, disputed: 0, due: 100000, credit: 0, depositAmount: 0, balanceDueDate: null, options: [], closedReason: null, sandbox: true, ...o });
const trip = (o = {}) => ({ status: 'confirmed', startDate: '2027-02-01', endDate: '2027-02-05', holdExpiresAt: null, fulfillment: 'not_started', reference: 'C369-1', tourTitle: 'Coorg', money: null, cancellation: null, ...o });
const list = (bookings, extra = {}) => attention({ bookings, me: null, isMember: false, disputes: [], ...extra }, now);
const member = (o = {}) => ({ settings: { kycCollection: false }, kyc: null, member: { enrolment: { status: 'active' }, agreement: { current: true, acceptedVersionNo: 1 }, sponsor: null, inviteCode: null, ...o } });

test('trips: coming, travelled and ended; a hold that ran out is not a coming trip', () => {
  const g = groupTrips([
    trip({ reference: 'late', startDate: '2027-03-01', endDate: '2027-03-02' }),
    trip({ reference: 'soon', status: 'pending_confirmation', startDate: '2027-01-20', endDate: '2027-01-22' }),
    trip({ reference: 'now', startDate: '2027-01-08', endDate: '2027-01-10' }),
    trip({ reference: 'past', startDate: '2026-12-01', endDate: '2026-12-04' }),
    trip({ reference: 'cancelled', status: 'cancelled' }),
    trip({ reference: 'stale', status: 'held', holdExpiresAt: '2027-01-10T05:59:00Z' }),
    trip({ reference: 'never', status: 'pending_confirmation', startDate: '2026-12-01', endDate: '2026-12-04' }),
  ], now);
  assert.deepEqual(g.coming.map((b) => b.reference), ['now', 'soon', 'late']);
  assert.deepEqual(g.past.map((b) => b.reference), ['past']);
  assert.deepEqual(g.ended.map((b) => b.reference).sort(), ['cancelled', 'never', 'stale']);
  assert.equal(nextTrip([trip({ status: 'pending_confirmation', reference: 'a' }), trip({ reference: 'b' })]).reference, 'b', 'a confirmed trip leads');
  assert.equal(nextTrip([]), null);
});

test('status words and countdown use the date in India', () => {
  assert.equal(tripStatus(trip(), now).word, 'Confirmed');
  assert.equal(tripStatus(trip({ endDate: '2027-01-09' }), now).word, 'Travelled');
  assert.equal(tripStatus(trip({ cancellation: { status: 'requested' } }), now).word, 'Cancellation requested');
  assert.equal(tripStatus(trip({ endDate: '2027-01-09', fulfillment: 'no_show' }), now).word, 'Did not travel');
  assert.equal(countdown({ startDate: '2027-01-12', endDate: '2027-01-14' }, now), 'In 2 days');
  assert.equal(countdown({ startDate: '2027-01-12', endDate: '2027-01-14' }, new Date('2027-01-10T19:00:00Z')), 'Tomorrow', 'already 11 January in India');
  assert.equal(countdown({ startDate: '2027-01-09', endDate: '2027-01-14' }, now), 'On this trip now');
});

test('attention: holds first, then money that can be paid, with the API amounts', () => {
  const r = list([
    trip({ reference: 'bal', money: money({ paid: 25000, due: 75000, balanceDueDate: '2027-03-01', options: [{ option: 'balance', amount: 75000, label: '' }] }) }),
    trip({ reference: 'hold', status: 'held', holdExpiresAt: '2027-01-10T06:20:00Z' }),
  ]);
  assert.deepEqual(r.map((t) => t.id), ['hold-hold', 'pay-bal']);
  assert.match(r[1].detail, /₹750 left to pay\. Due by 1 Mar 2027/);
  assert.equal(r[1].urgent, false, 'seven weeks away');
  const late = list([trip({ money: money({ paid: 1, due: 5, balanceDueDate: '2027-01-08', options: [{ option: 'balance', amount: 5, label: '' }] }) })])[0];
  assert.equal(late.urgent, true);
  assert.match(late.detail, /was due on 8 Jan 2027/);
});

test('attention: nothing for paid, cancelled, unconfirmed-and-closed bookings; the reason when paying online is closed', () => {
  assert.deepEqual(list([trip({ money: money({ due: 0, paid: 100000 }) }), trip({ status: 'cancelled', money: money() })]), []);
  assert.deepEqual(list([trip({ status: 'pending_confirmation', money: money({ closedReason: 'You can pay once we confirm your booking.' }) })]), []);
  assert.deepEqual(list([trip({ cancellation: { status: 'requested' }, money: money({ options: [{ option: 'full', amount: 1, label: '' }] }) })]), []);
  assert.equal(list([trip({ money: money({ closedReason: 'Our team will send you bank transfer details.' }) })])[0].detail, 'Our team will send you bank transfer details.');
});

test('attention: Member items only for Members, and never money', () => {
  const me = member({ agreement: { current: false, acceptedVersionNo: null } });
  assert.deepEqual(list([], { me }), []);
  assert.deepEqual(list([], { me, isMember: true }).map((t) => t.id), ['agreement']);
  assert.deepEqual(list([], { me: member({ enrolment: { status: 'suspended' } }), isMember: true }).map((t) => t.id), ['suspended']);
  assert.deepEqual(list([], { me: { ...member(), settings: { kycCollection: true } }, isMember: true }).map((t) => t.id), ['kyc']);
  const d = { id: '1', programme: 'member', number: 'Q-1', status: 'answered', answeredAt: '2027-01-05T00:00:00Z' };
  assert.equal(list([], { me: member(), isMember: true, disputes: [d, { ...d, id: '3', programme: 'freelancer' }, { ...d, id: '2', answeredAt: '2026-12-01T00:00:00Z' }] }).length, 1, 'older answers and Freelancer ones stay out');
  assert.ok(!/earn|payable/i.test(JSON.stringify(list([], { me, isMember: true }))));
});

test('months follow India, reasons show readable dates', () => {
  assert.equal(saleMonth('2027-01-31T20:00:00.000Z'), '2027-02');
  assert.equal(readableReason('In the hold period until 2027-01-07'), 'In the waiting period until 7 Jan 2027');
});

test('a month downloads as CSV: only that month, exact rupees, no formulas', () => {
  const sale = (o = {}) => ({ tourTitle: 'Coorg "Mist"', startDate: '2027-02-01', endDate: '2027-02-05', travellers: 2, customer: 'A. R.', creditedAt: '2026-12-31T19:00:00Z', selfPurchase: false, state: 'held', reason: 'In the hold period until 2027-02-19', basis: 1234505, ...o });
  const csv = statementCsv([sale(), sale({ tourTitle: '=HYPERLINK("x")', basis: 7 }), sale({ creditedAt: '2026-12-31T18:00:00Z', tourTitle: 'December' })], '2027-01');
  const lines = csv.slice(1).trimEnd().split('\r\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[1], '"2027-01-01","Coorg ""Mist""","2027-02-01","2027-02-05","A. R.",2,"No","On hold","In the waiting period until 19 Feb 2027",12345.05');
  assert.match(lines[2], /^"2027-01-01","'=HYPERLINK\(""x""\)".*,0\.07$/);
  assert.equal(statementCsv([sale()], '2026-11'), null);
});

test('0.28.0: a month of earnings as a file: signed amounts, test payments marked, no formula runs', () => {
  const e = (o = {}) => ({ id: '1', date: '2027-01-10', tourTitle: 'Hampi Stones', what: 'Your own sale', reason: '20% of ₹5,000', amount: 100000, test: false, ...o });
  const m = { month: '2027-01', closed: false, awards: 100000, adjustments: -19605, total: 80395, entries: [e(), e({ amount: -19605, what: 'Sale by a Member you introduced', tourTitle: '=1+1', test: true })] };
  const csv = earningsCsv([m], '2027-01');
  const lines = csv.replace('\uFEFF', '').trim().split('\r\n');
  assert.equal(lines.length, 4);
  assert.match(lines[0], /"Amount in INR"/);
  assert.match(lines[1], /,"No",1000\.00$/);
  assert.match(lines[2], /"'=1\+1".*,"Yes",-196\.05$/);
  assert.match(lines[3], /^"Total".*,803\.95$/);
  assert.equal(earningsCsv([m], '2026-12'), null);
});

test('0.28.0: tours with the same commission terms are shown once', () => {
  const t = (tourTitle, plan, rules = plan ? [`rule of ${plan}`] : []) => ({ tourTitle, code: tourTitle, plan, rules });
  assert.deepEqual(groupTerms([t('A', 'Base'), t('B', null), t('C', 'Base'), t('D', 'Peak')]), { terms: [{ tours: ['A', 'C'], rules: ['rule of Base'] }, { tours: ['D'], rules: ['rule of Peak'] }], none: ['B'] });
});
