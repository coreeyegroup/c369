/**
 * Commission Control Center contracts (0.28.0, DEC-39, build plan Phase 5): the plan configuration with its validation,
 * plain-word descriptions of a plan, and the payloads of the staff and Member screens.
 * One plan version is one immutable PlanConfig. Depth 0 is the Member who made the sale; depth 1 the Member who
 * introduced them, and so on up the sponsor line.
 * Must never: offer an award for enrolment, recruitment, headcount, placement or a purchase by the Member (there is no
 * setting for one), or hold money as anything but integer paise and rates as anything but basis points (100 = 1%).
 * Consumers: apps/api/src/commission, the Commissions desk, the Member statements pages.
 */
import { z } from 'zod';

export const PLAN_FAMILIES = ['direct', 'sunflower'] as const;
export type PlanFamily = (typeof PLAN_FAMILIES)[number];
export const PLAN_FAMILY_WORDS: Record<PlanFamily, string> = { direct: 'Direct', sunflower: 'Sunflower / Unilevel' };
/** Agreed families that are not built yet (build plan Phase 8). Listed so nobody thinks they were dropped. */
export const LATER_FAMILIES = ['Binary', 'Matrix', 'Rank differential', 'Breakaway', 'Generational', 'Matching', 'Pools', 'Hybrid'] as const;
export const MAX_DEPTH = 10;
const PAISE_MAX = 100_000_000_000;

const Paise = z.number().int().min(0).max(PAISE_MAX);
const Bps = z.number().int().min(0).max(10_000);
export const AWARD_BASES = ['contribution', 'sale_value'] as const;
export const AWARD_BASE_WORDS: Record<(typeof AWARD_BASES)[number], string> = { contribution: 'contribution', sale_value: 'sale value' };
export const DEPTH_METHODS = ['percent', 'fixed', 'per_traveller', 'tier'] as const;
export const DEPTH_METHOD_WORDS: Record<(typeof DEPTH_METHODS)[number], string> = { percent: 'Percentage', fixed: 'Fixed amount per booking', per_traveller: 'Fixed amount per traveller', tier: 'Monthly tiers (own sale only)' };

export const DepthRowSchema = z.object({
  depth: z.number().int().min(0).max(MAX_DEPTH),
  enabled: z.boolean(),
  method: z.enum(DEPTH_METHODS),
  rateBps: Bps.default(0),
  amount: Paise.default(0),
  base: z.enum(AWARD_BASES).default('contribution'),
  /** Most this depth can pay on one booking; null = no limit of its own. */
  limit: Paise.nullable().default(null),
  /** Verified retail sales to other people the recipient needs in the last ownSalesDays. Own purchases never count. */
  minOwnSales: z.number().int().min(0).max(1000).default(0),
  /** Lower numbers are paid first when the budget is short. */
  priority: z.number().int().min(1).max(99),
});
export type DepthRow = z.infer<typeof DepthRowSchema>;

