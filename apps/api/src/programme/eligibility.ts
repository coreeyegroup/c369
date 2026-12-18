/**
 * Eligibility of a credited booking line (0.24.0, DEC-34, build plan Phase 4), as a pure function: rule eligibility-v1.
 * A credited sale is eligible only when the evidence says so: the booking is confirmed, paid in full (net of refunds
 * and lost chargebacks), travelled (completed or partly performed), past the hold period after the trip ends, with no
 * open chargeback, no compliance hold and an active Member. Anything else is estimated, held or not eligible, with a
 * reason a person can read.
 * basis = the verified retail value the Phase 5 commission plan will read: what was paid and kept, never more than the
 * booking's current value (after amendments and partial cancellations).
 * Must never: read the clock itself (today is passed in), use floating-point money, treat a UI flag as evidence, or
 * make anything payable (that is Phase 6).
 * Consumers: AttributionService (refresh at checkout, on reads and in the sweep), tests.
 */
import type { EligibilityState } from '@c369/contracts';
import { addDays } from '../payments/money';

export interface EligibilityInput {
  selfPurchase: boolean;
  selfPurchaseCounts: boolean;
  bookingStatus: string;
  fulfillment: string;
  endDate: string; // YYYY-MM-DD (India)
  today: string; // YYYY-MM-DD (India)
  holdDays: number;
  value: number; // paise: booking value after amendments
  paid: number; // captured
  refunded: number; // committed refunds
  disputed: number; // lost chargebacks
  openDisputes: number; // chargebacks still open
  holds: string[]; // reasons of open compliance holds on the Member or the booking
  memberActive: boolean;
}

export interface EligibilityResult {
  state: EligibilityState;
  reason: string;
  basis: number;
  eligibleFrom: string | null; // the first day it can be eligible, once paid and travelled
}

export function workOutEligibility(i: EligibilityInput): EligibilityResult {
  const kept = Math.max(0, i.paid - i.refunded - i.disputed);
  const basis = Math.max(0, Math.min(i.value, kept));
  const eligibleFrom = addDays(i.endDate, i.holdDays);
  const out = (state: EligibilityState, reason: string, b = basis): EligibilityResult => ({ state, reason, basis: b, eligibleFrom });

  if (i.selfPurchase && !i.selfPurchaseCounts) return out('not_eligible', 'Your own purchase: recorded, never eligible', 0);
  if (i.bookingStatus === 'cancelled' || i.bookingStatus === 'rejected') return out('not_eligible', 'The booking was cancelled', 0);
  if (i.fulfillment === 'no_show') return out('not_eligible', 'The trip was not travelled (no-show)', 0);
  if (i.value <= 0) return out('not_eligible', 'Nothing of the sale remains after cancellations', 0);
  if (i.holds.length) return out('held', `On hold: ${i.holds[0]}`);
  if (i.openDisputes > 0) return out('held', 'The payment is disputed with the bank');
  if (!i.memberActive) return out('held', 'The Member is suspended or has left the programme');
  if (i.bookingStatus !== 'confirmed') return out('estimated', 'Waiting for the booking to be confirmed');
  if (kept < i.value) return out('estimated', 'Waiting for full payment');
  if (i.fulfillment !== 'completed' && i.fulfillment !== 'partially_performed') return out('estimated', 'Waiting for the trip to be completed');
  if (i.today < eligibleFrom) return out('estimated', `In the hold period until ${eligibleFrom}`);
  return out('eligible', i.fulfillment === 'partially_performed' ? 'Paid, partly travelled and past the hold period' : 'Paid, travelled and past the hold period');
}
