-- 0021_finance_payouts: Phase 6 "Reconcile finance and prove operational recovery" (owner, 2 Jan 2027: "proceed to phase 6";
-- DEC-40).
-- Why: every rupee that moves is written once in a double-entry ledger that points at its evidence; what Members and
--      Freelancers are owed is paid in batches that one person prepares, another approves and a third releases; the
--      bank's statement, not the payment company's answer, settles a payout; a finished month is closed by two people;
--      background jobs, backups and differences are watched.
-- Must never: hold an unbalanced journal, change or delete one, write into a closed month, pay the same earning twice, let
--      one person prepare, approve and release, store a bank account number in the clear, or have a source for enrolment,
--      recruitment, headcount or placement (the list of sources below is closed).
--      Test money and real money never share a batch or a balance: every row says which it is.
-- Additive only: new tables, grants, settings and a few optional columns; 0.28.0 runs unchanged on this schema.

-- 1. Access: who closes a finance month, and who may open a full bank account number while checking it.
INSERT INTO permission_set_grant (version_id, permission_code)
SELECT v.id, x.code
  FROM permission_set s JOIN permission_set_version v ON v.set_id = s.id AND v.status = 'published'
  JOIN (VALUES ('independent_approver', 'ledger.period.close'), ('owner', 'ledger.period.close'), ('compliance', 'members.bank.reveal')) AS x (role_code, code) ON x.role_code = s.role_code
ON CONFLICT DO NOTHING;

-- 2. Options, each a setting. Collecting bank details waits for the privacy notice; no tax rate is assumed.
CREATE TABLE finance_setting (
  key         text PRIMARY KEY,
  value       jsonb NOT NULL,
  updated_by  uuid REFERENCES app_user (id),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
INSERT INTO finance_setting (key, value) VALUES
  ('bank_details_collection', 'false'),
  ('payout_needs_kyc', 'true'),
  ('payout_min_paise', '10000'),
  ('bank_change_wait_days', '3'),
  ('withholding_member_bps', 'null'),        -- null: not decided by the CA yet
  ('withholding_freelancer_bps', 'null'),
  ('alert_email', '""'),
  ('backup_max_age_hours', '36');

-- Work offered only to try the system: its fee is test money.
ALTER TABLE work_assignment ADD COLUMN test boolean NOT NULL DEFAULT false;

-- 3. The ledger.
CREATE TABLE ledger_account (
  code   text PRIMARY KEY,
  no     integer NOT NULL UNIQUE,
  name   text NOT NULL,
  kind   text NOT NULL CHECK (kind IN ('asset', 'liability', 'income', 'expense')),
  manual boolean NOT NULL                         -- may a person's journal use it? Control accounts move only from evidence.
);
INSERT INTO ledger_account (code, no, name, kind, manual) VALUES
  ('bank',               1000, 'Bank', 'asset', true),
  ('provider_clearing',  1010, 'With the payment company, not yet settled', 'asset', true),
  ('payout_clearing',    1020, 'Payouts sent, not yet on the bank statement', 'asset', false),
  ('member_recovery',    1100, 'To recover from Members', 'asset', false),
  ('gst_on_fees',        1110, 'GST paid on payment fees', 'asset', true),
  ('customer_receipts',  2000, 'Received from customers', 'liability', true),
  ('member_payable',     2100, 'Owed to Members', 'liability', false),
  ('freelancer_payable', 2110, 'Owed to Freelancers', 'liability', false),
  ('tax_withheld',       2200, 'Tax withheld, to deposit', 'liability', true),
  ('supplier_payable',   2300, 'Owed to suppliers', 'liability', false),
  ('sales',              4000, 'Tour sales', 'income', true),
  ('other_income',       4900, 'Other income', 'income', true),
  ('commission',         5000, 'Member commissions', 'expense', false),
  ('work_fees',          5100, 'Freelancer work fees', 'expense', false),
  ('supplier_cost',      5200, 'Supplier costs', 'expense', true),
  ('payment_fees',       5300, 'Payment company fees', 'expense', true),
  ('other_expense',      5900, 'Other costs', 'expense', true);

-- Closing a finance month: one person asks with the checks as they stood, another closes.
CREATE TABLE ledger_period (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  month          text NOT NULL CHECK (month ~ '^\d{4}-\d{2}$'),
  status         text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'closed', 'rejected')),
  totals         jsonb NOT NULL,                          -- the trial balance when asked
  open_items     jsonb NOT NULL,                          -- differences carried forward, each named
  note           text NOT NULL DEFAULT '',
  requested_by   uuid NOT NULL REFERENCES app_user (id),
  requested_at   timestamptz NOT NULL DEFAULT now(),
  decided_by     uuid REFERENCES app_user (id),
  decided_at     timestamptz,
  decision_note  text,
  CHECK (decided_by IS NULL OR decided_by <> requested_by),
  CHECK (status <> 'closed' OR decided_by IS NOT NULL)
);
CREATE UNIQUE INDEX ledger_period_ux ON ledger_period (month) WHERE status IN ('requested', 'closed');