export const PlanConfigSchema = z
  .object({
    family: z.enum(PLAN_FAMILIES),
    payoutMode: z.enum(['strict', 'compressed']),
    maxPaidDepth: z.number().int().min(0).max(MAX_DEPTH),
    traversalLimit: z.number().int().min(0).max(50),
    depths: z.array(DepthRowSchema).min(1).max(MAX_DEPTH + 1),
    tier: z.object({ mode: z.enum(['marginal', 'whole']), bands: z.array(z.object({ from: Paise, rateBps: Bps })).min(1).max(10) }).nullable().default(null),
    repeat: z
      .object({ method: z.enum(['percent', 'fixed']), rateBps: Bps.default(0), amount: Paise.default(0), base: z.enum(AWARD_BASES).default('contribution'), limit: Paise.nullable().default(null), priority: z.number().int().min(1).max(99), withinDays: z.number().int().min(1).max(1825) })
      .nullable()
      .default(null),
    ownSalesDays: z.number().int().min(1).max(1825).default(365),
    /** All awards on one booking together: at most this share of the contribution… */
    capBps: z.number().int().min(1).max(10_000),
    /** …and never so much that the company keeps less than this. */
    companyFloor: Paise,
    memberMonthCap: Paise.nullable().default(null),
    planMonthCap: Paise.nullable().default(null),
    allocation: z.enum(['priority', 'proportional']),
    /** Whose sponsor line counts: as it stood at booking, or when the sale becomes eligible. */
    snapshot: z.enum(['booking', 'eligibility']).default('booking'),
  })
  .superRefine((c, ctx) => {
    const bad = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });
    if (new Set(c.depths.map((d) => d.depth)).size !== c.depths.length) bad(['depths'], 'Each depth can appear only once.');
    if (c.family === 'direct' && c.maxPaidDepth !== 0) bad(['maxPaidDepth'], 'A Direct plan pays depth 0 only. Choose Sunflower / Unilevel to pay further depths.');
    if (c.traversalLimit < c.maxPaidDepth) bad(['traversalLimit'], 'The search limit cannot be smaller than the maximum paid depth.');
    c.depths.forEach((d, i) => {
      if (!d.enabled) return;
      if (d.method === 'percent' && d.rateBps < 1) bad(['depths', i, 'rateBps'], `Depth ${d.depth}: give a rate above 0%, or switch the depth off.`);
      if ((d.method === 'fixed' || d.method === 'per_traveller') && d.amount < 1) bad(['depths', i, 'amount'], `Depth ${d.depth}: give an amount above ₹0, or switch the depth off.`);
      if (d.method === 'tier' && d.depth !== 0) bad(['depths', i, 'method'], 'Monthly tiers apply to depth 0 only.');
      if (d.method === 'tier' && !c.tier) bad(['tier'], 'Add the tier bands.');
    });
    if (c.tier) {
      if (c.tier.bands[0]!.from !== 0) bad(['tier'], 'The first tier starts at ₹0.');
      if (c.tier.bands.some((b, i) => i > 0 && b.from <= c.tier!.bands[i - 1]!.from)) bad(['tier'], 'Each tier must start above the one before it.');
    }
    if (c.repeat && (c.repeat.method === 'percent' ? c.repeat.rateBps < 1 : c.repeat.amount < 1)) bad(['repeat'], 'Give the repeat booking award a rate or an amount above 0.');
    if (!c.depths.some((d) => d.enabled && d.depth <= c.maxPaidDepth) && !c.repeat) bad(['depths'], 'Nothing in this plan pays anyone. Switch on a depth, or assign “No commission” instead.');
  });
export type PlanConfig = z.infer<typeof PlanConfigSchema>;

/** Starting points for a new plan. Every figure is an example to replace, never an approved rate. */
export const PLAN_TEMPLATES: Record<PlanFamily, PlanConfig> = {
  direct: {
    family: 'direct', payoutMode: 'strict', maxPaidDepth: 0, traversalLimit: 0,
    depths: [{ depth: 0, enabled: true, method: 'percent', rateBps: 2000, amount: 0, base: 'contribution', limit: null, minOwnSales: 0, priority: 1 }],
    tier: null, repeat: null, ownSalesDays: 365, capBps: 3000, companyFloor: 0, memberMonthCap: null, planMonthCap: null, allocation: 'priority', snapshot: 'booking',
  },
  sunflower: {
    family: 'sunflower', payoutMode: 'strict', maxPaidDepth: 3, traversalLimit: 10,
    depths: [
      { depth: 0, enabled: true, method: 'percent', rateBps: 2000, amount: 0, base: 'contribution', limit: null, minOwnSales: 0, priority: 1 },
      { depth: 1, enabled: true, method: 'percent', rateBps: 500, amount: 0, base: 'contribution', limit: null, minOwnSales: 0, priority: 2 },
      { depth: 2, enabled: true, method: 'percent', rateBps: 200, amount: 0, base: 'contribution', limit: null, minOwnSales: 0, priority: 3 },
      { depth: 3, enabled: true, method: 'fixed', rateBps: 0, amount: 5000, base: 'contribution', limit: null, minOwnSales: 0, priority: 4 },
    ],
    tier: null, repeat: null, ownSalesDays: 365, capBps: 3000, companyFloor: 0, memberMonthCap: null, planMonthCap: null, allocation: 'priority', snapshot: 'booking',
  },
};

/** Awards beyond the Member's own sale need counsel's written review of the exact settings before they can be used. */
export const needsCounsel = (c: PlanConfig): boolean => c.depths.some((d) => d.enabled && d.depth >= 1 && d.depth <= c.maxPaidDepth);

