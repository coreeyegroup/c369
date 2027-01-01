/**
 * The commission calculation as a pure function (0.28.0, DEC-39, build plan Phase 5): rule commission-v1.
 * One booking, one plan version, one set of frozen facts in; every step of the plan with who earns, how much, and why
 * (or why not) out. The same inputs always give the same result to the paisa.
 *   1. Raw amount of each enabled depth and of the repeat award, rounded down to the paisa.
 *   2. The step's own limit, then the Member's monthly limit.
 *   3. The booking budget: the smaller of contribution × cap and contribution − company minimum, never below zero, and
 *      what is left of the plan's monthly limit. Short budgets are shared by priority or in proportion; leftover paise
 *      go to the largest fractions first, then in plan order.
 * Strict: step N belongs to the Nth person up the line; if they do not qualify it pays nobody. Compressed: the next
 * person who qualifies, within the search limit, takes the step; switched-off steps use up nobody. Depth 0 is the
 * seller's own sale and never moves to anyone else.
 * Must never: read the clock or the database, use floating-point money, or know about enrolment or recruitment.
 * Consumers: CommissionService (calculations, estimates, previews), tests.
 */
import type { AwardLine, DepthRow, PlanConfig, PlanResult } from '@c369/contracts';

export const COMMISSION_RULE = 'commission-v1';

export interface CalcMember {
  id: string;
  eligible: boolean;
  why?: string; // why not, as the end of a sentence: "is not active"
  ownSales: number; // verified retail sales to other people in the plan's window
}

export interface CalcInput {
  saleValue: number; // paise kept from the customer
  contribution: number; // paise left for the company before awards; may be negative
  travellers: number;
  members: CalcMember[]; // [0] made the sale, [1] introduced them, …
  repeat: boolean;
  volumeBefore: number; // the seller's contribution this month before this sale (tiers)
  memberUsed: Record<string, number>; // already awarded this month by this plan, per Member
  planUsed: number;
}

