/**
 * The commission calculation as a pure function (DEC-39): the build plan's Phase 5 exit figures, strict and compressed
 * payout, caps, tiers, rounding and refunds. Figures come from the blueprint §4.2 to §4.5.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PLAN_TEMPLATES, PlanConfigSchema, describePlan, needsCounsel, planWarnings, type PlanConfig } from '@c369/contracts';
import { calculatePlan, contributionOf, type CalcInput } from '../src/commission/engine';

const R = 100; // paise in a rupee
const sunflower = (o: Partial<PlanConfig> = {}): PlanConfig => ({ ...structuredClone(PLAN_TEMPLATES.sunflower), ...o });
const direct = (o: Partial<PlanConfig> = {}): PlanConfig => ({ ...structuredClone(PLAN_TEMPLATES.direct), ...o });
const line = (n: number, off: number[] = []) => Array.from({ length: n }, (_, i) => ({ id: `m${i}`, eligible: !off.includes(i), why: 'is not active', ownSales: 0 }));
const input = (o: Partial<CalcInput> = {}): CalcInput => ({ saleValue: 30_000 * R, contribution: 5_000 * R, travellers: 2, members: line(6), repeat: false, volumeBefore: 0, memberUsed: {}, planUsed: 0, ...o });
const paid = (c: PlanConfig, i: CalcInput) => calculatePlan(c, i).lines.filter((l) => l.paid).map((l) => [l.component, l.slot, l.memberId, l.paid / R]);
const without = (depth: number, c = sunflower()) => ({ ...c, depths: c.depths.map((d) => (d.depth === depth ? { ...d, enabled: false } : d)) });

describe('depth awards (build plan Phase 5 exit evidence)', () => {
  it('pays ₹1,000, ₹250, ₹100 and ₹50 at depths 0 to 3, ₹1,400 in all', () => {
    const r = calculatePlan(sunflower(), input());
    assert.deepEqual(paid(sunflower(), input()), [['depth', 0, 'm0', 1000], ['depth', 1, 'm1', 250], ['depth', 2, 'm2', 100], ['depth', 3, 'm3', 50]]);
    assert.deepEqual([r.total / R, r.companyKeeps / R, r.budget / R], [1400, 3600, 1500]);
  });
  it('pays ₹1,300 with only depth 2 off, ₹1,250 at maximum depth 1, ₹1,000 at 0', () => {
    assert.equal(calculatePlan(without(2), input()).total / R, 1300);
    assert.equal(calculatePlan(sunflower({ maxPaidDepth: 1 }), input()).total / R, 1250);
    assert.equal(calculatePlan(sunflower({ maxPaidDepth: 0 }), input()).total / R, 1000);
  });
  it('strict skips an ineligible person; compressed gives their step to the next Member who qualifies', () => {
    const i = input({ members: line(6, [1]) });
    assert.deepEqual(paid(sunflower(), i), [['depth', 0, 'm0', 1000], ['depth', 2, 'm2', 100], ['depth', 3, 'm3', 50]]);
    const c = calculatePlan(sunflower({ payoutMode: 'compressed' }), i);
    assert.deepEqual(c.lines.filter((l) => l.paid).map((l) => [l.slot, l.physicalDepth, l.memberId, l.paid / R]), [[0, 0, 'm0', 1000], [1, 2, 'm2', 250], [2, 3, 'm3', 100], [3, 4, 'm4', 50]]);
    assert.match(calculatePlan(sunflower(), i).lines.find((l) => l.slot === 1)!.reason, /not active/);
  });
  it('compressed: a switched-off depth uses up nobody, and the search stops at its limit', () => {
    const c = { ...without(1), payoutMode: 'compressed' as const };
    assert.deepEqual(paid(c, input()).slice(1), [['depth', 2, 'm1', 100], ['depth', 3, 'm2', 50]]);
    const short = sunflower({ payoutMode: 'compressed', traversalLimit: 3 });
    assert.deepEqual(paid(short, input({ members: line(6, [1]) })).map((x) => x[1]), [0, 1, 2], 'm4 is beyond the limit');
  });
  it('the own-sale award never moves to somebody else', () => {
    assert.deepEqual(paid(sunflower({ payoutMode: 'compressed' }), input({ members: line(4, [0]) })).map((x) => [x[1], x[2]]), [[1, 'm1'], [2, 'm2'], [3, 'm3']]);
  });
  it('a depth can ask for the recipient’s own verified sales', () => {
    const c = sunflower();
    c.depths[1]!.minOwnSales = 2;
    const m = line(4);
    assert.match(calculatePlan(c, input({ members: m })).lines[1]!.reason, /2 verified sales/);
    m[1]!.ownSales = 2;
    assert.equal(calculatePlan(c, input({ members: m })).lines[1]!.paid, 250 * R);
  });
  it('pays nobody twice and explains an empty line', () => {
    const r = calculatePlan(sunflower(), input({ members: line(2) }));
    assert.equal(r.total / R, 1250);
    assert.match(r.lines[2]!.reason, /Nobody/);
  });
});

describe('budget, caps and sharing', () => {
  it('the company minimum and the cap limit the booking budget (₹3,800 floor leaves ₹1,200)', () => {
    const r = calculatePlan(sunflower({ companyFloor: 3_800 * R }), input());
    assert.equal(r.budget / R, 1200);
    assert.deepEqual(r.lines.map((l) => l.paid / R), [1000, 200, 0, 0]);
    assert.equal(r.companyKeeps / R, 3800);
  });
  it('proportional sharing: ₹1,000, ₹250 and ₹250 against ₹1,200 become ₹800, ₹200 and ₹200', () => {
    const c = sunflower({ maxPaidDepth: 2, allocation: 'proportional', capBps: 2400 });
    c.depths[2]!.rateBps = 500;
    assert.deepEqual(calculatePlan(c, input()).lines.map((l) => l.paid / R), [800, 200, 200]);
  });
  it('proportional sharing hands out every paisa the same way each time', () => {
    const c = sunflower({ maxPaidDepth: 2, allocation: 'proportional', capBps: 1000 });
    for (const d of c.depths) Object.assign(d, { method: 'percent', rateBps: 700 });
    const r = calculatePlan(c, input({ contribution: 1000 }));
    assert.deepEqual(r.lines.map((l) => l.paid), [34, 33, 33]);
    assert.equal(r.total, r.budget);
  });
  it('a loss or a zero contribution pays nothing, fixed amounts included', () => {
    for (const contribution of [0, -500 * R]) assert.equal(calculatePlan(sunflower(), input({ contribution })).total, 0);
  });
  it('per-depth, per-Member and plan limits', () => {
    const c = sunflower({ memberMonthCap: 1_100 * R, planMonthCap: 10_000 * R });
    c.depths[1]!.limit = 200 * R;
    assert.deepEqual(calculatePlan(c, input({ memberUsed: { m0: 400 * R } })).lines.map((l) => l.paid / R), [700, 200, 100, 50]);
    assert.equal(calculatePlan(c, input({ planUsed: 9_900 * R })).total / R, 100);
    assert.equal(calculatePlan(c, input({ planUsed: 12_000 * R })).total, 0);
  });
  it('one Member’s monthly limit covers their depth and repeat awards together', () => {
    const c = direct({ memberMonthCap: 1_100 * R, repeat: { method: 'percent', rateBps: 500, amount: 0, base: 'contribution', limit: null, priority: 5, withinDays: 365 } });
    assert.deepEqual(calculatePlan(c, input({ repeat: true })).lines.map((l) => l.paid / R), [1000, 100]);
    assert.deepEqual(calculatePlan(c, input()).lines.map((l) => l.paid / R), [1000, 0], 'not a repeat booking');
  });
  it('rounds down to the paisa and stays exact on large sums', () => {
    assert.equal(calculatePlan(direct(), input({ contribution: 333 })).total, 66);
    assert.equal(calculatePlan(direct(), input({ contribution: 99_999_999_999 })).total, 19_999_999_999);
  });
});

describe('other award methods', () => {
  const tier = (mode: 'marginal' | 'whole') => direct({ tier: { mode, bands: [{ from: 0, rateBps: 1500 }, { from: 20_000 * R, rateBps: 1800 }] }, depths: [{ ...PLAN_TEMPLATES.direct.depths[0]!, method: 'tier' }] });
  it('tiers: ₹25,000 gives ₹3,900 by parts and ₹4,500 on the whole', () => {
    assert.equal(calculatePlan(tier('marginal'), input({ contribution: 25_000 * R })).total / R, 3900);
    assert.equal(calculatePlan(tier('whole'), input({ contribution: 25_000 * R })).total / R, 4500);
  });
  it('tiers count what the Member already sold this month', () => {
    assert.equal(calculatePlan(tier('marginal'), input({ contribution: 5_000 * R, volumeBefore: 18_000 * R })).total / R, 300 + 540);
    assert.equal(calculatePlan(tier('marginal'), input({ contribution: 5_000 * R, volumeBefore: 40_000 * R })).total / R, 900);
  });
  it('a fixed amount per traveller follows the travellers', () => {
    const c = direct({ depths: [{ ...PLAN_TEMPLATES.direct.depths[0]!, method: 'per_traveller', amount: 150 * R }] });
    assert.equal(calculatePlan(c, input({ travellers: 8 })).total / R, 1200);
    assert.equal(calculatePlan(c, input({ travellers: 6 })).total / R, 900);
  });
  it('a partial refund from ₹5,000 to ₹4,000 takes ₹400 and ₹150 to ₹320 and ₹120', () => {
    const c = sunflower({ maxPaidDepth: 1 });
    c.depths[0]!.rateBps = 800;
    c.depths[1]!.rateBps = 300;
    assert.deepEqual(calculatePlan(c, input()).lines.map((l) => l.paid / R), [400, 150]);
    assert.deepEqual(calculatePlan(c, input({ contribution: 4_000 * R })).lines.map((l) => l.paid / R), [320, 120]);
  });
});

describe('contribution and plan checks', () => {
  it('contribution is the sale less traveller, booking and percentage costs, and can be negative', () => {
    const s = { costPerTraveller: 12_000 * R, costPerBooking: 400 * R, percentBps: 200 };
    assert.equal(contributionOf(s, 30_000 * R, 2) / R, 5000);
    assert.equal(contributionOf(s, 20_000 * R, 2) / R, -4800);
    assert.equal(contributionOf({ ...s, costPerTraveller: 0, costPerBooking: 0 }, 101, 1), 98, 'costs round up');
  });
  it('refuses settings that cannot work', () => {
    const bad = (c: PlanConfig, m: RegExp) => {
      const r = PlanConfigSchema.safeParse(c);
      assert.equal(r.success, false);
      assert.match(JSON.stringify(r.error!.issues), m);
    };
    bad(direct({ maxPaidDepth: 2, traversalLimit: 5 }), /Direct plan/);
    bad(sunflower({ traversalLimit: 1 }), /search limit/);
    bad(direct({ depths: [{ ...PLAN_TEMPLATES.direct.depths[0]!, rateBps: 0 }] }), /above 0%/);
    bad(direct({ depths: [{ ...PLAN_TEMPLATES.direct.depths[0]!, enabled: false }] }), /Nothing in this plan/);
    bad(direct({ depths: [{ ...PLAN_TEMPLATES.direct.depths[0]!, method: 'tier' }] }), /tier bands/);
    bad(direct({ tier: { mode: 'whole', bands: [{ from: 100, rateBps: 1 }] } }), /starts at ₹0/);
    bad(sunflower({ depths: [...sunflower().depths, sunflower().depths[0]!] }), /only once/);
    for (const t of Object.values(PLAN_TEMPLATES)) assert.equal(PlanConfigSchema.safeParse(t).success, true);
  });
  it('counsel is needed as soon as anyone beyond the seller is paid', () => {
    assert.equal(needsCounsel(direct()), false);
    assert.equal(needsCounsel(sunflower()), true);
    assert.equal(needsCounsel(sunflower({ maxPaidDepth: 0 })), false);
  });
  it('says the plan in plain words and warns about an overspent cap', () => {
    const words = describePlan(sunflower());
    assert.match(words[0]!, /^Your own sale: 20% of what the company keeps/);
    assert.match(words[3]!, /₹50 per booking/);
    assert.ok(planWarnings(sunflower({ capBps: 1000 })).some((w) => /27%, above the 10% cap/.test(w)));
  });
});
