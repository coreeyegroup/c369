-- 0017_payments_aftercare: Phase 3 "payment, fulfillment and aftercare" (owner, 17 Dec 2026: "now proceed to next build,
-- build everything in detail"; DEC-33).
-- Why: Customers pay online (deposit, full or balance) through a swappable provider adapter, staff record offline
--      payments that a second person verifies, confirmed bookings can be amended, cancelled in full or for some
--      travellers, refunded with approvals, documented (receipt, invoice, voucher, credit note), delivered with
--      supplier records and completion evidence, and reconciled against the provider's settlement records.
-- Must never: let a payment state change a supplier-confirmation state (they are separate columns), let a late or
--      duplicated provider event revive a cancelled booking or count twice, edit or delete provider evidence, let a
--      person approve their own refund or verify their own payment, or store card or bank account numbers.
-- Money is integer paise. Additive only: new tables, new nullable or defaulted columns, new permissions and settings;
--      0.22.0 keeps running on this schema (it never reads the new columns, and booking.status keeps its values).

-- 1. Permissions. payments.record: record and verify offline payments, run reconciliation, close disputes.
--    Approvers read the bookings and payments they decide on (reads only; separation of duties unchanged).
INSERT INTO permission (code, module, label, phase) VALUES
  ('payments.record', 'Payments and refunds', 'Record and verify offline payments, reconcile, close disputes', 3)
ON CONFLICT (code) DO NOTHING;

INSERT INTO permission_set_grant (version_id, permission_code)
SELECT v.id, x.code
  FROM permission_set s JOIN permission_set_version v ON v.set_id = s.id AND v.status = 'published'
  JOIN (VALUES ('finance_preparer', 'payments.record'), ('finance_preparer', 'suppliers.read'),
               ('booking_operator', 'payments.read'), ('independent_approver', 'bookings.read'), ('independent_approver', 'payments.read'), ('supplier_operator', 'payments.read'),
               ('developer', 'payments.read'), ('developer', 'payments.record'), ('developer', 'suppliers.read'), ('developer', 'suppliers.update'),
               ('developer', 'refunds.request')) AS x (role_code, code) ON x.role_code = s.role_code
ON CONFLICT DO NOTHING;

-- 2. Bookings: delivery state apart from confirmation and payment; how the booking was made.
ALTER TABLE booking ADD COLUMN fulfillment text NOT NULL DEFAULT 'not_started'
  CHECK (fulfillment IN ('not_started', 'completed', 'partially_performed', 'no_show'));
ALTER TABLE booking ADD COLUMN channel text NOT NULL DEFAULT 'online' CHECK (channel IN ('online', 'phone'));
ALTER TABLE booking ADD COLUMN created_by_staff uuid REFERENCES app_user (id);
ALTER TABLE booking_traveller ADD COLUMN status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled', 'substituted', 'no_show'));
ALTER TABLE booking_traveller ADD COLUMN changed_at timestamptz;
ALTER TABLE waitlist_entry ADD COLUMN offered_at timestamptz;
ALTER TABLE waitlist_entry ADD COLUMN offer_expires_at timestamptz;

-- 3. Payments. One row per collection attempt (online) or per recorded offline payment.
CREATE TABLE payment (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id          uuid NOT NULL REFERENCES booking (id),
  purpose             text NOT NULL CHECK (purpose IN ('deposit', 'full', 'balance')),
  method              text NOT NULL CHECK (method IN ('online', 'bank_transfer', 'upi', 'cash', 'cheque')),
  amount              bigint NOT NULL CHECK (amount > 0),          -- expected amount (server computed)
  captured_amount     bigint CHECK (captured_amount > 0),          -- what the provider says was captured
  currency            text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  provider            text NOT NULL,                               -- 'sandbox', later a real adapter; 'offline'
  provider_order_id   text,
  provider_payment_id text,
  status              text NOT NULL CHECK (status IN ('created', 'captured', 'failed', 'expired', 'unverified', 'rejected')),
  review              text,                                        -- why a person must look (late capture, mismatch…)
  reviewed_by         uuid REFERENCES app_user (id),
  reviewed_at         timestamptz,
  evidence_ref        text,                                        -- offline: bank or UPI reference, never an account number
  note                text,
  created_by          uuid REFERENCES app_user (id),               -- NULL: the Customer
  verified_by         uuid REFERENCES app_user (id),
  expires_at          timestamptz,
  captured_at         timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_order_id),
  CHECK (verified_by IS NULL OR created_by IS NULL OR verified_by <> created_by)   -- nobody verifies their own
);
CREATE UNIQUE INDEX payment_one_open_ux ON payment (booking_id) WHERE status = 'created';
CREATE INDEX payment_booking_ix ON payment (booking_id, created_at);
CREATE INDEX payment_review_ix ON payment (created_at) WHERE review IS NOT NULL AND reviewed_at IS NULL;

