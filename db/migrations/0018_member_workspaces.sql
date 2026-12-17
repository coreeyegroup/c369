-- 0018_member_workspaces: Phase 4 "Member and Freelancer workspaces" (owner, 17 Dec 2026: "now proceed to next build,
-- build everything in detail"; DEC-34).
-- Why: people enrol online as Members or Freelancers under a versioned agreement; Members have an effective-dated
--      sponsor; each booking line is credited to at most one Member, frozen at checkout, with conflicts and
--      corrections recorded; eligibility is worked out from payment, delivery, holds and the hold period (never a UI
--      flag); Freelancers take assignments with a scope and fee that a different person approves.
-- Must never: create money, points or an award for enrolment, an invitation, a sponsor link, recruitment or
--      placement (there is no column or event for it), let a person approve their own enrolment, KYC, correction or
--      work fee, or store an Aadhaar number or a bank account number. Commission amounts are Phase 5; payouts and
--      journals are Phase 6: nothing here is payable.
-- Additive only: new tables, one new permission, new grants and settings; 0.23.0 runs unchanged on this schema.

-- 1. Permission: onboard Freelancers, review their work and answer their disputes. Grants for the desks that work
--    the new screens (reads for approvers; separation of duties unchanged).
INSERT INTO permission (code, module, label, phase) VALUES
  ('freelancers.manage', 'Freelancers and work fees', 'Onboard Freelancers, review submitted work, answer disputes', 4)
ON CONFLICT (code) DO NOTHING;

INSERT INTO permission_set_grant (version_id, permission_code)
SELECT v.id, x.code
  FROM permission_set s JOIN permission_set_version v ON v.set_id = s.id AND v.status = 'published'
  JOIN (VALUES ('developer', 'freelancers.manage'),
               ('admin', 'members.profile.read'), ('admin', 'members.profile.update'), ('admin', 'members.enrolment.create'),
               ('admin', 'members.status.suspend'), ('admin', 'members.kyc.read'), ('admin', 'attribution.read'),
               ('admin', 'attribution.links.manage'), ('admin', 'freelancers.read'), ('admin', 'freelancers.manage'), ('admin', 'workorders.create'),
               ('booking_operator', 'freelancers.read'), ('booking_operator', 'freelancers.manage'), ('booking_operator', 'workorders.create'),
               ('support', 'attribution.read'), ('support', 'freelancers.read'),
               ('compliance', 'members.status.suspend'), ('compliance', 'members.kyc.reveal'), ('compliance', 'freelancers.read'),
               ('independent_approver', 'members.profile.read'), ('independent_approver', 'attribution.read'), ('independent_approver', 'freelancers.read'),
               ('independent_approver', 'members.kyc.read'),
               ('owner', 'members.kyc.reveal')) AS x (role_code, code) ON x.role_code = s.role_code
ON CONFLICT DO NOTHING;

-- 2. Programme options, each a setting (changed with system.settings.configure, audited). Anything that waits on
--    counsel or a privacy notice starts switched off.
CREATE TABLE programme_setting (
  key         text PRIMARY KEY,
  value       jsonb NOT NULL,
  updated_by  uuid REFERENCES app_user (id),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
INSERT INTO programme_setting (key, value) VALUES
  ('member_enrolment', 'false'),          -- online Member enrolment (counsel approves the agreement first)
  ('freelancer_applications', 'false'),   -- online Freelancer applications
  ('enrolment_approval', 'true'),         -- a second person approves every enrolment
  ('kyc_collection', 'false'),            -- collect PAN for KYC (privacy notice and counsel first)
  ('sponsor_at_enrolment', 'true'),       -- a person may name who introduced them
  ('invite_links', 'false'),              -- Members see a "join" link to pass on (counsel to approve the wording)
  ('checkout_member_code', 'true'),       -- customers may give a Member ID at checkout
  ('repeat_customer_days', '0'),          -- 0 = off; else a later booking by the same customer is credited to the same Member within N days
  ('self_purchase_counts', 'false'),      -- a Member's own purchase is recorded but never eligible
  ('eligibility_hold_days', '14')         -- days after the trip ends before a credited sale becomes eligible
ON CONFLICT (key) DO NOTHING;

-- 3. Enrolment in a programme (Member or Freelancer). One open row per person and programme; a rejected or resigned
--    person may apply again (new row). Status changes are recorded in enrolment_event.
CREATE TABLE programme_enrolment (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES app_user (id),
  programme      text NOT NULL CHECK (programme IN ('member', 'freelancer')),
  status         text NOT NULL CHECK (status IN ('applied', 'active', 'rejected', 'suspended', 'resigned')),
  via            text NOT NULL CHECK (via IN ('online', 'staff', 'existing')),   -- existing: held the role before 0.24.0
  declarations   jsonb NOT NULL DEFAULT '{}',    -- no fee paid, no purchase needed, rules read (online)
  profile        jsonb NOT NULL DEFAULT '{}',    -- city; Freelancers: skills, languages
  invited_by     uuid REFERENCES app_user (id),  -- the Member whose invite link was used (evidence only)
  applied_by     uuid REFERENCES app_user (id),  -- staff who entered it (via staff)
  decided_by     uuid REFERENCES app_user (id),
  decided_at     timestamptz,
  decision_note  text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (decided_by IS NULL OR decided_by <> user_id),                                   -- nobody approves themselves
  CHECK (decided_by IS NULL OR applied_by IS NULL OR decided_by <> applied_by)           -- nor what they entered
);
CREATE UNIQUE INDEX programme_enrolment_open_ux ON programme_enrolment (user_id, programme) WHERE status IN ('applied', 'active', 'suspended');
CREATE INDEX programme_enrolment_status_ix ON programme_enrolment (programme, status, created_at);

CREATE TABLE enrolment_event (
  id            bigserial PRIMARY KEY,
  enrolment_id  uuid NOT NULL REFERENCES programme_enrolment (id),
  from_status   text,
  to_status     text NOT NULL,
  actor_id      uuid REFERENCES app_user (id),
  reason        text NOT NULL DEFAULT '',
  at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX enrolment_event_ix ON enrolment_event (enrolment_id, id);
CREATE TRIGGER enrolment_event_append_only BEFORE UPDATE OR DELETE ON enrolment_event FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
CREATE TRIGGER enrolment_event_no_truncate BEFORE TRUNCATE ON enrolment_event FOR EACH STATEMENT EXECUTE FUNCTION forbid_update_delete();

-- Every agreement version a person accepted, with a hash of the exact text. Append-only.
CREATE TABLE agreement_acceptance (
  id           bigserial PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES app_user (id),
  programme    text NOT NULL CHECK (programme IN ('member', 'freelancer')),
  slug         text NOT NULL,
  version_no   integer NOT NULL CHECK (version_no >= 0),    -- 0: the standard text of the release
  body_sha256  text NOT NULL CHECK (body_sha256 ~ '^[0-9a-f]{64}$'),
  accepted_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, slug, version_no)
);
CREATE TRIGGER agreement_acceptance_append_only BEFORE UPDATE OR DELETE ON agreement_acceptance FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
CREATE TRIGGER agreement_acceptance_no_truncate BEFORE TRUNCATE ON agreement_acceptance FOR EACH STATEMENT EXECUTE FUNCTION forbid_update_delete();

-- Existing role holders keep working: they get an active enrolment (via existing) and are asked to accept the agreement.
INSERT INTO programme_enrolment (user_id, programme, status, via)
SELECT r.user_id, r.role_code, 'active', 'existing' FROM user_role r WHERE r.role_code IN ('member', 'freelancer')
ON CONFLICT DO NOTHING;

-- 4. Sponsor: who introduced a Member, effective-dated and append-only (the current sponsor is the newest row whose
--    valid_from has come). sponsor_id NULL = no sponsor from that date. A sponsor link is never a sale and never pays.
CREATE TABLE member_sponsor (
  id           bigserial PRIMARY KEY,
  member_id    uuid NOT NULL REFERENCES app_user (id),
  sponsor_id   uuid REFERENCES app_user (id),
  valid_from   timestamptz NOT NULL DEFAULT now(),
  source       text NOT NULL CHECK (source IN ('enrolment', 'invitation', 'staff')),
  reason       text NOT NULL DEFAULT '',
  set_by       uuid REFERENCES app_user (id),
  recorded_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (sponsor_id IS NULL OR sponsor_id <> member_id)
);
CREATE INDEX member_sponsor_member_ix ON member_sponsor (member_id, valid_from DESC, id DESC);
CREATE INDEX member_sponsor_sponsor_ix ON member_sponsor (sponsor_id);
CREATE TRIGGER member_sponsor_append_only BEFORE UPDATE OR DELETE ON member_sponsor FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
CREATE TRIGGER member_sponsor_no_truncate BEFORE TRUNCATE ON member_sponsor FOR EACH STATEMENT EXECUTE FUNCTION forbid_update_delete();

-- 5. KYC: PAN only, sealed with DATA_KEY (AES-256-GCM); the last four characters are kept for display. Aadhaar and
--    bank numbers are never stored here. One person collects or the person submits; a different person verifies.
CREATE TABLE programme_kyc (
  user_id       uuid PRIMARY KEY REFERENCES app_user (id),
  pan_sealed    text NOT NULL,
  pan_last4     text NOT NULL CHECK (pan_last4 ~ '^[A-Z0-9]{4}$'),
  name_on_pan   text NOT NULL CHECK (length(name_on_pan) BETWEEN 2 AND 120),
  status        text NOT NULL CHECK (status IN ('submitted', 'verified', 'rejected')),
  submitted_by  uuid REFERENCES app_user (id),
  submitted_at  timestamptz NOT NULL DEFAULT now(),
  decided_by    uuid REFERENCES app_user (id),
  decided_at    timestamptz,
  note          text,
  CHECK (decided_by IS NULL OR decided_by <> user_id),
  CHECK (decided_by IS NULL OR submitted_by IS NULL OR decided_by <> submitted_by)
);

-- 6. Attribution: at most one primary Member per booking line, decided at checkout (priority code > link > repeat)
--    and frozen. A correction adds version n+1; earlier versions are kept. member_id NULL = unattributed.
CREATE TABLE sale_attribution (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id     uuid NOT NULL REFERENCES booking (id),
  line_key       text NOT NULL DEFAULT 'tour',
  version_no     integer NOT NULL CHECK (version_no > 0),
  member_id      uuid REFERENCES app_user (id),
  source         text NOT NULL CHECK (source IN ('code', 'link', 'repeat', 'none', 'correction')),
  rule           text NOT NULL,
  candidates     jsonb NOT NULL DEFAULT '[]',    -- every candidate seen, and why it won or lost
  conflict       boolean NOT NULL DEFAULT false, -- valid candidates named different Members
  self_purchase  boolean NOT NULL DEFAULT false,
  correction_id  uuid,
  decided_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, line_key, version_no),
  CHECK ((member_id IS NULL) = (source = 'none') OR source = 'correction')
);
CREATE INDEX sale_attribution_member_ix ON sale_attribution (member_id, decided_at DESC);
CREATE TRIGGER sale_attribution_append_only BEFORE UPDATE OR DELETE ON sale_attribution FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
CREATE TRIGGER sale_attribution_no_truncate BEFORE TRUNCATE ON sale_attribution FOR EACH STATEMENT EXECUTE FUNCTION forbid_update_delete();

-- Corrections: requested by one person with a reason, decided by another who is neither Member involved.
CREATE TABLE attribution_correction (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id     uuid NOT NULL REFERENCES booking (id),
  line_key       text NOT NULL DEFAULT 'tour',
  from_member    uuid REFERENCES app_user (id),
  to_member      uuid REFERENCES app_user (id),
  reason         text NOT NULL CHECK (length(reason) >= 3),
  dispute_id     uuid,
  status         text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'rejected')),
  requested_by   uuid NOT NULL REFERENCES app_user (id),
  requested_at   timestamptz NOT NULL DEFAULT now(),
  decided_by     uuid REFERENCES app_user (id),
  decided_at     timestamptz,
  decision_note  text,
  CHECK (decided_by IS NULL OR decided_by <> requested_by),
  CHECK (decided_by IS NULL OR (decided_by IS DISTINCT FROM from_member AND decided_by IS DISTINCT FROM to_member)),
  CHECK (from_member IS DISTINCT FROM to_member)
);
CREATE UNIQUE INDEX attribution_correction_open_ux ON attribution_correction (booking_id, line_key) WHERE status = 'requested';

