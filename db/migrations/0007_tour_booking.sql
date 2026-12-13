-- 0007_tour_booking: Phase 2, the first Customer booking journey (owner approval 13 Dec 2026, DEC-17).
-- Tour packages are versioned: a version is drafted, submitted, and published by a different person; each published
-- version is the frozen itinerary, price and cancellation-policy snapshot that quotes and bookings point to.
-- Departures carry seat and room capacity as counters changed only by conditional atomic updates, so two requests for
-- the last seat give one hold. A booking holds seats and rooms together until its hold expires; expiry releases the
-- capacity exactly once (guarded status change). Every booking state change is recorded in booking_event.
-- Money is integer paise. Times are timestamptz (UTC); dates of travel are local dates of the departure.
-- Additive: new tables only (plus grants to built-in permission sets). Never edit after merge.

CREATE TABLE tour_package (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code        text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$'),   -- web address: /tours/<code>
  status      text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired')),
  created_by  uuid REFERENCES app_user (id),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tour_version (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id         uuid NOT NULL REFERENCES tour_package (id),
  version_no         integer NOT NULL,
  status             text NOT NULL CHECK (status IN ('draft', 'submitted', 'published', 'superseded', 'rejected')),
  title              text NOT NULL CHECK (length(title) BETWEEN 3 AND 120),
  summary            text NOT NULL DEFAULT '',
  category           text NOT NULL CHECK (category IN ('domestic', 'international')),
  destination        text NOT NULL,
  nights             integer NOT NULL CHECK (nights BETWEEN 0 AND 60),
  itinerary          jsonb NOT NULL DEFAULT '[]',        -- [{ day, title, details }]
  inclusions         text[] NOT NULL DEFAULT '{}',
  exclusions         text[] NOT NULL DEFAULT '{}',
  supplier_name      text NOT NULL DEFAULT '',
  contracting_model  text NOT NULL DEFAULT 'principal' CHECK (contracting_model IN ('principal', 'agent')),
  currency           text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  -- Per-person prices by room occupancy, and per-child / infant prices (paise). NULL: not offered.
  price_single       bigint CHECK (price_single > 0),
  price_double       bigint CHECK (price_double > 0),
  price_triple       bigint CHECK (price_triple > 0),
  price_child_bed    bigint CHECK (price_child_bed >= 0),
  price_child_no_bed bigint CHECK (price_child_no_bed >= 0),
  price_infant       bigint CHECK (price_infant >= 0),
  child_max_age      integer NOT NULL DEFAULT 11 CHECK (child_max_age BETWEEN 2 AND 17),
  infant_max_age     integer NOT NULL DEFAULT 1 CHECK (infant_max_age BETWEEN 0 AND 4),
  addons             jsonb NOT NULL DEFAULT '[]',         -- [{ code, name, price, per: 'person' | 'booking' }]
  cancellation       jsonb NOT NULL DEFAULT '[]',         -- [{ daysBefore, refundPercent }], most days first
  policy_text        text NOT NULL DEFAULT '',
  note               text,
  submitted_by       uuid REFERENCES app_user (id),
  submitted_at       timestamptz,
  decided_by         uuid REFERENCES app_user (id),
  decided_at         timestamptz,
  decision_note      text,
  created_by         uuid REFERENCES app_user (id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (package_id, version_no),
  CHECK (coalesce(price_single, price_double, price_triple) IS NOT NULL),
  CHECK (decided_by IS NULL OR submitted_by IS NULL OR decided_by <> submitted_by)     -- nobody publishes their own
);
CREATE UNIQUE INDEX tour_version_published_ux ON tour_version (package_id) WHERE status = 'published';
CREATE UNIQUE INDEX tour_version_open_ux ON tour_version (package_id) WHERE status IN ('draft', 'submitted');

CREATE TABLE departure (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id        uuid NOT NULL REFERENCES tour_package (id),
  start_date        date NOT NULL,
  end_date          date NOT NULL,
  time_zone         text NOT NULL DEFAULT 'Asia/Kolkata',
  seats_total       integer NOT NULL CHECK (seats_total >= 0),
  rooms_total       integer NOT NULL CHECK (rooms_total >= 0),
  seats_held        integer NOT NULL DEFAULT 0,
  rooms_held        integer NOT NULL DEFAULT 0,
  seats_booked      integer NOT NULL DEFAULT 0,
  rooms_booked      integer NOT NULL DEFAULT 0,
  supplement        bigint NOT NULL DEFAULT 0,        -- per person, paise; may be negative (offer) or positive (peak)
  allotment         text NOT NULL DEFAULT 'confirmed' CHECK (allotment IN ('confirmed', 'on_request')),
  status            text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'cancelled')),
  created_by        uuid REFERENCES app_user (id),
  created_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date),
  -- Never oversold: the counters can never pass the totals (the database refuses, whatever the code does).
  CHECK (seats_held >= 0 AND seats_booked >= 0 AND seats_held + seats_booked <= seats_total),
  CHECK (rooms_held >= 0 AND rooms_booked >= 0 AND rooms_held + rooms_booked <= rooms_total)
);
CREATE INDEX departure_package_ix ON departure (package_id, start_date);

