// Run by `npm test` (node --test). Imports the TypeScript source through Node's type stripping.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isFiltered, matches, readFilter } from './tour-filter.ts';

const dep = (startDate, seatsLeft, availability = 'available') => ({ startDate, seatsLeft, availability });
const tour = (over = {}) => ({
  code: 'kerala-backwaters',
  version: { title: 'Kerala backwaters houseboat', destination: 'Alleppey, Kerala', summary: 'Houseboat nights', styles: ['Family holidays'] },
  departures: [dep('2027-01-03', 6), dep('2027-02-07', 0, 'sold_out')],
  ...over,
});

test('readFilter bounds and checks every value from the address', () => {
  assert.deepEqual(readFilter({}), { q: '', month: '', travellers: 0, style: '' });
  assert.deepEqual(readFilter({ q: ['  kerala  ', 'x'], month: '2027-13', travellers: '500', style: 'Honeymoon' }), { q: 'kerala', month: '', travellers: 100, style: 'Honeymoon' });
  assert.equal(readFilter({ travellers: 'abc' }).travellers, 1);
  assert.equal(isFiltered(readFilter({ travellers: '1' })), true, 'one traveller asked is a filter');
  assert.equal(readFilter({ month: '2027-01' }).month, '2027-01');
  assert.equal(readFilter({ q: 'x'.repeat(200) }).q.length, 80);
  assert.equal(isFiltered(readFilter({})), false);
  assert.equal(isFiltered(readFilter({ travellers: '2' })), true);
});

test('matches: words, style, month and seats; sold-out dates never match', () => {
  const t = tour();
  assert.ok(matches(t, readFilter({ q: 'KERALA house' })));
  assert.ok(!matches(t, readFilter({ q: 'kerala bali' })), 'every word must match');
  assert.ok(matches(t, readFilter({ style: 'Family holidays' })));
  assert.ok(!matches(t, readFilter({ style: 'Honeymoon' })));
  assert.ok(matches(t, readFilter({ month: '2027-01', travellers: '6' })));
  assert.ok(!matches(t, readFilter({ month: '2027-01', travellers: '7' })), 'not enough seats');
  assert.ok(!matches(t, readFilter({ month: '2027-02' })), 'the February date is sold out');
  assert.ok(!matches(tour({ departures: [dep('2027-01-03', 9, 'closed')] }), readFilter({ month: '2027-01' })));
  assert.ok(!matches(tour({ departures: [dep('2027-01-03', 0, 'sold_out')] }), readFilter({ travellers: '1' })), 'one seat asked: sold out does not match');
  assert.ok(matches(tour({ departures: [] }), readFilter({})), 'no filter: every tour on sale shows');
});