-- 7. Eligibility history, append-only: a row whenever the worked-out state of a credited line changes. The newest
--    row is the current state. basis = the verified retail value (paise) the Phase 5 plan will read.
CREATE TABLE attribution_eligibility (
  id                   bigserial PRIMARY KEY,
  booking_id           uuid NOT NULL REFERENCES booking (id),
  line_key             text NOT NULL DEFAULT 'tour',
  attribution_version  integer NOT NULL,
  member_id            uuid REFERENCES app_user (id),
  state                text NOT NULL CHECK (state IN ('estimated', 'eligible', 'held', 'not_eligible')),
  reason               text NOT NULL,
  basis                bigint NOT NULL CHECK (basis >= 0),
  evidence             jsonb NOT NULL,
  rule                 text NOT NULL,
  at                   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX attribution_eligibility_ix ON attribution_eligibility (booking_id, line_key, id DESC);
CREATE INDEX attribution_eligibility_member_ix ON attribution_eligibility (member_id, at);
CREATE TRIGGER attribution_eligibility_append_only BEFORE UPDATE OR DELETE ON attribution_eligibility FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
CREATE TRIGGER attribution_eligibility_no_truncate BEFORE TRUNCATE ON attribution_eligibility FOR EACH STATEMENT EXECUTE FUNCTION forbid_update_delete();

-- 8. Compliance holds on a Member's credits or on one booking's credit.
CREATE TABLE programme_hold (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id     uuid REFERENCES app_user (id),
  booking_id    uuid REFERENCES booking (id),
  reason        text NOT NULL CHECK (length(reason) >= 3),
  placed_by     uuid NOT NULL REFERENCES app_user (id),
  placed_at     timestamptz NOT NULL DEFAULT now(),
  released_by   uuid REFERENCES app_user (id),
  released_at   timestamptz,
  release_note  text,
  CHECK (member_id IS NOT NULL OR booking_id IS NOT NULL)
);
CREATE INDEX programme_hold_open_ix ON programme_hold (member_id, booking_id) WHERE released_at IS NULL;

-- 9. Questions and disputes from Members and Freelancers, answered by a different person.
CREATE TABLE programme_dispute (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number             text NOT NULL UNIQUE,
  programme          text NOT NULL CHECK (programme IN ('member', 'freelancer')),
  raised_by          uuid NOT NULL REFERENCES app_user (id),
  subject            text NOT NULL CHECK (subject IN ('credit', 'missing_sale', 'eligibility', 'work', 'fee', 'other')),
  booking_id         uuid REFERENCES booking (id),
  booking_reference  text NOT NULL DEFAULT '',     -- as the person typed it (a sale they think is missing)
  assignment_id      uuid,
  message            text NOT NULL CHECK (length(message) BETWEEN 5 AND 2000),
  status             text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'answered', 'closed')),
  answer             text,
  answered_by        uuid REFERENCES app_user (id),
  answered_at        timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (answered_by IS NULL OR answered_by <> raised_by)
);
CREATE SEQUENCE programme_dispute_seq;
CREATE INDEX programme_dispute_ix ON programme_dispute (programme, status, created_at);

