/**
 * The facts a commission calculation reads (0.28.0, DEC-39): which plan and costs apply to a booking (frozen at
 * checkout), who stands in the sponsor line, who qualifies and why not, and what the plan already paid this month.
 * - Plan: departure, then tour, then category, then the company default. The first assignment found decides; an explicit
 *   No commission stops the search; two live ones at the same level stop it too and wait for a person.
 * - Costs: the newest approved figures of the departure, else of the tour.
 * - The line is read as it stood at booking (or now, if the plan says so). Anyone in it who is the customer of this
 *   sale is skipped: nobody may get part of a trip's price back by introducing others.
 * Must never: award anything, or count a purchase, an enrolment or a headcount as a qualification.
 * Consumers: BookingService.checkout (freezePlan), CommissionService, PlanService (previews).
 */
import type { Pool, PoolClient } from 'pg';
import type { PlanConfig, ProgrammeSettings } from '@c369/contracts';
import { totalsOf } from '../payments/books';
import { ACTIVE_MEMBER } from '../programme/programme.common';
import { contributionOf, type CalcInput, type CalcMember } from './engine';

export type Q = Pool | PoolClient;

/** SQL: an approved assignment that applies right now. */
export const LIVE = `a.status = 'approved' AND a.valid_from <= now() AND (a.valid_to IS NULL OR a.valid_to > now())`;

export interface Resolved {
  outcome: 'plan' | 'no_commission' | 'none' | 'review';
  assignmentId: string | null;
  versionId: string | null;
  trace: { scope: string; found: string }[];
}

export async function resolvePlan(q: Q, at: { departureId: string | null; packageId: string; category: string }): Promise<Resolved> {
  const { rows } = await q.query(
    `SELECT a.id, a.scope, a.version_id, v.status AS version_status FROM commission_assignment a LEFT JOIN commission_plan_version v ON v.id = a.version_id
      WHERE ${LIVE} AND (a.departure_id = $1 OR a.package_id = $2 OR a.category = $3 OR a.scope = 'company')`,
    [at.departureId, at.packageId, at.category],
  );
  const trace: Resolved['trace'] = [];
  for (const scope of ['departure', 'offer', 'category', 'company']) {
    const here = rows.filter((r) => r.scope === scope);
    if (!here.length) {
      trace.push({ scope, found: 'nothing assigned' });
      continue;
    }
    const a = here[0];
    if (here.length > 1 || (a.version_id && a.version_status !== 'approved')) {
      trace.push({ scope, found: here.length > 1 ? 'more than one live assignment' : 'the assigned version is not approved' });
      return { outcome: 'review', assignmentId: null, versionId: null, trace };
    }
    trace.push({ scope, found: a.version_id ? 'plan' : 'no commission' });
    return { outcome: a.version_id ? 'plan' : 'no_commission', assignmentId: a.id, versionId: a.version_id, trace };
  }
  return { outcome: 'none', assignmentId: null, versionId: null, trace };
}

export interface Margin {
  id: string;
  costPerTraveller: number;
  costPerBooking: number;
  percentBps: number;
}
const toMargin = (r: any): Margin => ({ id: r.id, costPerTraveller: Number(r.cost_per_traveller), costPerBooking: Number(r.cost_per_booking), percentBps: r.percent_bps });

export async function currentMargin(q: Q, departureId: string, packageId: string): Promise<Margin | null> {
  const { rows } = await q.query(
    `SELECT * FROM commission_margin WHERE status = 'approved' AND (departure_id = $1 OR package_id = $2) ORDER BY (departure_id IS NOT NULL) DESC, decided_at DESC, id LIMIT 1`,
    [departureId, packageId],
  );
  return rows[0] ? toMargin(rows[0]) : null;
}

/** Travellers the company pays suppliers for: everyone but infants, no-shows included. */
async function costedTravellers(q: Q, bookingId: string): Promise<number> {
  return (await q.query(`SELECT count(*)::int AS n FROM booking_traveller WHERE booking_id = $1 AND status IN ('active', 'no_show') AND kind <> 'infant'`, [bookingId])).rows[0].n;
}

