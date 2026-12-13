-- 0006_permission_options: the five permission options the owner settled on 13 Dec 2026 ("keep standard as default
-- and keep all options open", DEC-16). Each option is built and switchable; the values below are the defaults.
--   1. Owner role and built-in set above Office administrator (final approvals, access approvals).
--   2. Scopes on access: all, region, branch, own records. Enabled by default: all and own.
--   3. Amount limits: per permission in a set version (paise), and "above this amount the Owner approves".
--   4. Eligible mode: some permissions work only while activated (two-step code + reason, up to N hours).
--   5. Two-step sign-in required for the permissions in a list (default: every approve, release and reveal).
-- Settings live in access_setting (changed through the API, audited), not in code.
-- Additive: new tables and columns, a wider CHECK; 0.5.0 code keeps working on this schema. Never edit after merge.

-- 1. Owner, and the Payout releaser set the structure listed as new.
INSERT INTO role (code, name, privileged, description) VALUES
  ('owner', 'Owner', true, 'Business owner: final approvals, access approvals, business settings. Given only by a Developer or the server command line.'),
  ('payout_releaser', 'Payout releaser', true, 'Releases approved payout batches to the bank; cannot prepare or approve them.');

INSERT INTO permission_set (code, name, description, role_code, built_in) VALUES
  ('owner', 'Owner', 'Final approvals, access approvals and business settings; reads everything.', 'owner', true),
  ('payout_releaser', 'Payout releaser', 'Releases approved payout batches; eligible mode with two-step sign-in by default.', 'payout_releaser', true);

INSERT INTO permission_set_version (set_id, version_no, status, note, decided_at)
SELECT id, 1, 'published', 'Built in (migration 0006)', now() FROM permission_set WHERE code IN ('owner', 'payout_releaser');

-- Owner: every read and every approval, access approvals and removal, audit, settings. Never prepare or release.
INSERT INTO permission_set_grant (version_id, permission_code)
SELECT v.id, p.code
  FROM permission_set s JOIN permission_set_version v ON v.set_id = s.id AND v.version_no = 1
  JOIN permission p ON p.code ~ '\.(read|approve)$'
                    OR p.code IN ('access.assignments.revoke', 'audit.export', 'system.settings.configure')
 WHERE s.code = 'owner';

INSERT INTO permission_set_grant (version_id, permission_code)
SELECT v.id, unnest(ARRAY['payouts.read', 'payouts.batch.release'])
  FROM permission_set s JOIN permission_set_version v ON v.set_id = s.id AND v.version_no = 1
 WHERE s.code = 'payout_releaser';

-- 2. Scopes. scope_ref names the region or branch; NULL for all and own.
ALTER TABLE access_assignment DROP CONSTRAINT access_assignment_scope_check;
ALTER TABLE access_assignment ADD CONSTRAINT access_assignment_scope_check CHECK (scope IN ('all', 'region', 'branch', 'own'));
ALTER TABLE access_assignment ADD COLUMN scope_ref text CHECK (scope_ref IS NULL OR length(scope_ref) BETWEEN 1 AND 80);
ALTER TABLE access_assignment ADD CONSTRAINT access_assignment_scope_ref_needed
  CHECK ((scope IN ('region', 'branch')) = (scope_ref IS NOT NULL));

-- 4. Eligible mode per assignment (the eligible_permissions setting covers permissions from roles too).
ALTER TABLE access_assignment ADD COLUMN mode text NOT NULL DEFAULT 'always' CHECK (mode IN ('always', 'eligible'));

-- Fail closed on a code rollback: an approved assignment that is eligible or narrower than "all" is stored as
-- 'conditional', never 'active'. 0.5.0 reads only 'active', so after a rollback such access gives nothing (it never
-- widens to always-on, all-records access). 0.6.0 reads both and applies mode and scope.
ALTER TABLE access_assignment DROP CONSTRAINT access_assignment_status_check;
ALTER TABLE access_assignment ADD CONSTRAINT access_assignment_status_check CHECK (status IN ('pending', 'active', 'conditional', 'rejected', 'revoked', 'expired'));
ALTER TABLE access_assignment ADD CONSTRAINT access_assignment_conditional_check CHECK (status <> 'active' OR (mode = 'always' AND scope = 'all'));
CREATE UNIQUE INDEX access_assignment_open_any_ux ON access_assignment (user_id, set_id) WHERE status IN ('pending', 'active', 'conditional');
CREATE INDEX access_assignment_conditional_ix ON access_assignment (user_id) WHERE status = 'conditional';

-- 3. Amount limit per permission in a set version, in paise. NULL: no limit of its own.
ALTER TABLE permission_set_grant ADD COLUMN max_amount_paise bigint CHECK (max_amount_paise IS NULL OR max_amount_paise > 0);

-- Settings for the options, with their defaults.
CREATE TABLE access_setting (
  key         text PRIMARY KEY,
  value       jsonb NOT NULL,
  updated_by  uuid REFERENCES app_user (id),        -- NULL: set by a migration
  updated_at  timestamptz NOT NULL DEFAULT now()
);

INSERT INTO access_setting (key, value) VALUES
  ('scope_levels', '["all", "own"]'),
  ('owner_approval_above_paise', '5000000'),                                   -- ₹50,000
  ('owner_approval_permissions', '["refunds.approve", "payouts.batch.approve"]'),
  ('eligible_permissions', '["payouts.batch.release"]'),
  ('activation_max_hours', '8');
INSERT INTO access_setting (key, value)
SELECT 'two_step_required', coalesce(jsonb_agg(code ORDER BY code), '[]'::jsonb) FROM permission WHERE code ~ '\.(approve|release|reveal)$';

-- 4. Activations: a person turns on their eligible permissions for a while, with a two-step code and a reason.
CREATE TABLE access_activation (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES app_user (id),
  started_at  timestamptz NOT NULL DEFAULT now(),
  until       timestamptz NOT NULL,
  reason      text NOT NULL CHECK (length(reason) >= 3),
  ended_at    timestamptz,
  CHECK (until > started_at AND until <= started_at + interval '24 hours')
);
CREATE INDEX access_activation_user_ix ON access_activation (user_id, until);
