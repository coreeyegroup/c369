/**
 * Booking money rules as pure functions (0.23.0, DEC-33): what is due, what the Customer may pay now, and the
 * cancellation calculation from the policy frozen on the booking. Integer paise only; every result carries its
 * inputs and rule name so a refund can be explained later.
 * Must never: use floating-point money in a stored value, read the clock itself (today is passed in), or refund more
 * than was paid.
 * Consumers: PaymentService, RefundService, tests.
 */
import type { CancellationCalc } from '@c369/contracts';

export interface Totals {
  value: number;
  paid: number;
  refunded: number;
  disputed: number;
}

export const netPaid = (t: Totals) => t.paid - t.refunded - t.disputed;
export const dueOf = (t: Totals) => Math.max(0, t.value - netPaid(t));
export const creditOf = (t: Totals) => Math.max(0, netPaid(t) - t.value);

/** Whole days from an India date to another (both YYYY-MM-DD). */
export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000);
}
export function addDays(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}
/** Today's date in India. */
export const todayIst = (now = new Date()) => new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);

export type PayOption = { option: 'deposit' | 'full' | 'balance'; amount: number; label: string };

/** Deposit, full or balance, with amounts fixed by the server. Empty when nothing is due. */
export function payOptions(t: Totals, p: { depositPercent: number; startDate: string; balanceDueDays: number; today: string }): { options: PayOption[]; deposit: number; balanceDueDate: string | null } {
  const due = dueOf(t);
  const deposit = p.depositPercent > 0 ? Math.ceil((t.value * p.depositPercent) / 100) : 0;
  const balanceDueDate = p.depositPercent > 0 ? addDays(p.startDate, -p.balanceDueDays) : null;
  if (due <= 0) return { options: [], deposit, balanceDueDate };
  if (netPaid(t) > 0) return { options: [{ option: 'balance', amount: due, label: 'Pay the balance' }], deposit, balanceDueDate };
  const depositAllowed = deposit > 0 && deposit < due && balanceDueDate !== null && p.today < balanceDueDate;
  const full: PayOption = { option: 'full', amount: due, label: 'Pay in full' };
  return { options: depositAllowed ? [{ option: 'deposit', amount: deposit, label: `Pay a ${p.depositPercent}% deposit` }, full] : [full], deposit, balanceDueDate };
}

export interface Tier {
  daysBefore: number;
  refundPercent: number;
}

/** The refund percentage for cancelling this many days before departure: the tier with the most days not above it. */
export function tierFor(tiers: Tier[], daysBefore: number): number {
  const sorted = [...tiers].sort((a, b) => b.daysBefore - a.daysBefore);
  return sorted.find((t) => daysBefore >= t.daysBefore)?.refundPercent ?? 0;
}

/**
 * Cancellation of the whole booking (base = its value) or some travellers (base = their share).
 * charge = base − floor(base × refund% / 100); cause operator or supplier: no charge (full refund).
 * capped: the charge is never more than what was paid. The booking's value falls by (base − charge); the refund is
 * what was paid above the new value, never more than was paid.
 */
export function cancellationCalc(p: { tiers: Tier[]; startDate: string; today: string; base: number; totals: Totals; capped: boolean; cause: string; full: boolean }): CancellationCalc {
  const daysBefore = daysBetween(p.today, p.startDate);
  const noFault = p.cause === 'operator' || p.cause === 'supplier';
  const refundPercent = noFault ? 100 : tierFor(p.tiers, daysBefore);
  const paidAvailable = Math.max(0, netPaid(p.totals));
  let charge = p.base - Math.floor((p.base * refundPercent) / 100);
  const chargeCapped = p.capped && charge > paidAvailable;
  if (chargeCapped) charge = paidAvailable;
  const valueReduction = p.base - charge;
  const newValue = p.totals.value - valueReduction;
  const refund = Math.min(paidAvailable, Math.max(0, paidAvailable - newValue));
  return {
    rule: noFault ? 'no-fault-full-refund-v1' : 'policy-tiers-v1', daysBefore, refundPercent, base: p.base, charge, chargeCapped, paidAvailable, refund, valueReduction,
  };
}

type Line = { label: string; quantity: number; unit: number; amount: number };
type Kind = 'adult' | 'child_bed' | 'child_no_bed' | 'infant';

/**
 * A suggested value for some travellers of a booking, from its price lines: each traveller kind's own line, plus an
 * equal share of per-person lines (supplements, add-ons) for paying travellers. Per-booking lines stay with the
 * booking. Staff may give another value with a reason.
 */
/**
 * One cancelled traveller's share of the price. `perPersonExtra` is the per-person add-on change after booking (add-ons
 * added minus removed, per paying traveller), so a later add-on is refunded with the traveller and a removed one is not.
 */
export function travellerShare(lines: Line[], party: Record<Kind, number>, cancelled: Kind[], perPersonExtra = 0): number {
  const perKind: Record<Kind, number> = { adult: 0, child_bed: 0, child_no_bed: 0, infant: 0 };
  let perPerson = 0;
  for (const l of lines) {
    if (/^Adult/.test(l.label)) perKind.adult += l.amount;
    else if (/^Children with a bed/.test(l.label)) perKind.child_bed += l.amount;
    else if (/^Children without a bed/.test(l.label)) perKind.child_no_bed += l.amount;
    else if (/^Infants/.test(l.label)) perKind.infant += l.amount;
    else if (/\(per person\)/.test(l.label)) perPerson += l.amount;
  }
  const paying = party.adult + party.child_bed + party.child_no_bed;
  let share = 0;
  for (const k of cancelled) {
    if (party[k] > 0) share += Math.floor(perKind[k] / party[k]);
    if (k !== 'infant' && paying > 0) share += Math.floor(perPerson / paying) + perPersonExtra;
  }
  return share;
}