const inr = (p: number) => `${p < 0 ? '-' : ''}₹${(Math.abs(p) / 100).toLocaleString('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const pct = (bps: number) => `${bps / 100}%`;
export const depthWords = (depth: number): string =>
  depth === 0 ? 'Your own sale' : depth === 1 ? 'Sale by a Member you introduced' : `Sale ${depth} steps below you`;

/** A plan in sentences, in the order it pays. The same words go to the approver and to Members. */
export function describePlan(c: PlanConfig): string[] {
  const out: string[] = [];
  const of = (b: 'contribution' | 'sale_value') => (b === 'contribution' ? 'what the company keeps from the sale after its costs' : 'the sale value');
  for (const d of [...c.depths].sort((a, b) => a.depth - b.depth)) {
    if (!d.enabled || d.depth > c.maxPaidDepth) continue;
    const what =
      d.method === 'percent' ? `${pct(d.rateBps)} of ${of(d.base)}`
        : d.method === 'fixed' ? `${inr(d.amount)} per booking`
          : d.method === 'per_traveller' ? `${inr(d.amount)} for each traveller`
            : `a share of what the company keeps, growing with what your sales bring in that month: ${c.tier!.bands.map((b) => `${pct(b.rateBps)} from ${inr(b.from)}`).join(', ')} (${c.tier!.mode === 'marginal' ? 'each rate applies to its own part' : 'the rate reached applies to the whole sale'})`;
    out.push(`${depthWords(d.depth)}: ${what}${d.limit !== null ? `, at most ${inr(d.limit)} per booking` : ''}${d.minOwnSales ? `, once you have ${d.minOwnSales} verified sale${d.minOwnSales === 1 ? '' : 's'} of your own in ${c.ownSalesDays} days` : ''}.`);
  }
  if (c.repeat) out.push(`Repeat booking by a customer you brought before (within ${c.repeat.withinDays} days): ${c.repeat.method === 'percent' ? `${pct(c.repeat.rateBps)} of ${of(c.repeat.base)}` : inr(c.repeat.amount)}${c.repeat.limit !== null ? `, at most ${inr(c.repeat.limit)}` : ''}.`);
  if (c.maxPaidDepth > 0) out.push(c.payoutMode === 'strict' ? 'If someone in the line does not qualify, their step pays nobody.' : 'If someone in the line does not qualify, the next Member who does takes that step.');
  out.push(`All awards on one booking together stay within ${pct(c.capBps)} of what the company keeps${c.companyFloor ? `, and the company always keeps at least ${inr(c.companyFloor)}` : ''}. ${c.allocation === 'priority' ? 'When that is not enough for everyone, awards are paid in order.' : 'When that is not enough for everyone, every award is reduced by the same share.'}`);
  if (c.memberMonthCap !== null) out.push(`One Member can receive at most ${inr(c.memberMonthCap)} from this plan in a month.`);
  if (c.planMonthCap !== null) out.push(`The plan pays at most ${inr(c.planMonthCap)} in a month.`);
  return out;
}

/** Things an approver should notice that do not make a plan invalid. */
export function planWarnings(c: PlanConfig): string[] {
  const out: string[] = [];
  const paid = c.depths.filter((d) => d.enabled && d.depth <= c.maxPaidDepth);
  const top = paid.filter((d) => d.method === 'percent' && d.base === 'contribution').reduce((n, d) => n + d.rateBps, 0) + (c.repeat?.method === 'percent' && c.repeat.base === 'contribution' ? c.repeat.rateBps : 0);
  if (top > c.capBps) out.push(`The percentages add up to ${pct(top)}, above the ${pct(c.capBps)} cap, so some awards will be reduced on every booking.`);
  if (paid.some((d) => d.method === 'percent' && d.base === 'sale_value') || c.repeat?.base === 'sale_value') out.push('An award is worked out on the sale value, not on what the company keeps. On a thin margin it can use the whole budget.');
  if (c.companyFloor === 0) out.push('The company has no minimum it keeps per booking.');
  if (needsCounsel(c)) out.push('This plan pays beyond the Member’s own sale. Counsel must review these exact settings before it can be used.');
  return out;
}

/* ---------- Results ---------- */

export const AWARD_COMPONENTS = ['depth', 'repeat'] as const;
export const AwardLineSchema = z.object({
  component: z.enum(AWARD_COMPONENTS), slot: z.number().int(), physicalDepth: z.number().int().nullable(), memberId: z.string().nullable(), memberName: z.string().optional(),
  raw: z.number(), paid: z.number(), rule: z.string(), reason: z.string(),
});
export type AwardLine = z.infer<typeof AwardLineSchema>;
export const PlanResultSchema = z.object({ contribution: z.number(), budget: z.number(), total: z.number(), companyKeeps: z.number(), lines: z.array(AwardLineSchema), note: z.string() });
export type PlanResult = z.infer<typeof PlanResultSchema>;

/* ---------- Staff requests ---------- */

const Reason = z.string().trim().min(3).max(500);
export const PlanCreateSchema = z.object({ name: z.string().trim().min(3).max(80), config: PlanConfigSchema, note: z.string().trim().max(500).default('') });
export const PlanVersionSaveSchema = z.object({ config: PlanConfigSchema, note: z.string().trim().max(500).default('') });
export const CounselSchema = z.object({ reference: z.string().trim().min(5).max(500), reviewedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });
export const CommissionDecisionSchema = z.object({ approve: z.boolean(), note: Reason });
export const CommissionReasonSchema = z.object({ reason: Reason });

export const ASSIGNMENT_SCOPES = ['departure', 'offer', 'category', 'company'] as const;
export type AssignmentScope = (typeof ASSIGNMENT_SCOPES)[number];
export const ASSIGNMENT_SCOPE_WORDS: Record<AssignmentScope, string> = { departure: 'One departure', offer: 'One tour', category: 'All domestic or all international tours', company: 'Everything else (company default)' };
export const AssignmentCreateSchema = z.object({
  scope: z.enum(ASSIGNMENT_SCOPES),
  /** Departure id, tour id, 'domestic' / 'international', or empty for the company default. */
  target: z.string().trim().max(60).default(''),
  /** A plan version, or null for an explicit “No commission”. */
  versionId: z.string().uuid().nullable(),
  /** India date it starts; empty = as soon as it is approved. */
  startsOn: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/).default(''),
  reason: Reason,
});
export const MarginCreateSchema = z.object({
  scope: z.enum(['departure', 'offer']), target: z.string().uuid(),
  costPerTraveller: Paise, costPerBooking: Paise, percentBps: Bps,
  source: z.string().trim().min(3).max(500),
});

const SimMember = z.object({ name: z.string().trim().min(1).max(80), eligible: z.boolean(), ownSales: z.number().int().min(0).max(100_000).default(0) });
export const SimulationCaseSchema = z.object({
  saleValue: Paise, contribution: z.number().int().min(-PAISE_MAX).max(PAISE_MAX), travellers: z.number().int().min(1).max(200),
  members: z.array(SimMember).min(1).max(51), repeat: z.boolean().default(false), volumeBefore: Paise.default(0),
});
export const SimulateSchema = z
  .object({
    versionId: z.string().uuid().optional(), config: PlanConfigSchema.optional(),
    case: SimulationCaseSchema.optional(), bookingReference: z.string().trim().toUpperCase().max(20).optional(),
    /** What is left after a refund, to see its effect. */
    afterRefund: z.object({ saleValue: Paise, contribution: z.number().int().min(-PAISE_MAX).max(PAISE_MAX), travellers: z.number().int().min(0).max(200) }).optional(),
  })
  .refine((s) => !!s.versionId !== !!s.config, 'Choose a saved version or send settings, not both.')
  .refine((s) => !!s.case !== !!s.bookingReference, 'Describe a sale or give a booking reference, not both.');
export const SimulationSchema = z.object({ result: PlanResultSchema, after: PlanResultSchema.nullable(), change: z.number().nullable() });
export type Simulation = z.infer<typeof SimulationSchema>;
export const ReplaySchema = z.object({ versionId: z.string().uuid(), days: z.number().int().min(1).max(730).default(90) });
export const ReplayResultSchema = z.object({
  bookings: z.number().int(), withoutCosts: z.number().int(), saleValue: z.number(), contribution: z.number(), awards: z.number(), companyKeeps: z.number(), negative: z.number().int(),
  members: z.array(z.object({ name: z.string(), memberId: z.string().nullable(), amount: z.number() })),
});
export type ReplayResult = z.infer<typeof ReplayResultSchema>;

export const AdjustmentCreateSchema = z.object({
  bookingReference: z.string().trim().toUpperCase().min(3).max(20), memberCode: z.string().trim().min(3).max(20),
  amount: z.number().int().min(-PAISE_MAX).max(PAISE_MAX).refine((n) => n !== 0, 'Give an amount other than ₹0.'), reason: Reason,
});

/* ---------- Staff views ---------- */

export const PLAN_VERSION_STATUSES = ['draft', 'submitted', 'approved', 'rejected', 'retired'] as const;
export const PLAN_VERSION_STATUS_WORDS: Record<(typeof PLAN_VERSION_STATUSES)[number], string> = { draft: 'Draft', submitted: 'Waiting for approval', approved: 'Approved', rejected: 'Turned down', retired: 'Retired' };
export const PlanVersionSchema = z.object({
  id: z.string(), versionNo: z.number().int(), status: z.enum(PLAN_VERSION_STATUSES), config: PlanConfigSchema, note: z.string(), createdBy: z.string(), createdById: z.string(), submittedById: z.string().nullable(),
  createdAt: z.string(), decidedBy: z.string().nullable(), decidedAt: z.string().nullable(), decisionNote: z.string().nullable(), simulated: z.boolean(),
  counsel: z.object({ reference: z.string(), reviewedOn: z.string(), recordedBy: z.string() }).nullable(), counselNeeded: z.boolean(), sales: z.number().int(),
});
export type PlanVersion = z.infer<typeof PlanVersionSchema>;
export type CommissionPlan = { id: string; name: string; family: PlanFamily; versions: PlanVersion[] };
export type AssignmentRow = {
  id: string; scope: AssignmentScope; target: string; label: string; versionId: string | null; planLabel: string; status: 'proposed' | 'approved' | 'rejected'; phase: 'waiting' | 'scheduled' | 'live' | 'ended' | 'rejected';
  validFrom: string | null; validTo: string | null; startsOn: string | null; reason: string; requestedBy: string; requestedById: string; decidedBy: string | null; decisionNote: string | null; planAuthorId: string | null;
};
export type MarginRow = { id: string; scope: 'departure' | 'offer'; label: string; costPerTraveller: number; costPerBooking: number; percentBps: number; source: string; status: 'proposed' | 'approved' | 'rejected'; current: boolean; requestedBy: string; requestedById: string; requestedAt: string; decidedBy: string | null; decisionNote: string | null };
export type CommissionOffers = { tours: { id: string; title: string; category: string }[]; departures: { id: string; tourId: string; title: string; startDate: string }[] };
export type CommissionDesk = { plans: CommissionPlan[]; assignments: AssignmentRow[]; offers: CommissionOffers; margins: MarginRow[] | null };
export type EarningEntry = {
  id: string; at: string; month: string; kind: 'award' | 'adjustment' | 'manual'; member: string; memberCode: string | null; bookingId: string; reference: string; tourTitle: string; component: string; slot: number; amount: number; reason: string; test: boolean;
};
export type AdjustmentRow = { id: string; reference: string; member: string; memberCode: string | null; amount: number; reason: string; status: 'requested' | 'approved' | 'rejected'; requestedBy: string; requestedById: string; requestedAt: string; decisionNote: string | null };
export type MonthRow = { month: string; awards: number; adjustments: number; total: number; /** The part of the total that came from test payments: not real money. */ test: number; members: number; close: { id: string; status: 'requested' | 'closed'; requestedBy: string; requestedById: string; decidedBy: string | null } | null; over: boolean };
export type EarningsDesk = { months: MonthRow[]; entries: EarningEntry[]; adjustments: AdjustmentRow[]; attention: { bookingId: string; reference: string; tourTitle: string; why: string }[] };
export type CalculationTrace = { at: string; planLabel: string; attributionVersion: number; result: PlanResult; state: string; test: boolean };

/* ---------- Member views ---------- */

export const MemberEntrySchema = z.object({ id: z.string(), date: z.string(), tourTitle: z.string(), what: z.string(), reason: z.string(), amount: z.number(), test: z.boolean() });
export type MemberEntry = z.infer<typeof MemberEntrySchema>;
export const MemberEarningsSchema = z.object({
  months: z.array(z.object({ month: z.string(), closed: z.boolean(), awards: z.number(), adjustments: z.number(), total: z.number(), entries: z.array(MemberEntrySchema) })),
  /** By credited sale id (MemberSale.id): what the plan would award once the sale is eligible. */
  estimates: z.record(z.string(), z.number()),
  /** By credited sale id: what has been awarded so far, after adjustments. */
  earned: z.record(z.string(), z.number()),
  total: z.number(),
});
export type MemberEarnings = z.infer<typeof MemberEarningsSchema>;
export const MemberTermsSchema = z.array(z.object({ tourTitle: z.string(), code: z.string(), plan: z.string().nullable(), rules: z.array(z.string()) }));
export type MemberTerms = z.infer<typeof MemberTermsSchema>;
