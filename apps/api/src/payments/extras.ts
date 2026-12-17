/**
 * Phase 3 parts of a booking view (0.23.0, DEC-33): money, payments, refunds, documents, the open or last
 * cancellation, amendments, traveller states, delivery and (staff only) supplier records.
 * Must never: show supplier records, internal review notes or who did what to the Customer; staff=false strips them.
 * Consumers: BookingService.load.
 */
import type { Pool } from 'pg';
import type { Booking } from '@c369/contracts';
import type { Config } from '../config';
import { moneyOf } from './payment.service';

type Extras = Pick<Booking, 'fulfillment' | 'channel' | 'travellerStatus' | 'money' | 'payments' | 'refunds' | 'documents' | 'cancellation' | 'amendments' | 'suppliers'>;

export async function bookingExtras(pool: Pool, cfg: Config, bookingId: string, staff: boolean): Promise<Extras> {
  const [b, tr, pay, ref, docs, can, am, sup, money] = await Promise.all([
    pool.query('SELECT fulfillment, channel FROM booking WHERE id = $1', [bookingId]),
    pool.query('SELECT status FROM booking_traveller WHERE booking_id = $1 ORDER BY position', [bookingId]),
    pool.query(`SELECT * FROM payment WHERE booking_id = $1 AND (status <> 'created' OR $2) ORDER BY created_at`, [bookingId, staff]),
    pool.query('SELECT * FROM refund WHERE booking_id = $1 ORDER BY created_at', [bookingId]),
    pool.query(`SELECT * FROM booking_document WHERE booking_id = $1 AND (status = 'issued' OR $2) ORDER BY issued_at, number`, [bookingId, staff]),
    pool.query(`SELECT * FROM cancellation_request WHERE booking_id = $1 ORDER BY created_at DESC LIMIT 1`, [bookingId]),
    pool.query('SELECT kind, details, price_delta, reason, at FROM booking_amendment WHERE booking_id = $1 ORDER BY id', [bookingId]),
    staff ? pool.query('SELECT bs.*, s.name FROM booking_supplier bs JOIN supplier s ON s.id = bs.supplier_id WHERE bs.booking_id = $1 ORDER BY bs.created_at', [bookingId]) : Promise.resolve({ rows: [] as Record<string, any>[] }),
    moneyOf(pool, bookingId, cfg),
  ]);
  const c = can.rows[0];
  return {
    fulfillment: b.rows[0]?.fulfillment ?? 'not_started',
    channel: b.rows[0]?.channel ?? 'online',
    travellerStatus: tr.rows.map((t) => t.status),
    money,
    payments: pay.rows.map((p) => ({
      id: p.id, purpose: p.purpose, method: p.method, amount: Number(p.amount), capturedAmount: p.captured_amount === null ? null : Number(p.captured_amount), status: p.status, provider: p.provider,
      providerPaymentId: staff ? p.provider_payment_id : null, evidenceRef: staff ? p.evidence_ref : null, review: staff ? p.review : null, reviewed: Boolean(p.reviewed_at),
      createdAt: p.created_at.toISOString(), capturedAt: p.captured_at?.toISOString() ?? null, createdBy: staff ? p.created_by : null,
    })),
    refunds: ref.rows.map((r) => ({
      id: r.id, paymentId: r.payment_id, kind: r.kind, amount: Number(r.amount), reason: staff ? r.reason : '', status: r.status, calc: staff ? r.calc : {},
      requestedBy: staff ? r.requested_by : null, approvedBy: staff ? r.approved_by : null, provider: r.provider, providerRefundId: staff ? r.provider_refund_id : null,
      offlineRef: r.offline_ref, lastError: staff ? r.last_error : null, createdAt: r.created_at.toISOString(), completedAt: r.completed_at?.toISOString() ?? null,
    })),
    documents: docs.rows.map((d) => ({ id: d.id, kind: d.kind, number: d.number, amount: Number(d.amount), status: d.status, issuedAt: d.issued_at.toISOString() })),
    cancellation: c
      ? {
          id: c.id, scope: c.scope, positions: c.positions, cause: c.cause, reason: c.reason, status: c.status, requestedVia: c.requested_via, requestedBy: staff ? c.requested_by : null,
          calc: c.final_calc ?? c.calc, refundEstimate: Number(c.refund_estimate), overrideRefund: c.override_refund === null ? null : Number(c.override_refund), overrideReason: c.override_reason,
          decisionNote: c.decision_note, createdAt: c.created_at.toISOString(), decidedAt: c.decided_at?.toISOString() ?? null,
        }
      : null,
    amendments: am.rows.map((a) => ({ kind: a.kind, details: staff ? a.details : { change: a.details?.change, positions: a.details?.positions }, priceDelta: Number(a.price_delta), reason: staff ? a.reason : '', at: a.at.toISOString() })),
    suppliers: sup.rows.map((s) => ({ id: s.id, supplierId: s.supplier_id, supplierName: s.name, service: s.service, status: s.status, confirmationRef: s.confirmation_ref, note: s.note, updatedAt: s.updated_at.toISOString() })),
  };
}
