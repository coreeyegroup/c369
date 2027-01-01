-- 0020_commission_control: Phase 5 "Commission Control Center" (owner, 1 Jan 2027: "ok proceed to phase 5"; DEC-39).
-- Why: commission plans are versioned settings that one person writes and another approves; an approved version is
--      assigned to a departure, tour, category or the whole company; each booking freezes the plan that applies to it;
--      an eligible sale is calculated once and awarded as append-only entries; refunds and corrections add entries;
--      a finished month is closed and never changes again.
-- Must never: hold an award without a booking, an eligibility row and a calculation (or an approved correction on that
--      booking), have a kind for enrolment, recruitment, headcount or placement, let anyone approve their own plan,
--      assignment, costs, correction or month, or change a plan version once it has been submitted.
--      Nothing here is paid out: entries are what a Member has earned. Ledger journals and payouts are Phase 6.
-- Additive only: new tables, grants and one setting; 0.27.0 runs unchanged on this schema.

-- 1. The Owner and finance see plans; the Owner sees earnings. Drafting and approving stay apart (DEC-15).
INSERT INTO permission_set_grant (version_id, permission_code)
SELECT v.id, x.code
  FROM permission_set s JOIN permission_set_version v ON v.set_id = s.id AND v.status = 'published'
  JOIN (VALUES ('finance_preparer', 'plans.read'), ('owner', 'plans.read'), ('owner', 'earnings.read')) AS x (role_code, code) ON x.role_code = s.role_code
ON CONFLICT DO NOTHING;

INSERT INTO programme_setting (key, value) VALUES ('earnings_estimates', 'true') ON CONFLICT (key) DO NOTHING;

-- 2. Plans and their versions. config is the whole rule (contracts PlanConfigSchema); config_hash names it exactly.
CREATE TABLE commission_plan (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (length(name) BETWEEN 3 AND 80),
  family      text NOT NULL CHECK (family IN ('direct', 'sunflower')),
  created_by  uuid NOT NULL REFERENCES app_user (id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX commission_plan_name_ux ON commission_plan (lower(name));

CREATE TABLE commission_plan_version (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id              uuid NOT NULL REFERENCES commission_plan (id),
  version_no           integer NOT NULL CHECK (version_no > 0),
  status               text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'approved', 'rejected', 'retired')),
  config               jsonb NOT NULL,
  config_hash          text NOT NULL CHECK (config_hash ~ '^[0-9a-f]{64}$'),
  note                 text NOT NULL DEFAULT '',
  created_by           uuid NOT NULL REFERENCES app_user (id),   -- the last person to change the draft
  created_at           timestamptz NOT NULL DEFAULT now(),
  submitted_by         uuid REFERENCES app_user (id),
  submitted_at         timestamptz,
  decided_by           uuid REFERENCES app_user (id),
  decided_at           timestamptz,
  decision_note        text,
  counsel_reference    text,                                     -- who reviewed these exact settings, and the letter or email
  counsel_reviewed_on  date,
  counsel_recorded_by  uuid REFERENCES app_user (id),
  counsel_recorded_at  timestamptz,
  retired_by           uuid REFERENCES app_user (id),
  retired_at           timestamptz,
  UNIQUE (plan_id, version_no),
  CHECK (status NOT IN ('approved', 'retired') OR decided_by IS NOT NULL),
  CHECK (decided_by IS NULL OR (decided_by <> created_by AND decided_by IS DISTINCT FROM submitted_by)),
  CHECK (counsel_recorded_by IS NULL OR (counsel_recorded_by <> created_by AND counsel_recorded_by IS DISTINCT FROM submitted_by))
);
CREATE UNIQUE INDEX commission_plan_version_open_ux ON commission_plan_version (plan_id) WHERE status IN ('draft', 'submitted');

-- Once submitted, the settings are fixed; a version only moves forward, and is never deleted.
CREATE FUNCTION commission_version_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'plan versions are kept'; END IF;
  IF OLD.status <> 'draft' AND (NEW.config IS DISTINCT FROM OLD.config OR NEW.config_hash <> OLD.config_hash OR NEW.created_by <> OLD.created_by OR NEW.submitted_by IS DISTINCT FROM OLD.submitted_by
     OR NEW.plan_id <> OLD.plan_id OR NEW.version_no <> OLD.version_no) THEN
    RAISE EXCEPTION 'a submitted plan version cannot be changed';
  END IF;
  IF NEW.status <> OLD.status AND NOT ((OLD.status, NEW.status) IN (('draft', 'submitted'), ('submitted', 'approved'), ('submitted', 'rejected'), ('approved', 'retired'))) THEN
    RAISE EXCEPTION 'a plan version cannot go from % to %', OLD.status, NEW.status;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER commission_plan_version_guard BEFORE UPDATE OR DELETE ON commission_plan_version FOR EACH ROW EXECUTE FUNCTION commission_version_guard();