-- A server-computed price for one departure and traveller mix. The client never sends prices.
CREATE TABLE quote (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  departure_id   uuid NOT NULL REFERENCES departure (id),
  version_id     uuid NOT NULL REFERENCES tour_version (id),
  request        jsonb NOT NULL,                  -- adults, children, infants, rooms, add-ons as asked
  lines          jsonb NOT NULL,                  -- [{ label, quantity, unit, amount }] in paise
  total          bigint NOT NULL CHECK (total > 0),
  seats          integer NOT NULL CHECK (seats > 0),
  rooms          integer NOT NULL CHECK (rooms >= 0),
  expires_at     timestamptz NOT NULL,
  user_id        uuid REFERENCES app_user (id),   -- NULL: a guest
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE SEQUENCE booking_ref_seq START 100001;

CREATE TABLE booking (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference          text NOT NULL UNIQUE,         -- C369-100001, shown to the Customer
  quote_id           uuid NOT NULL UNIQUE REFERENCES quote (id),   -- one booking per quote
  departure_id       uuid NOT NULL REFERENCES departure (id),
  version_id         uuid NOT NULL REFERENCES tour_version (id),   -- the frozen itinerary, price and policy
  customer_id        uuid REFERENCES app_user (id),                -- NULL: guest checkout
  status             text NOT NULL CHECK (status IN ('held', 'hold_expired', 'pending_confirmation', 'confirmed', 'waitlisted', 'cancelled', 'rejected')),
  seats              integer NOT NULL CHECK (seats > 0),
  rooms              integer NOT NULL CHECK (rooms >= 0),
  lines              jsonb NOT NULL,
  total              bigint NOT NULL CHECK (total > 0),
  policy             jsonb NOT NULL,               -- cancellation tiers and text, frozen at booking
  hold_expires_at    timestamptz,
  contact_name       text,
  contact_email      text,
  contact_mobile     text,
  lookup_hash        bytea,                        -- guest look-up: sha256 of the lower-cased email
  guest_token_hash   bytea,                        -- guest access: sha256 of the token given once at hold time
  operator_note      text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'held' OR hold_expires_at IS NOT NULL)
);
CREATE INDEX booking_customer_ix ON booking (customer_id, created_at DESC);
CREATE INDEX booking_status_ix ON booking (status, created_at);
CREATE INDEX booking_hold_ix ON booking (hold_expires_at) WHERE status = 'held';

CREATE TABLE booking_traveller (
  booking_id  uuid NOT NULL REFERENCES booking (id),
  position    integer NOT NULL,
  full_name   text NOT NULL CHECK (length(full_name) BETWEEN 2 AND 120),
  kind        text NOT NULL CHECK (kind IN ('adult', 'child_bed', 'child_no_bed', 'infant')),
  age         integer CHECK (age BETWEEN 0 AND 120),
  PRIMARY KEY (booking_id, position)
);

-- Every state change, with who and why. Append-only.
CREATE TABLE booking_event (
  id           bigserial PRIMARY KEY,
  booking_id   uuid NOT NULL REFERENCES booking (id),
  from_status  text,
  to_status    text NOT NULL,
  actor_id     uuid REFERENCES app_user (id),   -- NULL: the system (expiry) or a guest
  reason       text,
  at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX booking_event_booking_ix ON booking_event (booking_id, id);

CREATE TABLE waitlist_entry (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  departure_id   uuid NOT NULL REFERENCES departure (id),
  seats          integer NOT NULL CHECK (seats > 0),
  contact_name   text NOT NULL,
  contact_email  text,
  contact_mobile text,
  customer_id    uuid REFERENCES app_user (id),
  status         text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'offered', 'closed')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (contact_email IS NOT NULL OR contact_mobile IS NOT NULL)
);

-- Booking options (DEC-17), each a setting; defaults below.
CREATE TABLE booking_setting (
  key         text PRIMARY KEY,
  value       jsonb NOT NULL,
  updated_by  uuid REFERENCES app_user (id),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
INSERT INTO booking_setting (key, value) VALUES
  ('quote_minutes', '30'),
  ('hold_minutes', '30'),
  ('booking_cutoff_days', '2'),
  ('max_travellers', '20'),
  ('guest_checkout', 'true'),
  ('waitlist_enabled', 'true'),
  ('infant_takes_seat', 'false');

-- Who does what by default: the Booking desk drafts tours and departures and works the queue; publishing needs
-- catalog.publish (Independent approver, Owner), never the person who submitted the version.
INSERT INTO permission_set_grant (version_id, permission_code)
SELECT v.id, x.code
  FROM permission_set s JOIN permission_set_version v ON v.set_id = s.id AND v.status = 'published'
  JOIN (VALUES ('independent_approver', 'catalog.read'), ('independent_approver', 'catalog.publish'),
               ('owner', 'catalog.publish'), ('booking_operator', 'catalog.read')) AS x (role_code, code) ON x.role_code = s.role_code
ON CONFLICT DO NOTHING;