-- A person's journal (for example recognising sales as the CA decides): written by one, posted by another.
CREATE TABLE journal_draft (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  memo           text NOT NULL CHECK (length(memo) BETWEEN 3 AND 500),
  lines          jsonb NOT NULL,
  total          bigint NOT NULL CHECK (total > 0),
  test           boolean NOT NULL DEFAULT false,
  status         text NOT NULL DEFAULT 'prepared' CHECK (status IN ('prepared', 'posted', 'rejected')),
  prepared_by    uuid NOT NULL REFERENCES app_user (id),
  prepared_at    timestamptz NOT NULL DEFAULT now(),
  decided_by     uuid REFERENCES app_user (id),
  decided_at     timestamptz,
  decision_note  text,
  CHECK (decided_by IS NULL OR decided_by <> prepared_by),
  CHECK (status = 'prepared' OR decided_by IS NOT NULL)
);

CREATE TABLE journal (
  id           bigserial PRIMARY KEY,
  source_type  text NOT NULL CHECK (source_type IN ('payment', 'refund', 'chargeback', 'settlement', 'commission', 'work_fee',
                 'payout_sent', 'payout_failed', 'payout_settled', 'payout_returned', 'supplier_bill', 'supplier_payment', 'supplier_recovery', 'manual')),
  source_id    text NOT NULL,
  source_key   text NOT NULL UNIQUE,                      -- one journal per piece of evidence, however often it is posted
  occurred_at  timestamptz NOT NULL,
  month        text NOT NULL CHECK (month ~ '^\d{4}-\d{2}$'),   -- finance month; the current one when its own is closed
  test         boolean NOT NULL,
  memo         text NOT NULL,
  draft_id     uuid UNIQUE REFERENCES journal_draft (id),
  posted_at    timestamptz NOT NULL DEFAULT now(),
  CHECK ((source_type = 'manual') = (draft_id IS NOT NULL))
);
CREATE INDEX journal_month_ix ON journal (month, id);
CREATE INDEX journal_source_ix ON journal (source_type, source_id);

CREATE TABLE journal_line (
  id          bigserial PRIMARY KEY,
  journal_id  bigint NOT NULL REFERENCES journal (id),
  account     text NOT NULL REFERENCES ledger_account (code),
  party_id    uuid REFERENCES app_user (id),
  debit       bigint NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit      bigint NOT NULL DEFAULT 0 CHECK (credit >= 0),
  CHECK ((debit > 0) <> (credit > 0)),
  CHECK ((account IN ('member_payable', 'member_recovery', 'freelancer_payable')) = (party_id IS NOT NULL))
);
CREATE INDEX journal_line_journal_ix ON journal_line (journal_id);
CREATE INDEX journal_line_party_ix ON journal_line (party_id, account) WHERE party_id IS NOT NULL;

CREATE FUNCTION journal_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.posted_at := now();
  IF EXISTS (SELECT 1 FROM ledger_period WHERE month = NEW.month AND status = 'closed') THEN RAISE EXCEPTION 'the finance month % is closed', NEW.month; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER journal_open_month BEFORE INSERT ON journal FOR EACH ROW EXECUTE FUNCTION journal_guard();

