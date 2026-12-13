-- 0005_permission_sets: who may read, write and approve what (owner request 13 Dec 2026, DEC-15).
-- Permissions are a catalogue defined in code (packages/contracts PERMISSION_CATALOGUE; a test keeps this table equal).
-- Permission sets bundle permissions; built-in sets mirror today's staff roles (given by role grants, unchanged);
-- custom sets are versioned and published only after a second person approves; custom sets reach a person through
-- an access assignment that a second person approves, with an optional end date.
-- Additive: new tables only; user_role keeps working. Never edit after merge.

CREATE TABLE permission (
  code    text PRIMARY KEY CHECK (code ~ '^[a-z]+(\.[a-z]+)+$'),
  module  text NOT NULL,
  label   text NOT NULL,
  phase   integer NOT NULL      -- build-plan phase whose endpoints use it
);

INSERT INTO permission (code, module, label, phase) VALUES
  ('access.users.read', 'Accounts and access', 'Find and view accounts', 1),
  ('access.users.create', 'Accounts and access', 'Create accounts', 1),
  ('access.users.update', 'Accounts and access', 'Disable, enable, reset passwords and two-step sign-in', 1),
  ('access.roles.grant', 'Accounts and access', 'Give and remove built-in roles', 1),
  ('access.sets.read', 'Accounts and access', 'View permission sets and effective access', 1),
  ('access.sets.draft', 'Accounts and access', 'Draft and submit permission sets', 1),
  ('access.sets.approve', 'Accounts and access', 'Approve or reject permission sets (not your own)', 1),
  ('access.assignments.request', 'Accounts and access', 'Request a permission set for a person', 1),
  ('access.assignments.approve', 'Accounts and access', 'Approve or reject access requests (not your own)', 1),
  ('access.assignments.revoke', 'Accounts and access', 'Remove a person’s permission set', 1),
  ('accounts.record.read', 'Accounts and access', 'Open any one account by its ID (support lookups)', 1),
  ('audit.read', 'Audit log', 'Read the audit log', 1),
  ('audit.export', 'Audit log', 'Export the audit log', 1),
  ('system.status.read', 'System and settings', 'View system status and releases', 1),
  ('system.settings.configure', 'System and settings', 'Change technical settings', 1),
  ('members.profile.read', 'Members', 'View Member profiles', 4),
  ('members.profile.update', 'Members', 'Edit Member profiles', 4),
  ('members.enrolment.create', 'Members', 'Enrol Members', 4),
  ('members.agreement.approve', 'Members', 'Approve Member agreements', 4),
  ('members.status.suspend', 'Members', 'Suspend or reinstate Members', 4),
  ('members.bank.reveal', 'Members', 'See full bank, PAN and Aadhaar details', 4),
  ('members.kyc.read', 'Member KYC', 'View KYC status', 4),
  ('members.kyc.update', 'Member KYC', 'Collect and update KYC documents', 4),
  ('members.kyc.approve', 'Member KYC', 'Approve KYC', 4),
  ('members.kyc.reveal', 'Member KYC', 'Open KYC documents', 4),
  ('customers.read', 'Customers', 'View customers (masked)', 2),
  ('customers.update', 'Customers', 'Edit customers', 2),
  ('customers.reveal', 'Customers', 'See full mobile, email and ID documents', 2),
  ('customers.export', 'Customers', 'Export customer lists', 2),
  ('catalog.read', 'Tour catalogue', 'View tours, departures and prices', 2),
  ('catalog.tours.update', 'Tour catalogue', 'Edit tours', 2),
  ('catalog.departures.update', 'Tour catalogue', 'Edit departures and seats', 2),
  ('catalog.prices.approve', 'Tour catalogue', 'Approve prices', 2),
  ('catalog.publish', 'Tour catalogue', 'Publish tours to the website', 2),
  ('catalog.costs.reveal', 'Tour catalogue', 'See supplier costs and margins', 2),
  ('bookings.read', 'Bookings and orders', 'View bookings', 2),
  ('bookings.create', 'Bookings and orders', 'Create bookings for customers', 2),
  ('bookings.update', 'Bookings and orders', 'Change bookings', 2),
  ('bookings.cancel.approve', 'Bookings and orders', 'Approve cancellations', 3),
  ('payments.read', 'Payments and refunds', 'View payments', 3),
  ('refunds.request', 'Payments and refunds', 'Request refunds', 3),
  ('refunds.approve', 'Payments and refunds', 'Approve refunds', 3),
  ('suppliers.read', 'Suppliers', 'View suppliers', 3),
  ('suppliers.update', 'Suppliers', 'Edit suppliers and allotments', 3),
  ('suppliers.contracts.approve', 'Suppliers', 'Approve supplier contracts', 3),
  ('attribution.read', 'Attribution', 'View which Member a sale is credited to', 4),
  ('attribution.links.manage', 'Attribution', 'Manage referral links and codes', 4),
  ('attribution.override.approve', 'Attribution', 'Approve attribution corrections', 4),
  ('plans.read', 'Commission plans', 'View commission plans', 5),
  ('plans.draft', 'Commission plans', 'Draft and simulate plans', 5),
  ('plans.approve', 'Commission plans', 'Approve and publish plans', 5),
  ('earnings.read', 'Earnings and adjustments', 'View earnings', 5),
  ('adjustments.request', 'Earnings and adjustments', 'Request earning adjustments', 5),
  ('adjustments.approve', 'Earnings and adjustments', 'Approve earning adjustments', 5),
  ('payouts.read', 'Payouts', 'View payout batches', 6),
  ('payouts.batch.prepare', 'Payouts', 'Prepare payout batches', 6),
  ('payouts.batch.approve', 'Payouts', 'Approve payout batches', 6),
  ('payouts.batch.release', 'Payouts', 'Release approved batches to the bank', 6),
  ('ledger.read', 'Finance and ledger', 'View the ledger', 6),
  ('ledger.journal.prepare', 'Finance and ledger', 'Prepare journals', 6),
  ('ledger.journal.post', 'Finance and ledger', 'Post journals', 6),
  ('ledger.period.close', 'Finance and ledger', 'Close accounting periods', 6),
  ('freelancers.read', 'Freelancers and work fees', 'View Freelancers', 6),
  ('workorders.create', 'Freelancers and work fees', 'Create work orders', 6),
  ('workfees.approve', 'Freelancers and work fees', 'Approve work fees', 6),
  ('cases.read', 'Support and grievances', 'View cases', 3),
  ('cases.update', 'Support and grievances', 'Work on cases', 3),
  ('cases.close', 'Support and grievances', 'Close cases', 3),
  ('grievances.escalate', 'Support and grievances', 'Escalate grievances', 4),
  ('compliance.read', 'Compliance and holds', 'View compliance holds and flags', 4),
  ('holds.place', 'Compliance and holds', 'Place holds', 4),
  ('holds.release', 'Compliance and holds', 'Release holds', 4);


