-- 0009_storefront: 0.9.0 "customer-ready storefront" (owner, 14 Dec 2026: "ok proceed"; DEC-19).
-- Additive only: new tables and a new column with a default, so 0.8.x keeps running on this schema.
--   media_asset    photos uploaded by staff; the bytes live in the storage adapter (local disk by default), never here.
--   tour_version.images   which photos a version shows, in order, with alt text. Reviewed and published with the
--                  version like every other field, so a photo reaches the public only after a second person publishes.
--   site_setting   texts of the public website (name, tagline, contact, featured tours). Standard defaults below;
--                  every key can be changed by a person with system.settings.configure, with a reason, audited.
--   notification   outbox of customer messages (email now; SMS uses the same table later). Written in the same
--                  transaction as the booking change that causes it; one row per booking and event (dedupe_key), so a
--                  retry or a double click never sends twice. A worker in the API sends due rows through the adapter.
--   booking_setting customer_emails: send booking emails (on by default; the provider decides if they really leave).

CREATE TABLE media_asset (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id    uuid REFERENCES tour_package (id),
  purpose       text NOT NULL DEFAULT 'tour_photo' CHECK (purpose IN ('tour_photo')),
  storage_key   text NOT NULL,
  content_type  text NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  bytes         integer NOT NULL CHECK (bytes > 0),
  sha256        bytea NOT NULL,
  original_name text NOT NULL DEFAULT '',
  uploaded_by   uuid REFERENCES app_user (id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX media_asset_package ON media_asset (package_id, created_at DESC);

ALTER TABLE tour_version ADD COLUMN images jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE site_setting (
  key         text PRIMARY KEY,
  value       jsonb NOT NULL,
  updated_by  uuid REFERENCES app_user (id),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
INSERT INTO site_setting (key, value) VALUES
  ('brand_name', '"Connect369"'),
  ('tagline', '"Domestic and international tour packages"'),
  ('intro', '"Handpicked tours with clear prices. Book as a guest or with an optional account; our tour desk confirms every booking."'),
  ('contact_email', '""'),
  ('contact_phone', '""'),
  ('contact_whatsapp', '""'),
  ('office_hours', '"Monday to Saturday, 10 AM to 6 PM IST"'),
  ('address', '""'),
  ('featured_tours', '[]'),
  ('featured_count', '6');

CREATE TABLE notification (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dedupe_key      text NOT NULL UNIQUE,
  channel         text NOT NULL CHECK (channel IN ('email', 'sms')),
  template        text NOT NULL,
  booking_id      uuid REFERENCES booking (id),
  recipient       text NOT NULL,
  subject         text NOT NULL,
  body_text       text NOT NULL,
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'sandboxed', 'failed')),
  attempts        integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  provider        text,
  provider_ref    text,
  last_error      text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  sent_at         timestamptz
);
CREATE INDEX notification_due ON notification (next_attempt_at) WHERE status = 'pending';
CREATE INDEX notification_booking ON notification (booking_id, created_at);

INSERT INTO booking_setting (key, value) VALUES ('customer_emails', 'true') ON CONFLICT (key) DO NOTHING;
