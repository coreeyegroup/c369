/**
 * PAYMENT_PROVIDER=off (0.23.0, DEC-33): no online payment. Customers are told the team sends bank transfer
 * details; staff record offline payments that a second person verifies. Every call that would move money refuses.
 * Must never: accept an event or create an order.
 * Consumers: AppModule.
 */
import { ServiceUnavailableException } from '@nestjs/common';
import type { PaymentProvider } from './provider';

const closed = () => {
  throw new ServiceUnavailableException('Online payment is not open on this server.');
};

export const offProvider: PaymentProvider = {
  name: 'off',
  live: false,
  createOrder: async () => closed(),
  fetchOrder: async (orderId) => ({ orderId, status: 'unknown', paymentId: null, amount: 0, currency: 'INR' }),
  cancelOrder: async () => undefined,
  verifyEvent: () => null,
  refund: async () => ({ refundId: null, status: 'failed', error: 'online payment is off on this server' }),
  fetchRefund: async () => ({ refundId: null, status: 'unknown' }),
  settlements: async () => [],
};