-- Lines are written with their journal, in the same transaction, and the journal balances when it commits.
CREATE FUNCTION journal_line_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT posted_at FROM journal WHERE id = NEW.journal_id) IS DISTINCT FROM now() THEN RAISE EXCEPTION 'a posted journal takes no more lines'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER journal_line_with_journal BEFORE INSERT ON journal_line FOR EACH ROW EXECUTE FUNCTION journal_line_guard();
CREATE FUNCTION journal_balance() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d bigint; c bigint;
BEGIN
  SELECT coalesce(sum(debit), 0), coalesce(sum(credit), 0) INTO d, c FROM journal_line WHERE journal_id = NEW.id;
  IF d = 0 OR d <> c THEN RAISE EXCEPTION 'journal % does not balance: debit %, credit %', NEW.source_key, d, c; END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER journal_balances AFTER INSERT ON journal DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION journal_balance();
CREATE TRIGGER journal_append_only BEFORE UPDATE OR DELETE ON journal FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
CREATE TRIGGER journal_no_truncate BEFORE TRUNCATE ON journal FOR EACH STATEMENT EXECUTE FUNCTION forbid_update_delete();
CREATE TRIGGER journal_line_append_only BEFORE UPDATE OR DELETE ON journal_line FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
CREATE TRIGGER journal_line_no_truncate BEFORE TRUNCATE ON journal_line FOR EACH STATEMENT EXECUTE FUNCTION forbid_update_delete();

-- 4. Supplier bills and payments, each recorded by one person and verified by another.
CREATE TABLE supplier_entry (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id    uuid NOT NULL REFERENCES supplier (id),
  booking_id     uuid REFERENCES booking (id),
  kind           text NOT NULL CHECK (kind IN ('bill', 'payment')),
  amount         bigint NOT NULL CHECK (amount > 0),
  reference      text NOT NULL CHECK (length(reference) BETWEEN 2 AND 80),   -- bill number, or the bank reference of a payment
  dated          date NOT NULL,
  note           text NOT NULL DEFAULT '',
  test           boolean NOT NULL DEFAULT false,
  status         text NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded', 'verified', 'rejected')),
  recorded_by    uuid NOT NULL REFERENCES app_user (id),
  recorded_at    timestamptz NOT NULL DEFAULT now(),
  decided_by     uuid REFERENCES app_user (id),
  decided_at     timestamptz,
  decision_note  text,
  CHECK (decided_by IS NULL OR decided_by <> recorded_by),
  CHECK (status = 'recorded' OR decided_by IS NOT NULL)
);
CREATE UNIQUE INDEX supplier_entry_once_ux ON supplier_entry (supplier_id, kind, lower(reference)) WHERE status <> 'rejected';

-- 5. Where a Member or Freelancer is paid. The number is sealed with DATA_KEY; fingerprint finds the same account used
--    by several people without opening it. A change is a new row, checked by another person, and waits before first use.
CREATE TABLE payee_account (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES app_user (id),
  holder_name   text NOT NULL CHECK (length(holder_name) BETWEEN 2 AND 120),
  number_sealed text NOT NULL,
  last4         text NOT NULL CHECK (last4 ~ '^[0-9]{4}$'),
  ifsc          text NOT NULL CHECK (ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
  fingerprint   text NOT NULL,
  status        text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'verified', 'rejected', 'replaced')),
  submitted_at  timestamptz NOT NULL DEFAULT now(),
  decided_by    uuid REFERENCES app_user (id),
  decided_at    timestamptz,
  usable_from   timestamptz,
  note          text,
  CHECK (decided_by IS NULL OR decided_by <> user_id),
  CHECK (status <> 'verified' OR (decided_by IS NOT NULL AND usable_from IS NOT NULL))
);
CREATE UNIQUE INDEX payee_account_waiting_ux ON payee_account (user_id) WHERE status = 'submitted';
CREATE UNIQUE INDEX payee_account_verified_ux ON payee_account (user_id) WHERE status = 'verified';
CREATE INDEX payee_account_fingerprint_ix ON payee_account (fingerprint);