CREATE TABLE permission_set (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code         text NOT NULL UNIQUE CHECK (code ~ '^[a-z][a-z0-9_]{1,59}$'),
  name         text NOT NULL UNIQUE CHECK (length(name) BETWEEN 3 AND 80),
  description  text NOT NULL DEFAULT '',
  built_in     boolean NOT NULL DEFAULT false,
  role_code    text UNIQUE REFERENCES role (code),       -- built-in sets: the role that carries them
  status       text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired')),
  created_by   uuid REFERENCES app_user (id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (built_in = (role_code IS NOT NULL))
);

CREATE TABLE permission_set_version (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  set_id         uuid NOT NULL REFERENCES permission_set (id),
  version_no     integer NOT NULL,
  status         text NOT NULL CHECK (status IN ('submitted', 'published', 'superseded', 'rejected')),
  note           text,
  submitted_by   uuid REFERENCES app_user (id),             -- NULL: created by this migration
  submitted_at   timestamptz NOT NULL DEFAULT now(),
  decided_by     uuid REFERENCES app_user (id),
  decided_at     timestamptz,
  decision_note  text,
  UNIQUE (set_id, version_no),
  CHECK (decided_by IS NULL OR submitted_by IS NULL OR decided_by <> submitted_by)   -- nobody approves their own
);
CREATE UNIQUE INDEX permission_set_version_published_ux ON permission_set_version (set_id) WHERE status = 'published';
CREATE UNIQUE INDEX permission_set_version_open_ux ON permission_set_version (set_id) WHERE status = 'submitted';

CREATE TABLE permission_set_grant (
  version_id       uuid NOT NULL REFERENCES permission_set_version (id),
  permission_code  text NOT NULL REFERENCES permission (code),
  PRIMARY KEY (version_id, permission_code)
);

CREATE TABLE access_assignment (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES app_user (id),
  set_id         uuid NOT NULL REFERENCES permission_set (id),
  scope          text NOT NULL DEFAULT 'all' CHECK (scope IN ('all')),   -- region, branch, own records: later
  valid_from     timestamptz NOT NULL DEFAULT now(),
  valid_to       timestamptz,                                             -- NULL: no end date
  status         text NOT NULL CHECK (status IN ('pending', 'active', 'rejected', 'revoked', 'expired')),  -- expired: closed after its last day
  reason         text NOT NULL CHECK (length(reason) >= 3),
  requested_by   uuid NOT NULL REFERENCES app_user (id),
  requested_at   timestamptz NOT NULL DEFAULT now(),
  decided_by     uuid REFERENCES app_user (id),
  decided_at     timestamptz,
  decision_note  text,
  revoked_by     uuid REFERENCES app_user (id),
  revoked_at     timestamptz,
  CHECK (valid_to IS NULL OR valid_to > valid_from),
  -- The approver is never the requester nor the person who gets the access.
  CHECK (decided_by IS NULL OR (decided_by <> requested_by AND decided_by <> user_id))
);
CREATE UNIQUE INDEX access_assignment_open_ux ON access_assignment (user_id, set_id) WHERE status IN ('pending', 'active');
CREATE INDEX access_assignment_user_ix ON access_assignment (user_id) WHERE status = 'active';

-- Built-in sets, one per staff role, published as version 1.
INSERT INTO permission_set (code, name, description, role_code, built_in) SELECT v.code, v.name, v.description, v.role_code, true FROM (VALUES
  ('developer', 'Developer', 'System owner: technical settings, every account and permission set, the audit log.', 'developer'),
  ('admin', 'Office administrator', 'Office staff accounts and access; cannot give Admin or Developer.', 'admin'),
  ('booking_operator', 'Booking desk', 'Tours, departures and bookings.', 'booking_operator'),
  ('supplier_operator', 'Supplier desk', 'Suppliers, allotments and confirmations.', 'supplier_operator'),
  ('support', 'Support', 'Customer, Member and Freelancer cases; personal data masked.', 'support'),
  ('compliance', 'Compliance', 'Holds, grievances, KYC approval, audit log.', 'compliance'),
  ('plan_author', 'Plan author', 'Drafts and simulates commission plans; cannot approve them.', 'plan_author'),
  ('finance_preparer', 'Finance preparer', 'Prepares refunds, payout batches, adjustments and journals; cannot approve them.', 'finance_preparer'),
  ('independent_approver', 'Independent approver', 'Approves what someone else prepared: plans, refunds, payouts, journals, prices, contracts.', 'independent_approver'),
  ('auditor', 'Auditor', 'Reads everything, changes nothing; personal data masked.', 'auditor')
) AS v (code, name, description, role_code);

INSERT INTO permission_set_version (set_id, version_no, status, note, decided_at)
SELECT id, 1, 'published', 'Built in (migration 0005)', now() FROM permission_set WHERE built_in;

INSERT INTO permission_set_grant (version_id, permission_code)
SELECT v.id, unnest(b.perms)
  FROM (VALUES
  ('developer', ARRAY['access.users.read', 'access.users.create', 'access.users.update', 'access.roles.grant', 'access.sets.read', 'access.sets.draft', 'access.sets.approve', 'access.assignments.request', 'access.assignments.approve', 'access.assignments.revoke', 'accounts.record.read', 'audit.read', 'audit.export', 'system.status.read', 'system.settings.configure']),
  ('admin', ARRAY['access.users.read', 'access.users.create', 'access.users.update', 'access.roles.grant', 'access.sets.read', 'access.sets.draft', 'access.sets.approve', 'access.assignments.request', 'access.assignments.approve', 'access.assignments.revoke', 'accounts.record.read', 'audit.read', 'system.status.read']),
  ('booking_operator', ARRAY['catalog.read', 'catalog.tours.update', 'catalog.departures.update', 'bookings.read', 'bookings.create', 'bookings.update', 'customers.read', 'suppliers.read']),
  ('supplier_operator', ARRAY['suppliers.read', 'suppliers.update', 'catalog.read', 'bookings.read']),
  ('support', ARRAY['cases.read', 'cases.update', 'cases.close', 'customers.read', 'bookings.read', 'members.profile.read', 'accounts.record.read']),
  ('compliance', ARRAY['compliance.read', 'holds.place', 'holds.release', 'grievances.escalate', 'cases.read', 'members.kyc.read', 'members.kyc.approve', 'members.profile.read', 'attribution.read', 'audit.read', 'accounts.record.read', 'access.users.read']),
  ('plan_author', ARRAY['plans.read', 'plans.draft', 'earnings.read']),
  ('finance_preparer', ARRAY['payments.read', 'refunds.request', 'payouts.read', 'payouts.batch.prepare', 'ledger.read', 'ledger.journal.prepare', 'adjustments.request', 'earnings.read']),
  ('independent_approver', ARRAY['plans.read', 'plans.approve', 'refunds.approve', 'payouts.read', 'payouts.batch.approve', 'ledger.read', 'ledger.journal.post', 'adjustments.approve', 'earnings.read', 'workfees.approve', 'catalog.prices.approve', 'members.agreement.approve', 'suppliers.contracts.approve', 'attribution.override.approve', 'bookings.cancel.approve']),
  ('auditor', ARRAY['access.sets.read', 'access.users.read', 'accounts.record.read', 'attribution.read', 'audit.read', 'bookings.read', 'cases.read', 'catalog.read', 'compliance.read', 'customers.read', 'earnings.read', 'freelancers.read', 'ledger.read', 'members.kyc.read', 'members.profile.read', 'payments.read', 'payouts.read', 'plans.read', 'suppliers.read', 'system.status.read'])
  ) AS b (role_code, perms)
  JOIN permission_set s ON s.role_code = b.role_code
  JOIN permission_set_version v ON v.set_id = s.id AND v.version_no = 1;