-- Every provider event as received: the signed evidence. A valid event is stored once (provider, event_id); an event
-- whose signature fails is kept with event_id NULL, so a forged id can never block the real event.
CREATE TABLE payment_event (
  id                bigserial PRIMARY KEY,
  provider          text NOT NULL,
  event_id          text,
  event_type        text NOT NULL,
  provider_order_id text,
  payload           jsonb NOT NULL,
  signature         text,
  signature_ok      boolean NOT NULL,
  source            text NOT NULL CHECK (source IN ('webhook', 'query', 'return')),
  outcome           text NOT NULL,
  received_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, event_id)
);
CREATE TRIGGER payment_event_append_only BEFORE UPDATE OR DELETE ON payment_event FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
CREATE TRIGGER payment_event_no_truncate BEFORE TRUNCATE ON payment_event FOR EACH STATEMENT EXECUTE FUNCTION forbid_update_delete();

-- 4. Cancellations of confirmed bookings (full, or some travellers): requested by the Customer or the desk, decided
--    by another person with bookings.cancel.approve (and refunds.approve for the refund it releases).
CREATE TABLE cancellation_request (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id       uuid NOT NULL REFERENCES booking (id),
  scope            text NOT NULL CHECK (scope IN ('full', 'travellers')),
  positions        integer[] NOT NULL DEFAULT '{}',
  rooms_released   integer NOT NULL DEFAULT 0 CHECK (rooms_released >= 0),
  share_value      bigint CHECK (share_value >= 0),               -- travellers: value of the cancelled part
  cause            text NOT NULL CHECK (cause IN ('customer', 'operator', 'supplier', 'force_majeure')),
  reason           text NOT NULL,
  requested_by     uuid REFERENCES app_user (id),                 -- NULL: the Customer (guest)
  requested_via    text NOT NULL CHECK (requested_via IN ('customer', 'staff')),
  calc             jsonb NOT NULL,                                -- estimate when asked (inputs, rule, result)
  refund_estimate  bigint NOT NULL CHECK (refund_estimate >= 0),
  override_refund  bigint CHECK (override_refund >= 0),
  override_reason  text,
  status           text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'rejected', 'withdrawn')),
  decided_by       uuid REFERENCES app_user (id),
  decided_at       timestamptz,
  decision_note    text,
  final_calc       jsonb,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (decided_by IS NULL OR requested_by IS NULL OR decided_by <> requested_by),
  CHECK ((override_refund IS NULL) = (override_reason IS NULL))
);
CREATE UNIQUE INDEX cancellation_open_ux ON cancellation_request (booking_id) WHERE status = 'requested';

-- 5. Refunds: one row per payment refunded. Approval apart from the request; the provider call is idempotent
--    (the refund id is the provider idempotency key) and an unknown result is queried before any retry.
CREATE TABLE refund (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id         uuid NOT NULL REFERENCES booking (id),
  payment_id         uuid NOT NULL REFERENCES payment (id),
  cancellation_id    uuid REFERENCES cancellation_request (id),
  kind               text NOT NULL CHECK (kind IN ('cancellation', 'partial_cancellation', 'not_available', 'late_capture', 'overpayment', 'amendment', 'goodwill')),
  amount             bigint NOT NULL CHECK (amount > 0),
  reason             text NOT NULL,
  calc               jsonb NOT NULL DEFAULT '{}',
  status             text NOT NULL CHECK (status IN ('requested', 'approved', 'rejected', 'processing', 'succeeded', 'failed')),
  requested_by       uuid REFERENCES app_user (id),               -- NULL: the system
  approved_by        uuid REFERENCES app_user (id),
  decided_at         timestamptz,
  decision_note      text,
  provider           text NOT NULL,
  provider_refund_id text,
  offline_ref        text,
  attempts           integer NOT NULL DEFAULT 0,
  next_attempt_at    timestamptz,
  last_error         text,
  completed_at       timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (approved_by IS NULL OR requested_by IS NULL OR approved_by <> requested_by)
);
CREATE INDEX refund_booking_ix ON refund (booking_id, created_at);
CREATE INDEX refund_work_ix ON refund (next_attempt_at) WHERE status IN ('approved', 'processing');

