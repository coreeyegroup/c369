-- 0004_sign_in_options: sign in with member ID, mobile number, email or user ID; temporary passwords that must be
-- changed; optional two-step sign-in (authenticator app) with recovery codes. Owner decision 13 Dec 2026 (DEC-14).
-- Additive: new nullable columns and tables; email becomes optional (an account needs email, mobile or user ID).
-- Never edit after merge; add a new numbered file instead.

ALTER TABLE app_user ALTER COLUMN email DROP NOT NULL;

ALTER TABLE app_user
  ADD COLUMN username             text CHECK (username ~ '^[a-z][a-z0-9._-]{2,39}$' AND username !~ '^m[0-9]+$'),
  ADD COLUMN mobile               text CHECK (mobile ~ '^\+[1-9][0-9]{7,14}$'),            -- E.164, e.g. +919876543210
  ADD COLUMN member_code          text CHECK (member_code ~ '^M[0-9]{6,}$'),               -- given with the Member role
  ADD COLUMN must_change_password boolean NOT NULL DEFAULT false,                          -- temporary password set by staff
  ADD COLUMN password_changed_at  timestamptz,
  ADD COLUMN totp_secret          text,                                                    -- encrypted (AES-256-GCM, DATA_KEY)
  ADD COLUMN totp_enabled_at      timestamptz,                                             -- NULL: two-step sign-in off
  ADD COLUMN totp_last_step       bigint,                                                  -- stops a code being used twice
  ADD CONSTRAINT app_user_has_login CHECK (email IS NOT NULL OR username IS NOT NULL OR mobile IS NOT NULL);

CREATE UNIQUE INDEX app_user_username_key ON app_user (username);
CREATE UNIQUE INDEX app_user_mobile_key ON app_user (mobile);
CREATE UNIQUE INDEX app_user_member_code_key ON app_user (member_code);

-- Member IDs are never reused, even when the Member role is removed.
CREATE SEQUENCE member_code_seq START 1;

-- Existing Members get their IDs now, oldest first.
UPDATE app_user u SET member_code = 'M' || lpad(nextval('member_code_seq')::text, 6, '0')
  FROM (SELECT x.id FROM app_user x WHERE EXISTS (SELECT 1 FROM user_role r WHERE r.user_id = x.id AND r.role_code = 'member')
         ORDER BY x.created_at, x.id) m
 WHERE u.id = m.id;

-- Recovery codes for two-step sign-in: only a SHA-256 is stored; each works once.
CREATE TABLE mfa_recovery_code (
  user_id    uuid NOT NULL REFERENCES app_user (id),
  code_hash  bytea NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, code_hash)
);

-- Between "password right" and "code right": a short-lived challenge held in an HttpOnly cookie (hash stored).
CREATE TABLE login_challenge (
  token_hash  bytea PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES app_user (id),
  expires_at  timestamptz NOT NULL,
  attempts    integer NOT NULL DEFAULT 0,
  used_at     timestamptz
);