-- 10. Freelancer assignments: scope and fee set by one person, work accepted by a reviewer, the fee approved by a
--     person who neither created the assignment nor did the work. Approved fees are Phase 6 payables, not paid here.
CREATE SEQUENCE work_assignment_seq;
CREATE TABLE work_assignment (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number            text NOT NULL UNIQUE,
  freelancer_id     uuid NOT NULL REFERENCES app_user (id),
  title             text NOT NULL CHECK (length(title) BETWEEN 3 AND 120),
  scope             text NOT NULL CHECK (length(scope) BETWEEN 5 AND 4000),
  fee               bigint NOT NULL CHECK (fee >= 0),     -- paise
  due_date          date,
  booking_id        uuid REFERENCES booking (id),        -- optional: the booking the work is for (reference only)
  status            text NOT NULL CHECK (status IN ('offered', 'declined', 'in_progress', 'submitted', 'revision', 'completed', 'approved', 'fee_rejected', 'cancelled')),
  created_by        uuid NOT NULL REFERENCES app_user (id),
  reviewed_by       uuid REFERENCES app_user (id),
  reviewed_at       timestamptz,
  fee_decided_by    uuid REFERENCES app_user (id),
  fee_decided_at    timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (created_by <> freelancer_id),
  CHECK (reviewed_by IS NULL OR reviewed_by <> freelancer_id),
  CHECK (fee_decided_by IS NULL OR (fee_decided_by <> created_by AND fee_decided_by <> freelancer_id))
);
CREATE INDEX work_assignment_freelancer_ix ON work_assignment (freelancer_id, created_at DESC);
CREATE INDEX work_assignment_status_ix ON work_assignment (status, created_at);