-- 6. Chargebacks and disputes, apart from refunds.
CREATE TABLE payment_dispute (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id          uuid NOT NULL REFERENCES payment (id),
  booking_id          uuid NOT NULL REFERENCES booking (id),
  provider_dispute_id text NOT NULL UNIQUE,
  amount              bigint NOT NULL CHECK (amount > 0),
  reason              text NOT NULL DEFAULT '',
  status              text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'won', 'lost')),
  opened_at           timestamptz NOT NULL DEFAULT now(),
  closed_at           timestamptz,
  closed_by           uuid REFERENCES app_user (id),
  note                text
);

-- 7. Documents with frozen content: receipts (per payment), invoice (at confirmation), voucher (confirmed and paid),
--    credit notes (value reduced by a cancellation). Numbers per series and Indian financial year.
CREATE SEQUENCE doc_receipt_seq;
CREATE SEQUENCE doc_invoice_seq;
CREATE SEQUENCE doc_voucher_seq;
CREATE SEQUENCE doc_credit_seq;
CREATE TABLE booking_document (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id    uuid NOT NULL REFERENCES booking (id),
  kind          text NOT NULL CHECK (kind IN ('receipt', 'invoice', 'voucher', 'credit_note')),
  number        text NOT NULL UNIQUE,
  payment_id    uuid REFERENCES payment (id),
  cancellation_id uuid REFERENCES cancellation_request (id),
  amount        bigint NOT NULL DEFAULT 0,
  content       jsonb NOT NULL,
  status        text NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'superseded')),
  issued_by     uuid REFERENCES app_user (id),
  issued_at     timestamptz NOT NULL DEFAULT now(),
  superseded_at timestamptz
);
CREATE UNIQUE INDEX booking_document_receipt_ux ON booking_document (payment_id) WHERE kind = 'receipt';
CREATE UNIQUE INDEX booking_document_credit_ux ON booking_document (cancellation_id) WHERE kind = 'credit_note';
CREATE UNIQUE INDEX booking_document_live_ux ON booking_document (booking_id, kind) WHERE kind IN ('invoice', 'voucher') AND status = 'issued';

