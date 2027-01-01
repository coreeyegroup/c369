/**
 * The plan editor's text fields and the plan they stand for (0.28.0, DEC-39): typed rupees and percentages become
 * integer paise and basis points without floating point, a plan can be listed as labelled facts, and two versions
 * compared. Pure functions, tested in plan-draft.test.mjs.
 * Must never: guess a figure. A field that is not a clear number is reported, never read as 0.
 * Consumers: components/commission/*.
 */
import {
  ASSIGNMENT_SCOPE_WORDS, AWARD_BASE_WORDS, DEPTH_METHOD_WORDS, PLAN_FAMILY_WORDS, PlanConfigSchema, rupees,
  type AssignmentRow, type CommissionOffers, type DepthRow, type PlanConfig,
} from '@c369/contracts';

/** "1,250.50" → 125050; null when it is not a plain amount with at most two decimals. Also turns "12.5" (%) into 1250. */
export function hundredths(text: string, negative = false): number | null {
  const m = /^(-?)(\d{1,12})(?:\.(\d{1,2}))?$/.exec(text.replace(/[,\s₹%]/g, ''));
  if (!m || (m[1] && !negative)) return null;
  const n = Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0') || 0);
  return m[1] && n ? -n : n;
}
export const plain = (n: number): string => `${n < 0 ? '-' : ''}${Math.floor(Math.abs(n) / 100)}${n % 100 ? `.${String(Math.abs(n) % 100).padStart(2, '0')}` : ''}`;

export interface DraftRow { depth: number; enabled: boolean; method: DepthRow['method']; value: string; base: DepthRow['base']; limit: string; minOwnSales: string; priority: string }
export interface PlanDraft {
  family: PlanConfig['family']; payoutMode: PlanConfig['payoutMode']; maxPaidDepth: string; traversalLimit: string; rows: DraftRow[];
  tierMode: 'marginal' | 'whole'; bands: { from: string; rate: string }[];
  repeatOn: boolean; repeat: { method: 'percent' | 'fixed'; value: string; base: DepthRow['base']; limit: string; priority: string; withinDays: string };
  ownSalesDays: string; cap: string; floor: string; memberMonthCap: string; planMonthCap: string; allocation: PlanConfig['allocation']; snapshot: PlanConfig['snapshot'];
}

const opt = (n: number | null) => (n === null ? '' : plain(n));
const valueOf = (d: { method: string; rateBps: number; amount: number }) => (d.method === 'percent' ? plain(d.rateBps) : d.method === 'tier' ? '' : plain(d.amount));

export function toDraft(c: PlanConfig): PlanDraft {
  return {
    family: c.family, payoutMode: c.payoutMode, maxPaidDepth: String(c.maxPaidDepth), traversalLimit: String(c.traversalLimit),
    rows: [...c.depths].sort((a, b) => a.depth - b.depth).map((d) => ({ depth: d.depth, enabled: d.enabled, method: d.method, value: valueOf(d), base: d.base, limit: opt(d.limit), minOwnSales: String(d.minOwnSales), priority: String(d.priority) })),
    tierMode: c.tier?.mode ?? 'marginal', bands: (c.tier?.bands ?? [{ from: 0, rateBps: 0 }]).map((b) => ({ from: plain(b.from), rate: plain(b.rateBps) })),
    repeatOn: !!c.repeat,
    repeat: c.repeat
      ? { method: c.repeat.method, value: valueOf(c.repeat), base: c.repeat.base, limit: opt(c.repeat.limit), priority: String(c.repeat.priority), withinDays: String(c.repeat.withinDays) }
      : { method: 'percent', value: '', base: 'contribution', limit: '', priority: '50', withinDays: '365' },
    ownSalesDays: String(c.ownSalesDays), cap: plain(c.capBps), floor: plain(c.companyFloor), memberMonthCap: opt(c.memberMonthCap), planMonthCap: opt(c.planMonthCap), allocation: c.allocation, snapshot: c.snapshot,
  };
}