/** floor(a × b / c) for non-negative integers, exact beyond 2^53. */
const mulDiv = (a: number, b: number, c: number): number => Number((BigInt(a) * BigInt(b)) / BigInt(c));
const inr = (p: number) => `${p < 0 ? '-' : ''}₹${(Math.abs(p) / 100).toLocaleString('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const pct = (bps: number) => `${bps / 100}%`;

/** What the company keeps from a sale before awards: value less costs per traveller, per booking and as a percentage (rounded up). */
export function contributionOf(s: { costPerTraveller: number; costPerBooking: number; percentBps: number }, saleValue: number, travellers: number): number {
  const share = saleValue > 0 ? Number((BigInt(saleValue) * BigInt(s.percentBps) + 9_999n) / 10_000n) : 0;
  return saleValue - s.costPerTraveller * travellers - s.costPerBooking - share;
}

function tierAmount(c: PlanConfig, base: number, before: number): number {
  const { mode, bands } = c.tier!;
  const end = before + base;
  if (mode === 'whole') return mulDiv(base, [...bands].reverse().find((b) => end >= b.from)!.rateBps, 10_000);
  let sum = 0n;
  bands.forEach((b, i) => {
    const part = Math.min(end, bands[i + 1]?.from ?? end) - Math.max(before, b.from);
    if (part > 0) sum += BigInt(part) * BigInt(b.rateBps);
  });
  return Number(sum / 10_000n);
}

function rawDepth(c: PlanConfig, d: DepthRow, i: CalcInput, base: number): { raw: number; rule: string } {
  const on = d.base === 'contribution' ? base : i.saleValue;
  switch (d.method) {
    case 'percent':
      return { raw: mulDiv(on, d.rateBps, 10_000), rule: `${pct(d.rateBps)} of ${inr(on)}` };
    case 'fixed':
      return { raw: d.amount, rule: `${inr(d.amount)} per booking` };
    case 'per_traveller':
      return { raw: d.amount * i.travellers, rule: `${inr(d.amount)} × ${i.travellers} travellers` };
    case 'tier':
      return { raw: tierAmount(c, base, i.volumeBefore), rule: `Monthly tiers on ${inr(base)}, after ${inr(i.volumeBefore)} this month` };
  }
}

export function calculatePlan(c: PlanConfig, i: CalcInput): PlanResult {
  const base = Math.max(0, i.contribution);
  const ofBooking = Math.max(0, Math.min(mulDiv(base, c.capBps, 10_000), i.contribution - c.companyFloor));
  const ofMonth = c.planMonthCap === null ? ofBooking : Math.max(0, c.planMonthCap - i.planUsed);
  const budget = Math.min(ofBooking, ofMonth);

  type Work = AwardLine & { priority: number; limit: number | null };
  const lines: Work[] = [];
  const qualifies = (m: CalcMember, d: DepthRow): string | null =>
    !m.eligible ? (m.why ?? 'does not qualify') : m.ownSales < d.minOwnSales ? `needs ${d.minOwnSales} verified sales of their own in ${c.ownSalesDays} days and has ${m.ownSales}` : null;

  let next = 1; // compressed: the first person up the line who has not been used or passed over
  for (const d of c.depths.filter((x) => x.enabled && x.depth <= c.maxPaidDepth).sort((a, b) => a.depth - b.depth)) {
    const amount = rawDepth(c, d, i, base);
    const row = (physical: number | null, memberId: string | null, raw: number, reason: string) =>
      lines.push({ component: 'depth', slot: d.depth, physicalDepth: physical, memberId, raw, paid: 0, rule: amount.rule, reason, priority: d.priority, limit: d.limit });
    if (d.depth === 0 || c.payoutMode === 'strict') {
      const m = i.members[d.depth];
      const no = m && qualifies(m, d);
      if (!m) row(null, null, 0, 'Nobody at this step');
      else if (no) row(d.depth, m.id, 0, `Skipped: ${no}`);
      else row(d.depth, m.id, amount.raw, '');
      continue;
    }
    const passed: string[] = [];
    while (next <= c.traversalLimit && i.members[next] && qualifies(i.members[next]!, d)) passed.push(`step ${next} ${qualifies(i.members[next]!, d)}`), next++;
    const m = next <= c.traversalLimit ? i.members[next] : undefined;
    const why = passed.length ? `Passed over: ${passed.join('; ')}` : '';
    if (!m) row(null, null, 0, why || 'Nobody at this step');
    else row(next++, m.id, amount.raw, why);
  }

  if (c.repeat) {
    const r = c.repeat;
    const on = r.base === 'contribution' ? base : i.saleValue;
    const seller = i.members[0];
    const no = !i.repeat ? 'Not a repeat booking' : !seller?.eligible ? `Skipped: ${seller?.why ?? 'does not qualify'}` : null;
    lines.push({
      component: 'repeat', slot: 0, physicalDepth: 0, memberId: seller?.id ?? null, raw: no ? 0 : r.method === 'percent' ? mulDiv(on, r.rateBps, 10_000) : r.amount, paid: 0,
      rule: r.method === 'percent' ? `${pct(r.rateBps)} of ${inr(on)}` : `${inr(r.amount)} per repeat booking`, reason: no ?? '', priority: r.priority, limit: r.limit,
    });
  }

  // Plan order: priority, then depth, then the repeat award. Limits first, then the shared budget.
  const order = [...lines].sort((a, b) => a.priority - b.priority || (a.component === b.component ? a.slot - b.slot : a.component === 'depth' ? -1 : 1));
  const memberLeft = new Map<string, number>();
  const say = (l: Work, why: string) => (l.reason = l.reason ? `${l.reason}. ${why}` : why);
  let left = budget;
  const asked = new Map<Work, number>();
  for (const l of order) {
    let want = l.raw;
    if (l.limit !== null && want > l.limit) (want = l.limit), say(l, `Limited to ${inr(l.limit)} per booking`);
    if (c.memberMonthCap !== null && l.memberId && want > 0) {
      const room = memberLeft.get(l.memberId) ?? Math.max(0, c.memberMonthCap - (i.memberUsed[l.memberId] ?? 0));
      if (want > room) (want = room), say(l, `Limited by the monthly maximum of ${inr(c.memberMonthCap)} per Member`);
      memberLeft.set(l.memberId, room - want);
    }
    asked.set(l, want);
    if (c.allocation === 'priority') {
      l.paid = Math.min(want, left);
      left -= l.paid;
    }
  }
  const total = [...asked.values()].reduce((n, x) => n + x, 0);
  if (c.allocation === 'proportional') {
    for (const l of order) l.paid = total <= budget ? asked.get(l)! : mulDiv(asked.get(l)!, budget, total);
    if (total > budget) {
      let spare = budget - order.reduce((n, l) => n + l.paid, 0);
      const fraction = (l: Work) => (BigInt(asked.get(l)!) * BigInt(budget)) % BigInt(total);
      for (const l of [...order].sort((a, b) => (fraction(b) > fraction(a) ? 1 : fraction(b) < fraction(a) ? -1 : 0))) {
        if (spare <= 0) break;
        if (l.paid < asked.get(l)!) l.paid++, spare--;
      }
    }
  }
  for (const l of order) if (l.paid < asked.get(l)!) say(l, l.paid ? 'Reduced to fit the booking budget' : 'Nothing left in the booking budget');

  const awarded = lines.reduce((n, l) => n + l.paid, 0);
  return {
    contribution: i.contribution, budget, total: awarded, companyKeeps: i.contribution - awarded,
    lines: lines.map(({ priority: _p, limit: _l, ...l }) => l),
    note: i.contribution <= 0 ? 'The sale leaves the company nothing, so nothing is awarded' : ofMonth < ofBooking ? 'The plan’s monthly maximum limits this booking' : '',
  };
}
