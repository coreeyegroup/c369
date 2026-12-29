// Run by `npm test` (node --test). Imports the TypeScript source through Node's type stripping.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookable, isFiltered, matches, readFilter } from './tour-filter.ts';

const dep = (startDate, seatsLeft, availability = 'available') => ({ startDate, seatsLeft, availability });
const tour = (over = {}) => ({
  code: 'kerala-backwaters',
  version: { title: 'Kerala backwaters houseboat', destination: 'Alleppey, Kerala', summary: 'Houseboat nights', styles: ['Family holidays'] },
  departures: [dep('2027-01-03', 6), dep('2027-02-07', 0, 'sold_out')],
  ...over,
});

test('readFilter bounds and checks every value from the address', () => {
  assert.deepEqual(readFilter({}), { q: '', month: '', travellers: 0, style: '', budget: 0, length: '', sort: '', region: '' });
  assert.deepEqual(readFilter({ q: ['  kerala  ', 'x'], month: '2027-13', travellers: '500', style: 'Honeymoon' }), { q: 'kerala', month: '', travellers: 100, style: 'Honeymoon', budget: 0, length: '', sort: '', region: '' });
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

test('budget (rupees in the address, paise inside), length and order', async () => {
  const { sortTours, monthsOnSale } = await import('./tour-filter.ts');
  const f = readFilter({ budget: '₹25,000', length: 'week', sort: 'price_low' });
  assert.equal(f.budget, 2500000);
  assert.equal(f.length, 'week');
  assert.equal(f.sort, 'price_low');
  assert.deepEqual([readFilter({ length: 'x' }).length, readFilter({ sort: 'toString' }).sort, readFilter({ budget: '-5' }).budget], ['', '', 500], 'unknown values are dropped; digits only');
  assert.equal(isFiltered(readFilter({ sort: 'price_high' })), false, 'an order alone is not a filter');
  const t = (code, fromPrice, nights, start) => tour({ code, fromPrice, version: { ...tour().version, nights }, departures: [dep(start, 4)] });
  const a = t('a', 3000000, 5, '2027-03-01'), b = t('b', 1200000, 2, '2027-01-10'), c = t('c', 2500000, 9, '2027-02-01');
  assert.ok(matches(b, readFilter({ budget: '25000' })) && matches(c, readFilter({ budget: '25000' })) && !matches(a, readFilter({ budget: '25000' })));
  assert.ok(matches(a, readFilter({ length: 'week' })) && !matches(b, readFilter({ length: 'week' })) && matches(c, readFilter({ length: 'long' })));
  const codes = (s, feat) => sortTours([a, b, c], s, feat).map((x) => x.code).join('');
  assert.equal(codes('price_low'), 'bca');
  assert.equal(codes('price_high'), 'acb');
  assert.equal(codes('soonest'), 'bca');
  assert.equal(codes('shortest'), 'bac');
  assert.equal(codes('longest'), 'cab');
  assert.equal(codes('recommended', ['c']), 'cba', 'featured first, then soonest');
  assert.deepEqual(monthsOnSale([a, b, tour({ departures: [dep('2027-04-01', 0, 'sold_out')] })]), ['2027-01', '2027-03']);
});

test('0.16.0 region: read from the address, matched from the destination country', () => {
  assert.equal(readFilter({ region: 'Asia' }).region, 'Asia');
  assert.equal(readFilter({ region: 'Atlantis' }).region, '');
  const bali = tour({ version: { ...tour().version, destination: 'Bali, Indonesia', category: 'international' } });
  const kerala = tour({ version: { ...tour().version, category: 'domestic' } });
  assert.equal(matches(bali, readFilter({ region: 'Asia' })), true);
  assert.equal(matches(bali, readFilter({ region: 'Europe' })), false);
  assert.equal(matches(kerala, readFilter({ region: 'India' })), true);
  assert.equal(isFiltered(readFilter({ region: 'India' })), true);
});

test('a tour with no open departure for two is not offered by "See trips"', () => {
  const full = tour({ code: 'full', departures: [dep('2027-01-03', 0, 'sold_out'), dep('2027-02-03', 1), dep('2027-03-03', 9, 'closed')] });
  assert.deepEqual(bookable([full, tour()]).map((t) => t.code), ['kerala-backwaters']);
});
