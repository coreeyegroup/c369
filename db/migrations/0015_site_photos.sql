-- 0015_site_photos: 0.18.0 photographic redesign (owner, 16 Dec 2026: "now build - merge - push"; DEC-28).
-- Additive only, so 0.17.x keeps running on this schema and a code rollback stays safe:
--   media_asset.purpose   also allows 'site_photo': a photo uploaded to the site photo library (banner, destinations,
--                         travel styles, Private Travel), held without a tour (package_id stays NULL). It becomes
--                         public only once the Website setting site_photos shows it. Photos create no money, points
--                         or financial event of any kind.
ALTER TABLE media_asset DROP CONSTRAINT media_asset_purpose_check;
ALTER TABLE media_asset ADD CONSTRAINT media_asset_purpose_check CHECK (purpose IN ('tour_photo', 'site_photo'));
ALTER TABLE media_asset ADD CONSTRAINT media_asset_site_photo_has_no_tour CHECK (purpose <> 'site_photo' OR package_id IS NULL);
CREATE INDEX media_asset_site ON media_asset (created_at DESC) WHERE purpose = 'site_photo';