-- 6. Payout batches: prepared, approved and released by three different people.
CREATE SEQUENCE payout_batch_seq;
CREATE TABLE payout_batch (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number         text NOT NULL UNIQUE,
  programme      text NOT NULL CHECK (programme IN ('member', 'freelancer')),
  test           boolean NOT NULL,
  provider       text NOT NULL,
  status         text NOT NULL DEFAULT 'prepared' CHECK (status IN ('prepared', 'approved', 'rejected', 'cancelled', 'released', 'closed')),
  note           text NOT NULL,
  prepared_by    uuid NOT NULL REFERENCES app_user (id),
  prepared_at    timestamptz NOT NULL DEFAULT now(),
  approved_by    uuid REFERENCES app_user (id),             -- who approved or rejected
  approved_at    timestamptz,
  approval_note  text,
  released_by    uuid REFERENCES app_user (id),
  released_at    timestamptz,
  closed_at      timestamptz,
  CHECK (approved_by IS NULL OR approved_by <> prepared_by),
  CHECK (released_by IS NULL OR (released_by <> prepared_by AND released_by <> approved_by)),
  CHECK (status NOT IN ('approved', 'rejected', 'released', 'closed') OR approved_by IS NOT NULL),
  CHECK (status NOT IN ('released', 'closed') OR released_by IS NOT NULL)
);

-- waiting → submitted (sent) → processed (the payment company says paid) → settled (on the bank statement);
-- failed: refused before payment; returned: came back after payment; skipped: no longer payable at release.
CREATE TABLE payout_item (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),   -- also the key that stops a second payment
  batch_id         uuid NOT NULL REFERENCES payout_batch (id),
  user_id          uuid NOT NULL REFERENCES app_user (id),
  account_id       uuid NOT NULL REFERENCES payee_account (id),
  gross            bigint NOT NULL CHECK (gross > 0),
  withholding_bps  integer NOT NULL CHECK (withholding_bps BETWEEN 0 AND 5000),
  withheld         bigint NOT NULL CHECK (withheld >= 0),
  net              bigint NOT NULL CHECK (net > 0),
  status           text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'submitted', 'processed', 'settled', 'failed', 'returned', 'skipped')),
  reason           text,                                         -- why it failed, came back or was skipped
  provider_ref     text,
  bank_ref         text,                                         -- UTR
  attempts         integer NOT NULL DEFAULT 0,
  next_attempt_at  timestamptz,
  last_error       text,
  submitted_at     timestamptz,
  processed_at     timestamptz,
  settled_at       timestamptz,
  retry_by         uuid REFERENCES app_user (id),                -- who allowed another try to the same account
  retry_note       text,
  UNIQUE (batch_id, user_id),
  CHECK (gross = withheld + net)
);
CREATE INDEX payout_item_user_ix ON payout_item (user_id);
CREATE INDEX payout_item_work_ix ON payout_item (next_attempt_at) WHERE status = 'submitted';
CREATE INDEX payout_item_open_ix ON payout_item (status) WHERE status IN ('submitted', 'processed');

CREATE FUNCTION payout_item_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'payouts are kept'; END IF;
  IF (NEW.batch_id, NEW.user_id, NEW.account_id, NEW.gross, NEW.withholding_bps, NEW.withheld, NEW.net) IS DISTINCT FROM (OLD.batch_id, OLD.user_id, OLD.account_id, OLD.gross, OLD.withholding_bps, OLD.withheld, OLD.net) THEN
    RAISE EXCEPTION 'the payee and amounts of a payout cannot be changed';
  END IF;
  IF NEW.status <> OLD.status AND NOT ((OLD.status, NEW.status) IN (('waiting', 'submitted'), ('waiting', 'skipped'), ('submitted', 'processed'), ('submitted', 'failed'), ('submitted', 'settled'),
      ('processed', 'settled'), ('settled', 'returned'))) THEN
    RAISE EXCEPTION 'a payout cannot go from % to %', OLD.status, NEW.status;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payout_item_guard BEFORE UPDATE OR DELETE ON payout_item FOR EACH ROW EXECUTE FUNCTION payout_item_guard();

