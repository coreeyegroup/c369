-- 0012_private_enquiry: 0.15.0 "noir and gold redesign with Private Travel & Experiences" (owner, 14 Dec 2026; DEC-25).
-- Additive only: two new tables, so 0.14.x keeps running on this schema and a code rollback stays safe.
--   enquiry        a private consultation request from the public Private Travel page (later other services), worked
--                  by the staff desk. Holds only what the visitor chose to give; no payment or booking data.
--   enquiry_event  what happened to an enquiry, in order, with the staff member and their note (internal only).
-- Who may see and work them: the existing cases.read and cases.update permissions (support, compliance, auditor read),
-- the same as complaints. The page texts are Website settings with standard defaults in the code; no rows needed.

CREATE TABLE enquiry (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference    text NOT NULL UNIQUE,
  service      text NOT NULL DEFAULT 'private_travel',
  status       text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_progress', 'closed')),
  name         text NOT NULL,
  email        text NOT NULL,
  phone        text NOT NULL DEFAULT '',
  contact_way  text NOT NULL DEFAULT 'email' CHECK (contact_way IN ('phone', 'whatsapp', 'email')),
  interest     text NOT NULL DEFAULT '',
  destinations text NOT NULL DEFAULT '',
  timing       text NOT NULL DEFAULT '',
  travellers   integer CHECK (travellers IS NULL OR travellers BETWEEN 1 AND 500),
  message      text NOT NULL,
  consent_at   timestamptz NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX enquiry_open ON enquiry (status, created_at);

CREATE TABLE enquiry_event (
  id          bigserial PRIMARY KEY,
  enquiry_id  uuid NOT NULL REFERENCES enquiry (id),
  status      text NOT NULL,
  note        text NOT NULL,
  actor_id    uuid REFERENCES app_user (id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX enquiry_event_by ON enquiry_event (enquiry_id, id);