/** The plan the fields describe, or what has to be corrected first. */
export function toConfig(d: PlanDraft): { config: PlanConfig; errors: [] } | { config: null; errors: string[] } {
  const errors: string[] = [];
  const num = (label: string, text: string) => {
    const n = hundredths(text);
    if (n === null) errors.push(`${label}: enter a number with at most two decimals.`);
    return n ?? 0;
  };
  const whole = (label: string, text: string) => {
    if (!/^\d{1,6}$/.test(text.trim())) errors.push(`${label}: enter a whole number.`);
    return Number(text) || 0;
  };
  const maybe = (label: string, text: string) => (text.trim() === '' ? null : num(label, text));
  const award = (label: string, r: { method: string; value: string }, on: boolean) => {
    const v = r.method === 'tier' || (!on && r.value.trim() === '') ? 0 : num(label, r.value);
    return { rateBps: r.method === 'percent' ? v : 0, amount: r.method === 'percent' || r.method === 'tier' ? 0 : v };
  };
  const raw = {
    family: d.family, payoutMode: d.payoutMode, maxPaidDepth: whole('Deepest paid step', d.maxPaidDepth), traversalLimit: whole('Search limit', d.traversalLimit),
    depths: d.rows.map((r) => ({ depth: r.depth, enabled: r.enabled, method: r.method, ...award(`Depth ${r.depth}`, r, r.enabled), base: r.base, limit: maybe(`Depth ${r.depth} limit`, r.limit), minOwnSales: whole(`Depth ${r.depth} own sales`, r.minOwnSales), priority: whole(`Depth ${r.depth} order`, r.priority) })),
    tier: d.rows.some((r) => r.method === 'tier') ? { mode: d.tierMode, bands: d.bands.map((b, i) => ({ from: num(`Tier ${i + 1} start`, b.from), rateBps: num(`Tier ${i + 1} rate`, b.rate) })) } : null,
    repeat: d.repeatOn ? { method: d.repeat.method, ...award('Repeat booking', d.repeat, true), base: d.repeat.base, limit: maybe('Repeat booking limit', d.repeat.limit), priority: whole('Repeat booking order', d.repeat.priority), withinDays: whole('Repeat booking days', d.repeat.withinDays) } : null,
    ownSalesDays: whole('Own sales days', d.ownSalesDays), capBps: num('Most paid per booking', d.cap), companyFloor: num('Company keeps at least', d.floor),
    memberMonthCap: maybe('Member month limit', d.memberMonthCap), planMonthCap: maybe('Plan month limit', d.planMonthCap), allocation: d.allocation, snapshot: d.snapshot,
  };
  if (errors.length) return { config: null, errors };
  const p = PlanConfigSchema.safeParse(raw);
  return p.success ? { config: p.data, errors: [] } : { config: null, errors: [...new Set(p.error.issues.map((i) => (i.code === 'custom' ? i.message : `${LABEL[String(i.path[0])] ?? i.path.join('.')}: ${i.message}`)))] };
}
const LABEL: Record<string, string> = { maxPaidDepth: 'Deepest paid step', traversalLimit: 'Search limit', depths: 'Depths', capBps: 'Most paid per booking', tier: 'Tiers', repeat: 'Repeat booking', ownSalesDays: 'Own sales days' };

/** Every setting of a plan with its value in words, in a fixed order, so nothing is hidden from an approver. */
export function planFacts(c: PlanConfig): [string, string][] {
  const award = (d: { method: string; rateBps: number; amount: number; base: DepthRow['base'] }) => (d.method === 'percent' ? `${plain(d.rateBps)}% of ${AWARD_BASE_WORDS[d.base]}` : d.method === 'tier' ? 'monthly tiers' : `${rupees(d.amount)} ${d.method === 'fixed' ? 'per booking' : 'per traveller'}`);
  const none = (n: number | null) => (n === null ? 'No limit' : rupees(n));
  return [
    ['Family', PLAN_FAMILY_WORDS[c.family]],
    ...[...c.depths].sort((a, b) => a.depth - b.depth).map((d): [string, string] => [
      `Depth ${d.depth}`,
      !d.enabled ? 'Off' : d.depth > c.maxPaidDepth ? 'Not paid: deeper than the deepest paid step' : `${award(d)}${d.limit !== null ? `, at most ${rupees(d.limit)}` : ''}${d.minOwnSales ? `, needs ${d.minOwnSales} own sales` : ''}, order ${d.priority}`,
    ]),
    ...(c.tier ? [['Tiers', `${c.tier.bands.map((b) => `${plain(b.rateBps)}% from ${rupees(b.from)}`).join(', ')}; ${c.tier.mode === 'marginal' ? 'each rate on its own part' : 'the rate reached on the whole sale'}`] as [string, string]] : []),
    ['Repeat booking', c.repeat ? `${award(c.repeat)} within ${c.repeat.withinDays} days${c.repeat.limit !== null ? `, at most ${rupees(c.repeat.limit)}` : ''}, order ${c.repeat.priority}` : 'Off'],
    ['Deepest paid step', String(c.maxPaidDepth)],
    ['When someone does not qualify', c.payoutMode === 'strict' ? 'Their step pays nobody' : 'The next Member who qualifies takes the step'],
    ['Search limit', `${c.traversalLimit} steps up`],
    ['Own sales counted over', `${c.ownSalesDays} days`],
    ['Most paid per booking', `${plain(c.capBps)}% of contribution`],
    ['Company keeps at least', rupees(c.companyFloor)],
    ['When the budget is short', c.allocation === 'priority' ? 'Pay in order' : 'Reduce all by the same share'],
    ['Member limit per month', none(c.memberMonthCap)],
    ['Plan limit per month', none(c.planMonthCap)],
    ['Sponsor line used', c.snapshot === 'booking' ? 'As it was at booking' : 'As it is when the sale becomes eligible'],
  ];
}

export function planChanges(from: PlanConfig, to: PlanConfig): { label: string; from: string; to: string }[] {
  const a = new Map(planFacts(from));
  const b = new Map(planFacts(to));
  return [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k)).map((k) => ({ label: k, from: a.get(k) ?? 'Not set', to: b.get(k) ?? 'Not set' }));
}

/** Which live assignment decides each tour today (the most specific one), the same order the API uses. */
export function coverage(offers: CommissionOffers, assignments: AssignmentRow[]): { id: string; title: string; plan: string | null; by: string; departures: number }[] {
  const live = assignments.filter((a) => a.phase === 'live');
  return offers.tours.map((t) => {
    const hit = live.find((a) => a.scope === 'offer' && a.target === t.id) ?? live.find((a) => a.scope === 'category' && a.target === t.category) ?? live.find((a) => a.scope === 'company');
    const mine = new Set(offers.departures.filter((d) => d.tourId === t.id).map((d) => d.id));
    return { id: t.id, title: t.title, plan: hit?.planLabel ?? null, by: hit ? ASSIGNMENT_SCOPE_WORDS[hit.scope] : 'Nothing is assigned', departures: live.filter((a) => a.scope === 'departure' && mine.has(a.target)).length };
  });
}