CREATE TABLE work_event (
  id             bigserial PRIMARY KEY,
  assignment_id  uuid NOT NULL REFERENCES work_assignment (id),
  kind           text NOT NULL CHECK (kind IN ('offered', 'accepted', 'declined', 'submitted', 'revision', 'completed', 'scope_changed', 'fee_approved', 'fee_rejected', 'cancelled')),
  actor_id       uuid REFERENCES app_user (id),
  note           text NOT NULL DEFAULT '',
  evidence       text NOT NULL DEFAULT '',     -- a link or a short description of what was delivered
  details        jsonb NOT NULL DEFAULT '{}',  -- scope and fee before and after a change
  at             timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX work_event_ix ON work_event (assignment_id, id);
CREATE TRIGGER work_event_append_only BEFORE UPDATE OR DELETE ON work_event FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
CREATE TRIGGER work_event_no_truncate BEFORE TRUNCATE ON work_event FOR EACH STATEMENT EXECUTE FUNCTION forbid_update_delete();

ALTER TABLE programme_dispute ADD CONSTRAINT programme_dispute_assignment_fk FOREIGN KEY (assignment_id) REFERENCES work_assignment (id);

-- 11. Bookings already checked out that followed a share link (0.21.0) are credited from that link, frozen now.
INSERT INTO sale_attribution (booking_id, line_key, version_no, member_id, source, rule, candidates, self_purchase)
SELECT s.booking_id, 'tour', 1, s.member_id, 'link', 'backfill-0.24 from ' || s.rule,
       jsonb_build_array(jsonb_build_object('source', 'link', 'memberId', s.member_id, 'valid', true, 'outcome', 'won', 'openedAt', s.opened_at)),
       s.self_share
  FROM booking_share s JOIN booking b ON b.id = s.booking_id
 WHERE b.status NOT IN ('held', 'hold_expired')
ON CONFLICT DO NOTHING;

-- 12. Every other booking already checked out gets an unattributed version 1, so staff can find it in the
--     unattributed list and correct it when a Member shows they made the sale.
INSERT INTO sale_attribution (booking_id, line_key, version_no, member_id, source, rule, candidates)
SELECT b.id, 'tour', 1, NULL, 'none', 'backfill-0.24 none', '[]'::jsonb
  FROM booking b
 WHERE b.status NOT IN ('held', 'hold_expired')
   AND NOT EXISTS (SELECT 1 FROM sale_attribution a WHERE a.booking_id = b.id)
ON CONFLICT DO NOTHING;
