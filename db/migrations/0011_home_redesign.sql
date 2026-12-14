-- 0011_home_redesign: 0.11.0 "home page redesign" (owner, 14 Dec 2026: approved the redesign; DEC-21).
-- Additive only: one new column with a default, so 0.10.x keeps running on this schema.
--   tour_version.styles   holiday styles a version belongs to (Family holidays, Honeymoon, ...), picked from the
--                         Website setting holiday_styles. Reviewed and published with the version like every other field.
-- The new home page texts (headline, reasons to book, who does what, custom trip) are Website settings with standard
-- defaults in the code; no rows are needed until staff change one.

ALTER TABLE tour_version ADD COLUMN styles text[] NOT NULL DEFAULT '{}';

-- Selling model per tour (owner, 14 Dec 2026: "Keep option Open for both" agent and marketplace; DEC-21):
--   principal    we sell our own package and answer for it as the seller;
--   agent        we sell on behalf of the named operator, who supplies the trip;
--   marketplace  the operator sells through our site; we run the platform, take payment and handle complaints.
-- Widening the allowed values only: 0.10.x reads principal and agent as before. 0.11.0 reads marketplace but does not
-- save it (expand first); the next release allows saving it, so a rollback to 0.10.x never meets an unknown value.
ALTER TABLE tour_version DROP CONSTRAINT tour_version_contracting_model_check,
  ADD CONSTRAINT tour_version_contracting_model_check CHECK (contracting_model IN ('principal', 'agent', 'marketplace'));
