-- 0010_trust_pages: 0.10.0 "trust and legal pages" (website plan W1; owner, 14 Dec 2026: "Keep dummy now, I'll update
-- later" for the legal details; DEC-20). Additive only: new permissions, tables and a nullable column, so 0.9.x keeps
-- running on this schema.
--   site_page_version  versioned website pages (about, help, legal). A draft is written by someone with
--                      site.pages.edit, submitted, and published or returned by a different person with
--                      site.pages.publish. The public sees the newest published version whose effective date has come;
--                      before any is published, the standard text built into the release (version 0).
--   grievance          complaints from the public (Consumer Protection (Direct Selling) Rules, 2021): a ticket number
--                      at once, an acknowledgement due within grievance_ack_hours and a resolution within
--                      grievance_resolve_days (website settings, defaults 48 hours and 30 days).
--   grievance_event    what happened to a complaint, in order; the public notes are shown on the tracking page.
--   notification.grievance_id  complaint emails go through the same outbox as booking emails.
-- Legal identity texts (company name, offices, officers) are website settings with marked placeholder defaults in code.

INSERT INTO permission (code, module, label, phase) VALUES
  ('site.pages.edit', 'Website pages', 'Draft website pages (legal, help, about)', 2),
  ('site.pages.publish', 'Website pages', 'Publish or return website pages (not your own draft)', 2);

-- Who does what by default: office Admins and Developers draft pages; the Owner and the Independent approver publish.
-- A Developer may publish too (as with tours, DEC-18), but never a version they edited or submitted (service rule).
INSERT INTO permission_set_grant (version_id, permission_code)
SELECT v.id, x.code
  FROM permission_set s JOIN permission_set_version v ON v.set_id = s.id AND v.status = 'published'
  JOIN (VALUES ('admin', 'site.pages.edit'), ('developer', 'site.pages.edit'), ('developer', 'site.pages.publish'),
               ('owner', 'site.pages.publish'), ('independent_approver', 'site.pages.publish')) AS x (set_code, code) ON x.set_code = s.code
ON CONFLICT DO NOTHING;

CREATE TABLE site_page_version (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug           text NOT NULL CHECK (slug ~ '^[a-z0-9-]{2,60}$'),
  version_no     integer NOT NULL CHECK (version_no > 0),
  title          text NOT NULL,
  body           text NOT NULL,
  effective_date date NOT NULL,
  status         text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'published', 'returned')),
  edited_by      uuid REFERENCES app_user (id),
  submitted_by   uuid REFERENCES app_user (id),
  submit_note    text NOT NULL DEFAULT '',
  decided_by     uuid REFERENCES app_user (id),
  decision_note  text NOT NULL DEFAULT '',
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  decided_at     timestamptz,
  UNIQUE (slug, version_no)
);
-- At most one open (draft or submitted) version per page.
CREATE UNIQUE INDEX site_page_one_open ON site_page_version (slug) WHERE status IN ('draft', 'submitted');

CREATE TABLE grievance (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket            text NOT NULL UNIQUE,
  name              text NOT NULL,
  email             text NOT NULL,
  phone             text NOT NULL DEFAULT '',
  category          text NOT NULL,
  booking_reference text NOT NULL DEFAULT '',
  message           text NOT NULL,
  status            text NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'acknowledged', 'resolved')),
  created_at        timestamptz NOT NULL DEFAULT now(),
  ack_due_at        timestamptz NOT NULL,
  resolve_due_at    timestamptz NOT NULL,
  acknowledged_at   timestamptz,
  acknowledged_by   uuid REFERENCES app_user (id),
  resolved_at       timestamptz,
  resolved_by       uuid REFERENCES app_user (id)
);
CREATE INDEX grievance_open ON grievance (status, created_at);

CREATE TABLE grievance_event (
  id           bigserial PRIMARY KEY,
  grievance_id uuid NOT NULL REFERENCES grievance (id),
  status       text NOT NULL,
  public_text  text NOT NULL,
  actor_id     uuid REFERENCES app_user (id),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX grievance_event_by ON grievance_event (grievance_id, id);

ALTER TABLE notification ADD COLUMN grievance_id uuid REFERENCES grievance (id);
