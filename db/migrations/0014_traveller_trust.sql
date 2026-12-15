-- 0014_traveller_trust: 0.17.0 "fix the website audit gaps" (owner, 15 Dec 2026: "now build - merge - push"; DEC-27).
-- Additive only, so 0.16.x keeps running on this schema and a code rollback stays safe:
--   tour_version.details        trip facts a traveller checks before paying (start and end, group size, guide, meals,
--                               fitness, season, stays, travel documents, questions). JSON, default empty.
--   booking_traveller           nationality and date of birth for international journeys. Passport numbers are NOT
--                               stored by the website: the team asks for them after confirmation (data minimisation).
--   booking                     passports_valid (the traveller's check that passports are valid six months beyond
--                               the return date) and gstin (optional, for a GST invoice in a business name).
--   tour_review                 one review per confirmed booking whose journey has ended, published by staff with
--                               catalog.publish (never automatically). Reviews create no money, points or financial
--                               event of any kind.
--   tour_review_event           every publish or hide decision, with who and why (append-only).

ALTER TABLE tour_version ADD COLUMN details jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE booking_traveller ADD COLUMN nationality text CHECK (nationality IS NULL OR length(nationality) BETWEEN 2 AND 60);
ALTER TABLE booking_traveller ADD COLUMN date_of_birth date;

ALTER TABLE booking ADD COLUMN passports_valid boolean NOT NULL DEFAULT false;
ALTER TABLE booking ADD COLUMN gstin text NOT NULL DEFAULT '' CHECK (gstin = '' OR gstin ~ '^[0-9]{2}[A-Z0-9]{13}$');

CREATE TABLE tour_review (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id    uuid NOT NULL UNIQUE REFERENCES booking (id),
  package_id    uuid NOT NULL REFERENCES tour_package (id),
  rating        integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title         text NOT NULL CHECK (length(title) BETWEEN 3 AND 120),
  body          text NOT NULL CHECK (length(body) BETWEEN 20 AND 3000),
  display_name  text NOT NULL CHECK (length(display_name) BETWEEN 2 AND 80),
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'published', 'hidden')),
  decided_by    uuid REFERENCES app_user (id),
  decision_note text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tour_review_public ON tour_review (package_id, status, created_at DESC);

CREATE TABLE tour_review_event (
  id         bigserial PRIMARY KEY,
  review_id  uuid NOT NULL REFERENCES tour_review (id),
  status     text NOT NULL,
  note       text NOT NULL,
  actor_id   uuid REFERENCES app_user (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tour_review_event_by ON tour_review_event (review_id, id);