/** At checkout, in its transaction: records the plan and costs that apply to this booking, once. */
export async function freezePlan(c: PoolClient, bookingId: string): Promise<void> {
  const { rows } = await c.query(
    `SELECT b.departure_id, b.total, d.package_id, v.category FROM booking b JOIN departure d ON d.id = b.departure_id JOIN tour_version v ON v.id = b.version_id WHERE b.id = $1`,
    [bookingId],
  );
  const b = rows[0];
  const r = await resolvePlan(c, { departureId: b.departure_id, packageId: b.package_id, category: b.category });
  const m = await currentMargin(c, b.departure_id, b.package_id);
  const contribution = m ? contributionOf(m, Number(b.total), await costedTravellers(c, bookingId)) : null;
  await c.query(
    `INSERT INTO booking_commission (booking_id, outcome, assignment_id, version_id, margin_id, contribution, trace) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (booking_id) DO NOTHING`,
    [bookingId, r.outcome, r.assignmentId, r.versionId, m?.id ?? null, contribution, JSON.stringify(r.trace)],
  );
}

/** What stays the same when a sale is worked out again: taken at the first calculation for a credit, then reused. */
export interface Facts {
  members: CalcMember[];
  repeat: boolean;
  volumeBefore: number;
  memberUsed: Record<string, number>;
  planUsed: number;
  margin: Margin;
  /** Contribution when first worked out; a later change can lower it, never raise it. */
  baseline: number;
}

async function sponsorLine(q: Q, seller: string, at: Date, depth: number): Promise<string[]> {
  const line = [seller];
  while (line.length <= depth) {
    const { rows } = await q.query(`SELECT sponsor_id FROM member_sponsor WHERE member_id = $1 AND valid_from <= $2 ORDER BY valid_from DESC, id DESC LIMIT 1`, [line[line.length - 1], at]);
    const up = rows[0]?.sponsor_id as string | undefined;
    if (!up || line.includes(up)) break; // the top, or a loop (which enrolment already refuses)
    line.push(up);
  }
  return line;
}

/**
 * Facts for one booking credited to `seller` under this plan, or null while no approved costs exist.
 * `month` is the India month the award would be recorded in.
 */