-- 3. Previews: what was tried and what came out. A version can be submitted only after a preview of its exact settings.
CREATE TABLE commission_simulation (
  id           bigserial PRIMARY KEY,
  version_id   uuid REFERENCES commission_plan_version (id),
  config_hash  text NOT NULL,
  input        jsonb NOT NULL,
  result       jsonb NOT NULL,
  created_by   uuid NOT NULL REFERENCES app_user (id),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX commission_simulation_hash_ix ON commission_simulation (config_hash);
CREATE TRIGGER commission_simulation_append_only BEFORE UPDATE OR DELETE ON commission_simulation FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();

-- 4. Assignments: which approved version applies where and from when. version_id NULL = an explicit "No commission".
CREATE TABLE commission_assignment (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope          text NOT NULL CHECK (scope IN ('departure', 'offer', 'category', 'company')),
  departure_id   uuid REFERENCES departure (id),
  package_id     uuid REFERENCES tour_package (id),
  category       text CHECK (category IN ('domestic', 'international')),
  version_id     uuid REFERENCES commission_plan_version (id),
  starts_on      date,                                 -- India date asked for; NULL = when approved
  status         text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'approved', 'rejected')),
  valid_from     timestamptz,                          -- set at approval, never in the past
  valid_to       timestamptz,
  reason         text NOT NULL CHECK (length(reason) >= 3),
  requested_by   uuid NOT NULL REFERENCES app_user (id),
  requested_at   timestamptz NOT NULL DEFAULT now(),
  decided_by     uuid REFERENCES app_user (id),
  decided_at     timestamptz,
  decision_note  text,
  ended_by       uuid REFERENCES app_user (id),
  end_reason     text,
  CHECK ((scope = 'departure') = (departure_id IS NOT NULL) AND (scope = 'offer') = (package_id IS NOT NULL) AND (scope = 'category') = (category IS NOT NULL)),
  CHECK (decided_by IS NULL OR decided_by <> requested_by),
  CHECK (status <> 'approved' OR (decided_by IS NOT NULL AND valid_from IS NOT NULL)),
  CHECK (valid_to IS NULL OR valid_to >= valid_from)
);
CREATE INDEX commission_assignment_ix ON commission_assignment (scope, status, valid_from);

-- 5. What a sale costs, so the company's contribution is known. Per tour or per departure; the newest approved row
--    applies. One person enters it with its source, another approves.
CREATE TABLE commission_margin (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  departure_id        uuid REFERENCES departure (id),
  package_id          uuid REFERENCES tour_package (id),
  cost_per_traveller  bigint NOT NULL CHECK (cost_per_traveller >= 0),     -- paise; infants are not counted
  cost_per_booking    bigint NOT NULL CHECK (cost_per_booking >= 0),
  percent_bps         integer NOT NULL CHECK (percent_bps BETWEEN 0 AND 10000),   -- payment costs, support and risk, of the sale value
  source              text NOT NULL CHECK (length(source) >= 3),           -- the quote or estimate behind the figures
  status              text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'approved', 'rejected')),
  requested_by        uuid NOT NULL REFERENCES app_user (id),
  requested_at        timestamptz NOT NULL DEFAULT now(),
  decided_by          uuid REFERENCES app_user (id),
  decided_at          timestamptz,
  decision_note       text,
  CHECK ((departure_id IS NULL) <> (package_id IS NULL)),
  CHECK (decided_by IS NULL OR decided_by <> requested_by),
  CHECK (status <> 'approved' OR decided_by IS NOT NULL)
);
CREATE INDEX commission_margin_ix ON commission_margin (status, decided_at DESC);

-- 6. The plan and costs that apply to a booking, frozen at checkout. Later plans, versions and costs never change it.
CREATE TABLE booking_commission (
  booking_id     uuid PRIMARY KEY REFERENCES booking (id),
  outcome        text NOT NULL CHECK (outcome IN ('plan', 'no_commission', 'none', 'review')),
  assignment_id  uuid REFERENCES commission_assignment (id),
  version_id     uuid REFERENCES commission_plan_version (id),
  margin_id      uuid REFERENCES commission_margin (id),
  contribution   bigint,                                -- at booking, before awards; NULL: no approved costs yet
  trace          jsonb NOT NULL,                        -- each level looked at, most specific first
  frozen_at      timestamptz NOT NULL DEFAULT now(),
  CHECK ((outcome = 'plan') = (version_id IS NOT NULL))
);
CREATE INDEX booking_commission_version_ix ON booking_commission (version_id);
CREATE TRIGGER booking_commission_append_only BEFORE UPDATE OR DELETE ON booking_commission FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();

