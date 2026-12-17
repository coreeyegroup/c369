/**
 * The payment provider adapter (0.23.0, DEC-33). PaymentService and RefundService only know this interface, so a
 * payment company (Razorpay, Cashfree, PayU, Stripe…) is one new class, not a rewrite. Only the sandbox exists today.
 * Shape follows what leading providers share: a server-created order with the amount fixed on the server, a hosted
 * page, events signed over the raw body with an id to process once, a status query for unknown results, idempotent
 * refunds, and a settlement report for reconciliation.
 * Must never: hold card or bank numbers, decide booking state, or be given live credentials without the owner's
 * approval (AGENTS.md §4 rule 7).
 * Consumers: PaymentService, RefundService, ReconcileService, AppModule.
 */
export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

export type ProviderEventType = 'payment.captured' | 'payment.failed' | 'refund.processed' | 'refund.failed' | 'dispute.created' | 'dispute.won' | 'dispute.lost';

export interface ProviderEvent {
  id: string;
  type: ProviderEventType;
  orderId: string;
  paymentId: string | null;
  refundId: string | null;
  disputeId: string | null;
  amount: number;
  currency: string;
  createdAt: string;
}

export interface ProviderOrderStatus {
  orderId: string;
  status: 'created' | 'paid' | 'failed' | 'expired' | 'unknown';
  paymentId: string | null;
  amount: number;
  currency: string;
}

export interface ProviderRefundResult {
  refundId: string | null;
  status: 'processed' | 'pending' | 'failed' | 'unknown';
  error?: string;
}

export interface SettlementRecord {
  settlementId: string;
  kind: 'payment' | 'refund' | 'dispute';
  paymentId: string;
  refundId: string;
  amount: number;
  fee: number;
  tax: number;
  settledOn: string;
}

export interface PaymentProvider {
  /** Stored on every payment row ("sandbox"). */
  readonly name: string;
  /** True only for a provider that moves real money. No such adapter exists in this release. */
  readonly live: boolean;
  /** Creates an order for exactly this amount; the Customer pays it on the returned page. */
  createOrder(input: { amount: number; currency: 'INR'; receipt: string; expiresAt: Date; returnUrl: string }): Promise<{ orderId: string; checkoutUrl: string }>;
  /** Asks the provider what happened (used when a result is unknown, before any retry). */
  fetchOrder(orderId: string): Promise<ProviderOrderStatus>;
  /** Best effort: stop an order from being paid (a new payment replaces it). */
  cancelOrder(orderId: string): Promise<void>;
  /** Checks the signature over the raw body; null when it does not match. */
  verifyEvent(raw: Buffer, headers: Record<string, string | string[] | undefined>): ProviderEvent | null;
  /** Refunds once per idempotency key (our refund id); a repeat returns the first result. */
  refund(input: { paymentId: string; amount: number; idempotencyKey: string }): Promise<ProviderRefundResult>;
  /** What became of a refund sent with this key. */
  fetchRefund(idempotencyKey: string): Promise<ProviderRefundResult>;
  /** Settled payments, refunds and disputes between two dates (inclusive, India dates). */
  settlements(from: string, to: string): Promise<SettlementRecord[]>;
}
