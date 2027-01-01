/** Tests of the plan editor's conversions (0.28.0, DEC-39). Must never: rely on a browser or a database. Run by npm run test:web. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLAN_TEMPLATES } from '@c369/contracts';
import { coverage, hundredths, plain, planChanges, planFacts, toConfig, toDraft } from './plan-draft.ts';

test('typed amounts become exact paise and basis points, or are refused', () => {
  assert.deepEqual(['1,250.50', '₹5,000', '12.5%', '0.07', '1.1', ' 20 '].map((x) => hundredths(x)), [125050, 500000, 1250, 7, 110, 2000]);
  assert.deepEqual(['', 'abc', '1.234', '-5', '1e3', '.5'].map((x) => hundredths(x)), [null, null, null, null, null, null]);
  assert.equal(hundredths('-250.05', true), -25005);
  assert.deepEqual([125050, 2000, 7, -25005, 0].map(plain), ['1250.50', '20', '0.07', '-250.05', '0']);
});

test('a plan survives the editor unchanged, with every option used', () => {
  const full = {
    ...PLAN_TEMPLATES.sunflower, payoutMode: 'compressed', memberMonthCap: 5_000_000, planMonthCap: 90_000_050, companyFloor: 100_001, allocation: 'proportional', snapshot: 'eligibility',
    depths: PLAN_TEMPLATES.sunflower.depths.map((d) => (d.depth === 0 ? { ...d, method: 'tier', rateBps: 0 } : d.depth === 1 ? { ...d, limit: 25_050, minOwnSales: 2 } : d.depth === 2 ? { ...d, enabled: false } : { ...d, method: 'per_traveller' })),
    tier: { mode: 'whole', bands: [{ from: 0, rateBps: 1000 }, { from: 10_000_000, rateBps: 1250 }] },
    repeat: { method: 'fixed', rateBps: 0, amount: 20_000, base: 'contribution', limit: null, priority: 9, withinDays: 400 },
  };
  for (const c of [PLAN_TEMPLATES.direct, PLAN_TEMPLATES.sunflower, full]) assert.deepEqual(toConfig(toDraft(c)), { config: c, errors: [] });
});

test('an unclear field is named, never read as zero', () => {
  const d = toDraft(PLAN_TEMPLATES.sunflower);
  d.rows[1].value = 'five';
  d.cap = '';
  const r = toConfig(d);
  assert.equal(r.config, null);
  assert.deepEqual(r.errors, ['Depth 1: enter a number with at most two decimals.', 'Most paid per booking: enter a number with at most two decimals.']);
  const over = toDraft(PLAN_TEMPLATES.direct);
  over.maxPaidDepth = '3';
  over.traversalLimit = '3';
  assert.match(toConfig(over).errors[0], /pays depth 0 only/);
});

test('every setting is listed, and two versions are compared setting by setting', () => {
  const b = { ...PLAN_TEMPLATES.sunflower, snapshot: 'eligibility', depths: PLAN_TEMPLATES.sunflower.depths.map((d) => (d.depth === 2 ? { ...d, enabled: false } : d)) };
  assert.deepEqual(planChanges(PLAN_TEMPLATES.sunflower, PLAN_TEMPLATES.sunflower), []);
  assert.deepEqual(planChanges(PLAN_TEMPLATES.sunflower, b).map((x) => [x.label, x.to]), [['Depth 2', 'Off'], ['Sponsor line used', 'As it is when the sale becomes eligible']]);
  assert.ok(planFacts(b).some(([k, v]) => k === 'Depth 3' && v === '₹50 per booking, order 4'), JSON.stringify(planFacts(b)));
});

test('coverage shows the most specific live plan per tour, and tours nothing covers', () => {
  const a = (scope, target, planLabel, phase = 'live') => ({ scope, target, planLabel, phase });
  const offers = { tours: [{ id: 't1', title: 'A', category: 'domestic' }, { id: 't2', title: 'B', category: 'international' }], departures: [{ id: 'd1', tourId: 't1' }, { id: 'd2', tourId: 't2' }] };
  const out = coverage(offers, [a('company', '', 'Base'), a('offer', 't1', 'Old', 'ended'), a('category', 'domestic', 'No commission'), a('departure', 'd1', 'Special')]);
  assert.deepEqual(out.map((x) => [x.plan, x.departures]), [['No commission', 1], ['Base', 0]]);
  assert.equal(coverage(offers, [])[0].plan, null);
});