-- 8. Amendments and delivery: every change after confirmation, with its price effect. Append-only.
CREATE TABLE booking_amendment (
  id           bigserial PRIMARY KEY,
  booking_id   uuid NOT NULL REFERENCES booking (id),
  kind         text NOT NULL CHECK (kind IN ('substitution', 'addon_added', 'addon_removed', 'itinerary_change', 'travellers_cancelled',
                                             'booking_cancelled', 'completed', 'partially_performed', 'no_show', 'supplier_update')),
  details      jsonb NOT NULL DEFAULT '{}',
  price_delta  bigint NOT NULL DEFAULT 0,
  actor_id     uuid REFERENCES app_user (id),
  reason       text NOT NULL,
  at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX booking_amendment_booking_ix ON booking_amendment (booking_id, id);
CREATE TRIGGER booking_amendment_append_only BEFORE UPDATE OR DELETE ON booking_amendment FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
CREATE TRIGGER booking_amendment_no_truncate BEFORE TRUNCATE ON booking_amendment FOR EACH STATEMENT EXECUTE FUNCTION forbid_update_delete();

-- 9. Suppliers, their confirmations per booking, and recoveries after cancellations.
CREATE TABLE supplier (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL UNIQUE CHECK (length(name) BETWEEN 2 AND 160),
  kind          text NOT NULL CHECK (kind IN ('hotel', 'transport', 'dmc', 'activity', 'guide', 'airline', 'other')),
  contact_name  text NOT NULL DEFAULT '',
  email         text NOT NULL DEFAULT '',
  phone         text NOT NULL DEFAULT '',
  gstin         text NOT NULL DEFAULT '',
  address       text NOT NULL DEFAULT '',
  notes         text NOT NULL DEFAULT '',
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_by    uuid REFERENCES app_user (id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE booking_supplier (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id       uuid NOT NULL REFERENCES booking (id),
  supplier_id      uuid NOT NULL REFERENCES supplier (id),
  service          text NOT NULL CHECK (length(service) BETWEEN 2 AND 160),
  status           text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'confirmed', 'declined', 'cancelled')),
  confirmation_ref text NOT NULL DEFAULT '',
  note             text NOT NULL DEFAULT '',
  updated_by       uuid REFERENCES app_user (id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, supplier_id, service)
);
CREATE TABLE supplier_recovery (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id       uuid NOT NULL REFERENCES booking (id),
  supplier_id      uuid NOT NULL REFERENCES supplier (id),
  cancellation_id  uuid REFERENCES cancellation_request (id),
  expected         bigint NOT NULL CHECK (expected >= 0),
  recovered        bigint NOT NULL DEFAULT 0 CHECK (recovered >= 0),
  status           text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'recovered', 'written_off')),
  note             text NOT NULL DEFAULT '',
  created_by       uuid REFERENCES app_user (id),
  updated_by       uuid REFERENCES app_user (id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

-- 10. Reconciliation: the provider's settlement lines as imported, matched to our payments and refunds.
CREATE TABLE settlement_line (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider            text NOT NULL,
  settlement_id       text NOT NULL,
  kind                text NOT NULL CHECK (kind IN ('payment', 'refund', 'dispute')),
  provider_payment_id text NOT NULL,
  provider_refund_id  text NOT NULL DEFAULT '',
  amount              bigint NOT NULL,
  fee                 bigint NOT NULL DEFAULT 0,
  tax                 bigint NOT NULL DEFAULT 0,
  settled_on          date NOT NULL,
  match_status        text NOT NULL CHECK (match_status IN ('matched', 'mismatch', 'unknown')),
  payment_id          uuid REFERENCES payment (id),
  refund_id           uuid REFERENCES refund (id),
  note                text NOT NULL DEFAULT '',
  imported_at         timestamptz NOT NULL DEFAULT now(),
  imported_by         uuid REFERENCES app_user (id),
  UNIQUE (provider, settlement_id, kind, provider_payment_id, provider_refund_id)
);
CREATE TABLE reconciliation_run (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider   text NOT NULL,
  from_date  date NOT NULL,
  to_date    date NOT NULL,
  counts     jsonb NOT NULL,
  run_by     uuid REFERENCES app_user (id),
  at         timestamptz NOT NULL DEFAULT now()
);

-- 11. The sandbox provider's own books (it plays the payment company in tests and trials; no money exists here).
CREATE TABLE sandbox_txn (
  id           text PRIMARY KEY,                    -- sbx_order_…, sbx_pay_…, sbx_rfnd_…
  kind         text NOT NULL CHECK (kind IN ('order', 'refund')),
  order_id     text,                                 -- refund: the order it belongs to
  payment_id   text UNIQUE,                          -- order: the payment id once paid
  amount       bigint NOT NULL CHECK (amount > 0),
  status       text NOT NULL,                        -- order: created, paid, failed, expired; refund: processed, failed
  receipt      text NOT NULL DEFAULT '',
  settled_on   date,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- 12. Notifications: SMS rows and waitlist messages (no booking) use the same outbox.
ALTER TABLE notification ADD COLUMN waitlist_id uuid REFERENCES waitlist_entry (id);

-- 13. Booking options for Phase 3, each a setting (changed with system.settings.configure, audited).
INSERT INTO booking_setting (key, value) VALUES
  ('online_payments', 'true'),
  ('pay_before_confirmation', 'false'),
  ('deposit_percent', '25'),
  ('balance_due_days', '30'),
  ('payment_minutes', '30'),
  ('voucher_needs_full_payment', 'true'),
  ('cancellation_charge_capped', 'true'),
  ('waitlist_auto_offer', 'true'),
  ('waitlist_offer_hours', '24'),
  ('customer_sms', 'true'),
  ('stale_confirmation_hours', '48'),
  ('balance_reminder_days', '7')
ON CONFLICT (key) DO NOTHING;
