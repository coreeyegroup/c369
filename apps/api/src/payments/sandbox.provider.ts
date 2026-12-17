/**
 * The sandbox payment company (0.23.0, DEC-33). It plays the provider end to end inside our own database
 * (sandbox_txn) so every path can be tried without money: a hosted page on our site (/pay/sandbox/<order>) where a
 * tester picks success, failure or abandon; events signed with HMAC-SHA256 over the raw body (header
 * x-c369-signature) and delivered to the same webhook handler a real provider would call; status queries; idempotent
 * refunds; disputes; and a settlement report with a simulated fee (2% plus 18% GST on the fee).
 * Must never: be marked live, or produce anything that looks like a real receipt (documents say TEST).
 * Consumers: PaymentService (through PAYMENT_PROVIDER), PaymentController (the sandbox page actions).
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Pool } from 'pg';
import type { PaymentProvider, ProviderEvent, ProviderEventType, ProviderOrderStatus, ProviderRefundResult, SettlementRecord } from './provider';

const id = (prefix: string) => `${prefix}_${randomBytes(9).toString('base64url')}`;
export const SANDBOX_SIGNATURE_HEADER = 'x-c369-signature';

export class SandboxProvider implements PaymentProvider {
  readonly name = 'sandbox';
  readonly live = false;
  /** Tests can make refunds answer "pending" or "unknown" to exercise the query-before-retry path. */
  refundMode: 'processed' | 'pending' | 'unknown' | 'failed' = 'processed';

  constructor(private readonly pool: Pool, private readonly secret: string, private readonly publicUrl: string) {}

  sign(raw: string): string {
    return createHmac('sha256', this.secret).update(raw).digest('hex');
  }

  async createOrder(input: { amount: number; currency: 'INR'; receipt: string; expiresAt: Date }): Promise<{ orderId: string; checkoutUrl: string }> {
    const orderId = id('sbx_order');
    await this.pool.query(`INSERT INTO sandbox_txn (id, kind, amount, status, receipt) VALUES ($1, 'order', $2, 'created', $3)`, [orderId, input.amount, input.receipt]);
    return { orderId, checkoutUrl: `${this.publicUrl}/pay/sandbox/${orderId}` };
  }

  async fetchOrder(orderId: string): Promise<ProviderOrderStatus> {
    const { rows } = await this.pool.query(`SELECT * FROM sandbox_txn WHERE id = $1 AND kind = 'order'`, [orderId]);
    const r = rows[0];
    if (!r) return { orderId, status: 'unknown', paymentId: null, amount: 0, currency: 'INR' };
    return { orderId, status: r.status, paymentId: r.payment_id, amount: Number(r.amount), currency: 'INR' };
  }

  async cancelOrder(orderId: string): Promise<void> {
    await this.pool.query(`UPDATE sandbox_txn SET status = 'expired', updated_at = now() WHERE id = $1 AND kind = 'order' AND status = 'created'`, [orderId]);
  }

  /**
   * The tester's choice on the sandbox page. Returns the signed event exactly as a provider would post it, or null
   * when nothing happens (abandon, or an order no longer open). amount lets a test simulate a provider capturing a
   * different amount (it must be flagged, never trusted).
   */
  async simulate(orderId: string, outcome: 'success' | 'failure' | 'abandon', amount?: number): Promise<{ raw: string; signature: string } | null> {
    if (outcome === 'abandon') return null;
    const paid = outcome === 'success';
    const paymentId = id('sbx_pay');
    const { rows } = await this.pool.query(
      `UPDATE sandbox_txn SET status = $2, payment_id = CASE WHEN $2 = 'paid' THEN $3 ELSE payment_id END, settled_on = CASE WHEN $2 = 'paid' THEN (now() AT TIME ZONE 'Asia/Kolkata')::date END, updated_at = now()
        WHERE id = $1 AND kind = 'order' AND status = 'created' RETURNING amount`,
      [orderId, paid ? 'paid' : 'failed', paymentId],
    );
    if (!rows[0]) return null;
    return this.event(paid ? 'payment.captured' : 'payment.failed', { orderId, paymentId: paid ? paymentId : null, amount: amount ?? Number(rows[0].amount) });
  }

  /** A chargeback raised by the cardholder's bank (sandbox page for staff, and tests). */
  async simulateDispute(orderId: string, paymentId: string, amount: number, outcome: 'created' | 'won' | 'lost' = 'created', disputeId = id('sbx_disp')): Promise<{ raw: string; signature: string }> {
    return this.event(`dispute.${outcome}` as ProviderEventType, { orderId, paymentId, disputeId, amount });
  }

  event(type: ProviderEventType, f: { orderId: string; paymentId?: string | null; refundId?: string | null; disputeId?: string | null; amount: number }): { raw: string; signature: string } {
    const e: ProviderEvent = { id: id('evt'), type, orderId: f.orderId, paymentId: f.paymentId ?? null, refundId: f.refundId ?? null, disputeId: f.disputeId ?? null, amount: f.amount, currency: 'INR', createdAt: new Date().toISOString() };
    const raw = JSON.stringify(e);
    return { raw, signature: this.sign(raw) };
  }

  verifyEvent(raw: Buffer, headers: Record<string, string | string[] | undefined>): ProviderEvent | null {
    const sig = headers[SANDBOX_SIGNATURE_HEADER];
    if (typeof sig !== 'string' || !/^[0-9a-f]{64}$/.test(sig)) return null;
    const want = Buffer.from(this.sign(raw.toString('utf8')), 'hex');
    if (!timingSafeEqual(want, Buffer.from(sig, 'hex'))) return null;
    try {
      const e = JSON.parse(raw.toString('utf8')) as ProviderEvent;
      return typeof e.id === 'string' && typeof e.type === 'string' && typeof e.orderId === 'string' && Number.isSafeInteger(e.amount) ? e : null;
    } catch {
      return null;
    }
  }

  async refund(input: { paymentId: string; amount: number; idempotencyKey: string }): Promise<ProviderRefundResult> {
    const existing = await this.fetchRefund(input.idempotencyKey);
    if (existing.status !== 'unknown') return existing;
    if (this.refundMode === 'unknown') return { refundId: null, status: 'unknown', error: 'sandbox: no answer (timeout)' };
    const order = await this.pool.query(`SELECT id, amount FROM sandbox_txn WHERE payment_id = $1 AND status = 'paid'`, [input.paymentId]);
    if (!order.rows[0]) return { refundId: null, status: 'failed', error: 'sandbox: payment not found' };
    const done = await this.pool.query(`SELECT coalesce(sum(amount), 0)::bigint AS n FROM sandbox_txn WHERE kind = 'refund' AND order_id = $1 AND status IN ('processed', 'pending')`, [order.rows[0].id]);
    if (Number(done.rows[0].n) + input.amount > Number(order.rows[0].amount)) return { refundId: null, status: 'failed', error: 'sandbox: refund above the amount paid' };
    const status = this.refundMode === 'failed' ? 'failed' : this.refundMode;
    await this.pool.query(
      `INSERT INTO sandbox_txn (id, kind, order_id, amount, status, receipt, settled_on) VALUES ($1, 'refund', $2, $3, $4, $5, (now() AT TIME ZONE 'Asia/Kolkata')::date)`,
      [`sbx_rfnd_${input.idempotencyKey}`, order.rows[0].id, input.amount, status, input.idempotencyKey],
    );
    return { refundId: `sbx_rfnd_${input.idempotencyKey}`, status, error: status === 'failed' ? 'sandbox: refund declined' : undefined };
  }

  async fetchRefund(idempotencyKey: string): Promise<ProviderRefundResult> {
    const { rows } = await this.pool.query(`SELECT id, status FROM sandbox_txn WHERE id = $1`, [`sbx_rfnd_${idempotencyKey}`]);
    return rows[0] ? { refundId: rows[0].id, status: rows[0].status } : { refundId: null, status: 'unknown' };
  }

  /** Makes pending sandbox refunds processed (the bank finished). */
  async settlePendingRefunds(): Promise<void> {
    await this.pool.query(`UPDATE sandbox_txn SET status = 'processed', updated_at = now() WHERE kind = 'refund' AND status = 'pending'`);
  }

  async settlements(from: string, to: string): Promise<SettlementRecord[]> {
    const { rows } = await this.pool.query(
      `SELECT t.kind, t.id, t.amount, t.payment_id, o.payment_id AS order_payment, to_char(t.settled_on, 'YYYY-MM-DD') AS settled_on
         FROM sandbox_txn t LEFT JOIN sandbox_txn o ON o.id = t.order_id
        WHERE t.settled_on BETWEEN $1::date AND $2::date AND ((t.kind = 'order' AND t.status = 'paid') OR (t.kind = 'refund' AND t.status = 'processed'))
        ORDER BY t.created_at`,
      [from, to],
    );
    return rows.map((r) => {
      const amount = Number(r.amount);
      const fee = r.kind === 'order' ? Math.round(amount * 0.02) : 0;
      return {
        settlementId: `sbx_setl_${r.settled_on.replaceAll('-', '')}`, kind: r.kind === 'order' ? 'payment' : 'refund', paymentId: r.kind === 'order' ? r.payment_id : r.order_payment,
        refundId: r.kind === 'refund' ? r.id : '', amount, fee, tax: Math.round(fee * 0.18), settledOn: r.settled_on,
      } satisfies SettlementRecord;
    });
  }
}
