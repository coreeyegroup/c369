-- 0002_identity: accounts, roles, sessions (build plan Phase 1: sign-in, session controls, role authorization).
-- Never edit after merge; add a new numbered file instead.

-- Roles are reference data: code is the stable key used in code and grants.
CREATE TABLE role (
  code        text PRIMARY KEY CHECK (code ~ '^[a-z_]+$'),
  name        text NOT NULL,
  privileged  boolean NOT NULL,          -- staff roles: MFA required before production use (build plan Phase 1)
  description text NOT NULL
);

INSERT INTO role (code, name, privileged, description) VALUES
  ('customer',             'Customer',             false, 'Buys tours, products and services. Never needs to join anything.'),
  ('member',               'Member',               false, 'Earns published commissions on attributed, verified retail sales.'),
  ('freelancer',           'Freelancer',           false, 'Earns separately approved work fees for assigned work.'),
  ('booking_operator',     'Booking operator',     true,  'Publishes departures, handles bookings and supplier confirmation.'),
  ('supplier_operator',    'Supplier operator',    true,  'Manages supplier allotments, manifests and confirmations.'),
  ('support',              'Support',              true,  'Handles customer, Member and Freelancer cases.'),
  ('compliance',           'Compliance',           true,  'Reviews holds, fraud, grievances and plan compliance.'),
  ('plan_author',          'Plan author',          true,  'Drafts and simulates commission plans; cannot approve own plans.'),
  ('finance_preparer',     'Finance preparer',     true,  'Prepares settlements, refunds and payout batches.'),
  ('independent_approver', 'Independent approver', true,  'Approves plans and payout batches prepared by someone else.'),
  ('auditor',              'Auditor',              true,  'Read-only access to records and the audit trail.'),
  ('admin',                'Administrator',        true,  'Manages accounts and role grants; cannot grant roles to self.');

CREATE TABLE app_user (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email            text NOT NULL CHECK (email = lower(email) AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  display_name     text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  password_hash    text NOT NULL,                         -- scrypt$N$r$p$salt$hash (base64url)
  status           text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  failed_logins    integer NOT NULL DEFAULT 0,
  locked_until     timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX app_user_email_key ON app_user (email);

-- Current grants. History of every grant and revoke is in audit_event.
CREATE TABLE user_role (
  user_id     uuid NOT NULL REFERENCES app_user (id),
  role_code   text NOT NULL REFERENCES role (code),
  granted_by  uuid REFERENCES app_user (id),              -- NULL: self-registration or server command line
  granted_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_code),
  CHECK (granted_by IS NULL OR granted_by <> user_id)     -- nobody grants a role to themselves
);

-- Sessions: only a SHA-256 of the cookie token is stored, so a database read cannot sign anyone in.
CREATE TABLE user_session (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  token_hash    bytea NOT NULL UNIQUE,
  user_id       uuid NOT NULL REFERENCES app_user (id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,                     -- absolute limit
  revoked_at    timestamptz,
  ip            text,
  user_agent    text
);
CREATE INDEX user_session_user_idx ON user_session (user_id) WHERE revoked_at IS NULL;
