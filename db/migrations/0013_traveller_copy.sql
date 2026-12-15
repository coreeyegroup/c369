-- 0013_traveller_copy: 0.16.0 traveller-first redesign (owner, 15 Dec 2026: "design as customer facing"; DEC-26).
-- 0009 seeded the tagline and intro rows with the first operator-style wording, so new standard texts never showed.
-- This removes those two rows ONLY where they still hold that exact seeded text, so the site falls back to the new
-- standard texts in the code. A value staff have changed is left untouched. No schema change: 0.15.x runs unchanged
-- on this database (it reads its own defaults for a missing row), so a code rollback stays safe.
DELETE FROM site_setting
 WHERE (key = 'tagline' AND value = '"Domestic and international tour packages"'::jsonb)
    OR (key = 'intro' AND value = '"Handpicked tours with clear prices. Book as a guest or with an optional account; our tour desk confirms every booking."'::jsonb);