-- Exactly which earnings a payout pays. An earning sits in at most one live payout; it is freed only when that one fails,
-- comes back or is dropped.
CREATE TABLE payout_source (
  id                   bigserial PRIMARY KEY,
  item_id              uuid NOT NULL REFERENCES payout_item (id),
  commission_entry_id  bigint REFERENCES commission_entry (id),
  work_assignment_id   uuid REFERENCES work_assignment (id),
  amount               bigint NOT NULL CHECK (amount <> 0),
  active               boolean NOT NULL DEFAULT true,
  CHECK ((commission_entry_id IS NULL) <> (work_assignment_id IS NULL))
);
CREATE UNIQUE INDEX payout_source_entry_ux ON payout_source (commission_entry_id) WHERE active AND commission_entry_id IS NOT NULL;
CREATE UNIQUE INDEX payout_source_work_ux ON payout_source (work_assignment_id) WHERE active AND work_assignment_id IS NOT NULL;
CREATE INDEX payout_source_item_ix ON payout_source (item_id);
CREATE FUNCTION payout_source_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR NOT OLD.active OR NEW.active
     OR (NEW.item_id, NEW.commission_entry_id, NEW.work_assignment_id, NEW.amount) IS DISTINCT FROM (OLD.item_id, OLD.commission_entry_id, OLD.work_assignment_id, OLD.amount) THEN
    RAISE EXCEPTION 'a payout source can only be freed';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payout_source_guard BEFORE UPDATE OR DELETE ON payout_source FOR EACH ROW EXECUTE FUNCTION payout_source_guard();

-- What happened to each payout, append-only: the evidence the ledger reads.
CREATE TABLE payout_event (
  id        bigserial PRIMARY KEY,
  item_id   uuid NOT NULL REFERENCES payout_item (id),
  kind      text NOT NULL CHECK (kind IN ('sent', 'processed', 'settled', 'failed', 'returned')),
  details   jsonb NOT NULL DEFAULT '{}',
  at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (item_id, kind)
);
CREATE TRIGGER payout_event_append_only BEFORE UPDATE OR DELETE ON payout_event FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
CREATE TRIGGER payout_event_no_truncate BEFORE TRUNCATE ON payout_event FOR EACH STATEMENT EXECUTE FUNCTION forbid_update_delete();

-- The bank statement's lines about payouts, as imported.
CREATE TABLE payout_bank_line (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider       text NOT NULL,
  line_id        text NOT NULL,
  kind           text NOT NULL CHECK (kind IN ('payout', 'return')),
  payout_key     text NOT NULL,
  bank_ref       text NOT NULL DEFAULT '',
  amount         bigint NOT NULL,
  booked_on      date NOT NULL,
  match_status   text NOT NULL CHECK (match_status IN ('matched', 'mismatch', 'unknown')),
  item_id        uuid REFERENCES payout_item (id),
  note           text NOT NULL DEFAULT '',
  imported_by    uuid REFERENCES app_user (id),
  imported_at    timestamptz NOT NULL DEFAULT now(),
  resolved_by    uuid REFERENCES app_user (id),
  resolved_at    timestamptz,
  resolution     text,
  UNIQUE (provider, line_id)
);
CREATE INDEX payout_bank_line_open_ix ON payout_bank_line (item_id) WHERE match_status <> 'matched' AND resolved_at IS NULL;

-- A settlement line that did not match can be explained and put aside by a person (0.23.0 had no way to).
ALTER TABLE settlement_line ADD COLUMN resolved_by uuid REFERENCES app_user (id), ADD COLUMN resolved_at timestamptz, ADD COLUMN resolution text;

-- The sandbox payout company's own books (no money exists here).
CREATE TABLE sandbox_payout (
  key         text PRIMARY KEY,                     -- our payout id
  ref         text NOT NULL UNIQUE,
  amount      bigint NOT NULL CHECK (amount > 0),
  status      text NOT NULL CHECK (status IN ('processed', 'failed')),
  error       text,
  bank_ref    text,
  returned    boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- 7. Watching the machinery: when each background job last worked, backups and rehearsals, alerts already sent.
CREATE TABLE job_run (
  name           text PRIMARY KEY,
  last_ok_at     timestamptz,
  last_error_at  timestamptz,
  last_error     text
);
CREATE TABLE backup_run (
  id          bigserial PRIMARY KEY,
  kind        text NOT NULL CHECK (kind IN ('backup', 'restore_test')),
  ok          boolean NOT NULL,
  off_server  boolean NOT NULL DEFAULT false,
  file        text NOT NULL DEFAULT '',
  bytes       bigint NOT NULL DEFAULT 0,
  detail      text NOT NULL DEFAULT '',
  at          timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE alert_sent (
  day   date NOT NULL,
  key   text NOT NULL,
  what  text NOT NULL,
  sent  boolean NOT NULL,
  at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (day, key)
);