export async function gatherFacts(q: Q, bookingId: string, seller: string, config: PlanConfig, planId: string | null, s: ProgrammeSettings, month: string): Promise<Facts | null> {
  const { rows } = await q.query(
    `SELECT b.customer_id, b.contact_email, b.contact_mobile, b.lookup_hash, b.created_at, b.total, b.departure_id, d.package_id, bc.margin_id, bc.contribution,
            (SELECT decided_at FROM sale_attribution a WHERE a.booking_id = b.id ORDER BY version_no LIMIT 1) AS booked_at
       FROM booking b JOIN departure d ON d.id = b.departure_id LEFT JOIN booking_commission bc ON bc.booking_id = b.id WHERE b.id = $1`,
    [bookingId],
  );
  const b = rows[0];
  const frozen = b.margin_id ? (await q.query('SELECT * FROM commission_margin WHERE id = $1', [b.margin_id])).rows[0] : null;
  const margin = frozen ? toMargin(frozen) : await currentMargin(q, b.departure_id, b.package_id);
  if (!margin) return null;

  const need = config.payoutMode === 'strict' ? config.maxPaidDepth : config.maxPaidDepth === 0 ? 0 : config.traversalLimit;
  const line = await sponsorLine(q, seller, config.snapshot === 'booking' && b.booked_at ? b.booked_at : new Date(), need);
  const people = await q.query(
    `SELECT u.id, (${ACTIVE_MEMBER}) AS active,
            (u.id = $2 OR (u.email IS NOT NULL AND lower(u.email) = lower($3)) OR (u.mobile IS NOT NULL AND u.mobile = $4)) AS customer,
            (SELECT count(*)::int FROM (SELECT DISTINCT ON (e.booking_id) e.* FROM attribution_eligibility e WHERE e.booking_id IN (SELECT booking_id FROM attribution_eligibility WHERE member_id = u.id) ORDER BY e.booking_id, e.id DESC) e
               JOIN LATERAL (SELECT self_purchase FROM sale_attribution x WHERE x.booking_id = e.booking_id ORDER BY version_no DESC LIMIT 1) sa ON true
              WHERE e.member_id = u.id AND e.state = 'eligible' AND NOT sa.self_purchase AND e.booking_id <> $5 AND e.at >= now() - make_interval(days => $6)) AS own_sales
       FROM app_user u WHERE u.id = ANY($1)`,
    [line, b.customer_id, b.contact_email, b.contact_mobile, bookingId, config.ownSalesDays],
  );
  const members = line.map((id, depth): CalcMember => {
    const p = people.rows.find((r) => r.id === id);
    // Their own trip: the seller only while the setting says so (DEC-34); anyone above the seller never.
    const own = p?.customer && !(depth === 0 && s.self_purchase_counts);
    const why = !p?.active ? 'is not an active Member' : own ? 'bought this trip, or gave their own contact details for it' : undefined;
    return { id, eligible: !why, ...(why ? { why } : {}), ownSales: p?.own_sales ?? 0 };
  });

  const repeat = config.repeat
    ? !!(
        await q.query(
          `SELECT 1 FROM booking p JOIN LATERAL (SELECT state, member_id FROM attribution_eligibility e WHERE e.booking_id = p.id ORDER BY id DESC LIMIT 1) e ON true
            WHERE p.id <> $1 AND e.state = 'eligible' AND e.member_id = $2 AND p.created_at < $3 AND p.created_at >= $3::timestamptz - make_interval(days => $4)
              AND (($5::uuid IS NOT NULL AND p.customer_id = $5) OR ($6::bytea IS NOT NULL AND p.lookup_hash = $6)) LIMIT 1`,
          [bookingId, seller, b.created_at, config.repeat.withinDays, b.customer_id, b.lookup_hash],
        )
      ).rowCount
    : false;

  const volume = config.tier
    ? await q.query(
        `SELECT coalesce(sum(greatest(k.contribution, 0)), 0) AS n FROM (SELECT DISTINCT ON (booking_id) * FROM commission_calculation WHERE booking_id <> $2 ORDER BY booking_id, id DESC) k
          WHERE k.member_id = $1 AND (SELECT min(f.month) FROM commission_calculation f WHERE f.booking_id = k.booking_id) = $3`,
        [seller, bookingId, month],
      )
    : null;
  const used = await q.query(
    `SELECT e.member_id, sum(e.amount) AS n FROM commission_entry e JOIN commission_calculation k ON k.id = e.calculation_id JOIN commission_plan_version v ON v.id = k.version_id
      WHERE v.plan_id = $1 AND e.month = $2 AND e.booking_id <> $3 AND e.component <> 'manual' GROUP BY e.member_id`,
    [planId, month, bookingId],
  );
  const baseline = b.contribution !== null ? Number(b.contribution) : contributionOf(margin, (await totalsOf(q, bookingId)).value, await costedTravellers(q, bookingId));
  return {
    members, repeat, volumeBefore: Number(volume?.rows[0].n ?? 0), margin, baseline,
    memberUsed: Object.fromEntries(used.rows.filter((r) => line.includes(r.member_id)).map((r) => [r.member_id, Math.max(0, Number(r.n))])),
    planUsed: Math.max(0, used.rows.reduce((n, r) => n + Number(r.n), 0)),
  };
}

/** The calculation input for what is kept from the sale now. */
export async function inputFor(q: Q, bookingId: string, f: Facts, saleValue: number): Promise<CalcInput> {
  const travellers = await costedTravellers(q, bookingId);
  return {
    saleValue, travellers, contribution: Math.min(f.baseline, contributionOf(f.margin, saleValue, travellers)),
    members: f.members, repeat: f.repeat, volumeBefore: f.volumeBefore, memberUsed: f.memberUsed, planUsed: f.planUsed,
  };
}
