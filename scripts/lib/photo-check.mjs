/**
 * Photo part of the launch check (0.18.0, DEC-28): counts the stand-in photos still shown and the places and
 * journeys on sale that have no photograph at all (they show a lettered tile instead).
 * Pure: takes the public site settings, the public tours and a place matcher; never fetches or changes anything.
 * Used by scripts/launch-check.mjs and its test.
 */

/** @returns {{ standIns: number, withoutPhoto: string[] }} */
export function photoReport(site, tours, photoForPlace) {
  const photos = Array.isArray(site?.site_photos) ? site.site_photos : [];
  const shown = new Set();
  for (const p of photos) if (p.slot === 'hero' || p.slot === 'story' || p.slot === 'private' || p.slot === 'closing' || p.slot.startsWith('style:')) shown.add(p);
  const withoutPhoto = [];
  for (const t of tours ?? []) {
    const v = t.version ?? {};
    if (v.images?.length) continue;
    const lib = photoForPlace ? photoForPlace(photos, v.destination ?? '') : null;
    if (lib) shown.add(lib);
    else withoutPhoto.push(`${v.title ?? t.code} (${v.destination ?? 'no destination'})`);
  }
  const standIns = [...shown].filter((p) => typeof p.src === 'string' && p.src.startsWith('stock:')).length;
  return { standIns, withoutPhoto };
}