-- 7. Calculations: the facts used and every step's result. One per booking and eligibility row, so a repeat is refused.
CREATE TABLE commission_calculation (
  id                   bigserial PRIMARY KEY,
  booking_id           uuid NOT NULL REFERENCES booking_commission (booking_id),
  version_id           uuid NOT NULL REFERENCES commission_plan_version (id),
  eligibility_id       bigint NOT NULL REFERENCES attribution_eligibility (id),
  attribution_version  integer NOT NULL,
  member_id            uuid REFERENCES app_user (id),   -- the seller credited at that moment
  month                text NOT NULL CHECK (month ~ '^\d{4}-\d{2}$'),
  facts                jsonb NOT NULL,                  -- frozen at the first calculation for this credit, then reused
  result               jsonb NOT NULL,
  contribution         bigint NOT NULL,
  rule                 text NOT NULL,
  test                 boolean NOT NULL DEFAULT false,  -- paid with test money: never payable
  at                   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, eligibility_id)
);
CREATE INDEX commission_calculation_booking_ix ON commission_calculation (booking_id, id DESC);
CREATE INDEX commission_calculation_member_ix ON commission_calculation (member_id, month);
CREATE TRIGGER commission_calculation_append_only BEFORE UPDATE OR DELETE ON commission_calculation FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
CREATE TRIGGER commission_calculation_no_truncate BEFORE TRUNCATE ON commission_calculation FOR EACH STATEMENT EXECUTE FUNCTION forbid_update_delete();

-- 8. Corrections by a person: asked by one, approved by another, neither being the Member. Always on a booking.
CREATE TABLE commission_adjustment (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id     uuid NOT NULL REFERENCES booking_commission (booking_id),
  member_id      uuid NOT NULL REFERENCES app_user (id),
  amount         bigint NOT NULL CHECK (amount <> 0),
  reason         text NOT NULL CHECK (length(reason) >= 3),
  status         text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'rejected')),
  requested_by   uuid NOT NULL REFERENCES app_user (id),
  requested_at   timestamptz NOT NULL DEFAULT now(),
  decided_by     uuid REFERENCES app_user (id),
  decided_at     timestamptz,
  decision_note  text,
  CHECK (requested_by <> member_id),
  CHECK (decided_by IS NULL OR (decided_by <> requested_by AND decided_by <> member_id))
);

-- 9. Entries: signed amounts per Member, append-only. What a Member earned is always the sum of their entries.
CREATE TABLE commission_entry (
  id              bigserial PRIMARY KEY,
  booking_id      uuid NOT NULL REFERENCES booking_commission (booking_id),
  calculation_id  bigint REFERENCES commission_calculation (id),
  adjustment_id   uuid UNIQUE REFERENCES commission_adjustment (id),
  member_id       uuid NOT NULL REFERENCES app_user (id),
  kind            text NOT NULL CHECK (kind IN ('award', 'adjustment', 'manual')),
  component       text NOT NULL CHECK (component IN ('depth', 'repeat', 'manual')),
  slot            integer NOT NULL CHECK (slot BETWEEN 0 AND 10),
  amount          bigint NOT NULL CHECK (amount <> 0),
  month           text NOT NULL CHECK (month ~ '^\d{4}-\d{2}$'),   -- India month it was recorded in
  reason          text NOT NULL,
  test            boolean NOT NULL DEFAULT false,
  at              timestamptz NOT NULL DEFAULT now(),
  UNIQUE (calculation_id, component, slot, member_id),
  CHECK ((calculation_id IS NULL) <> (adjustment_id IS NULL)),
  CHECK (kind <> 'award' OR amount > 0)
);
CREATE INDEX commission_entry_member_ix ON commission_entry (member_id, month);
CREATE INDEX commission_entry_booking_ix ON commission_entry (booking_id);
CREATE INDEX commission_entry_month_ix ON commission_entry (month);

-- 10. Closing a finished month: one person asks, another closes. totals is the statement as closed.
CREATE TABLE commission_month_close (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  month          text NOT NULL CHECK (month ~ '^\d{4}-\d{2}$'),
  status         text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'closed', 'rejected')),
  totals         jsonb NOT NULL,
  requested_by   uuid NOT NULL REFERENCES app_user (id),
  requested_at   timestamptz NOT NULL DEFAULT now(),
  decided_by     uuid REFERENCES app_user (id),
  decided_at     timestamptz,
  decision_note  text,
  CHECK (decided_by IS NULL OR decided_by <> requested_by),
  CHECK (status <> 'closed' OR decided_by IS NOT NULL)
);
CREATE UNIQUE INDEX commission_month_close_ux ON commission_month_close (month) WHERE status IN ('requested', 'closed');

-- An entry belongs to the India month it is written in, so a finished month never gains one.
CREATE FUNCTION commission_entry_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.month <> to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') THEN RAISE EXCEPTION 'an entry is recorded in the current month'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER commission_entry_month BEFORE INSERT ON commission_entry FOR EACH ROW EXECUTE FUNCTION commission_entry_guard();
CREATE TRIGGER commission_entry_append_only BEFORE UPDATE OR DELETE ON commission_entry FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
CREATE TRIGGER commission_entry_no_truncate BEFORE TRUNCATE ON commission_entry FOR EACH STATEMENT EXECUTE FUNCTION forbid_update_delete();
