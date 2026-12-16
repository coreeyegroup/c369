-- 0016_share_links: 0.21.0 share links (owner, 16 Dec 2026: "people connecting people", finish share-link tracking; DEC-31).
-- Why: a Member shares a journey with a link; when the person who opened it books within the window, the booking
--      records, once, which Member shared it. This is the attribution evidence the blueprint asks to freeze at booking
--      creation (one primary Member per line; corrections only by a controlled adjustment later).
-- Must never: change a price, create money or points, or be written for enrolment, recruitment or placement. No
--      commission is calculated here; Phase 2 rules read this record later. Rows are never updated or deleted.
-- Additive only: 0.20.0 runs unchanged on this schema.

-- One share code per person (made when a Member first asks for their link).
CREATE TABLE share_code (
  user_id    uuid PRIMARY KEY REFERENCES app_user (id),
  code       text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9]{8}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- The frozen record that a booking followed a shared link. One per booking, written in the same transaction as the
-- hold. self_share marks a Member booking through their own link (kept as evidence; never eligible for an award).
CREATE TABLE booking_share (
  booking_id  uuid PRIMARY KEY REFERENCES booking (id),
  member_id   uuid NOT NULL REFERENCES app_user (id),
  code        text NOT NULL,
  opened_at   timestamptz NOT NULL,              -- when the visitor opened the link (from the browser cookie)
  recorded_at timestamptz NOT NULL DEFAULT now(),
  self_share  boolean NOT NULL DEFAULT false,
  rule        text NOT NULL                       -- the rule that decided it, e.g. latest-link-v1 (30 days)
);
CREATE INDEX booking_share_member ON booking_share (member_id, recorded_at);

-- Append-only, like the audit log: a recorded share is never edited or removed.
CREATE TRIGGER booking_share_append_only BEFORE UPDATE OR DELETE ON booking_share
  FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
CREATE TRIGGER booking_share_no_truncate BEFORE TRUNCATE ON booking_share
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_update_delete();
