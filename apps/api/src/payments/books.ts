/**
 * Shared reads for booking money (0.23.0, DEC-33): the totals every payment, refund and screen uses, and what can
 * still be refunded from each payment. One SQL definition, so the desk, the Customer page and the refund checks
 * never disagree.
 * Must never: count a payment that is not captured, or forget refunds already approved (they are committed money).
 * Consumers: PaymentService, RefundService, DocumentService, AftercareService, booking extras.
 */
import type { Pool, PoolClient } from 'pg';
import type { Totals } from './money';

/** Refunds in these states are money already promised back. */
export const COMMITTED_REFUND = `('approved', 'processing', 'succeeded')`;

/** The four totals of booking b, as columns. */
export const TOTALS = `b.total + coalesce((SELECT sum(price_delta) FROM booking_amendment WHERE booking_id = b.id), 0) AS value,
            coalesce((SELECT sum(captured_amount) FROM payment WHERE booking_id = b.id AND status = 'captured'), 0) AS paid,
            coalesce((SELECT sum(amount) FROM refund WHERE booking_id = b.id AND status IN ${COMMITTED_REFUND}), 0) AS refunded,
            coalesce((SELECT sum(amount) FROM payment_dispute WHERE booking_id = b.id AND status = 'lost'), 0) AS disputed`;

export async function totalsOf(q: Pool | PoolClient, bookingId: string): Promise<Totals> {
  const { rows } = await q.query(`SELECT ${TOTALS} FROM booking b WHERE b.id = $1`, [bookingId]);
  const r = rows[0];
  return { value: Number(r?.value ?? 0), paid: Number(r?.paid ?? 0), refunded: Number(r?.refunded ?? 0), disputed: Number(r?.disputed ?? 0) };
}

/** Captured payments of a booking with what each can still give back, newest first. */
export async function refundable(q: Pool | PoolClient, bookingId: string): Promise<{ id: string; method: string; provider: string; providerPaymentId: string | null; available: number }[]> {
  const { rows } = await q.query(
    `SELECT p.id, p.method, p.provider, p.provider_payment_id,
            p.captured_amount - coalesce((SELECT sum(amount) FROM refund r WHERE r.payment_id = p.id AND r.status IN ${COMMITTED_REFUND}), 0)
                              - coalesce((SELECT sum(amount) FROM payment_dispute d WHERE d.payment_id = p.id AND d.status = 'lost'), 0) AS available
       FROM payment p WHERE p.booking_id = $1 AND p.status = 'captured' ORDER BY p.captured_at DESC NULLS LAST, p.created_at DESC`,
    [bookingId],
  );
  return rows.map((r) => ({ id: r.id, method: r.method, provider: r.provider, providerPaymentId: r.provider_payment_id, available: Math.max(0, Number(r.available)) }));
}

/** Splits an amount over payments, newest first. Throws when they cannot cover it. */
export function allocate(payments: { id: string; available: number }[], amount: number): { paymentId: string; amount: number }[] {
  const out: { paymentId: string; amount: number }[] = [];
  let left = amount;
  for (const p of payments) {
    if (left <= 0) break;
    const take = Math.min(left, p.available);
    if (take > 0) out.push({ paymentId: p.id, amount: take });
    left -= take;
  }
  if (left > 0) throw new Error(`refund of ${amount} paise is more than the ${amount - left} paise that can be refunded`);
  return out;
}

/** Writes one amendment row (append-only) in the caller's transaction. */
export async function amend(c: PoolClient, bookingId: string, kind: string, reason: string, actor: string | null, details: Record<string, unknown> = {}, priceDelta = 0): Promise<void> {
  await c.query('INSERT INTO booking_amendment (booking_id, kind, details, price_delta, actor_id, reason) VALUES ($1, $2, $3, $4, $5, $6)', [bookingId, kind, JSON.stringify(details), priceDelta, actor, reason]);
}

export const inr = (p: number) => `${p < 0 ? '-' : ''}₹${(Math.abs(p) / 100).toLocaleString('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
