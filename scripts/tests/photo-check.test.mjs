/**
 * Tests for the photo part of the launch check (0.18.0, DEC-28): stand-ins are counted only where travellers see them,
 * and journeys with no photo are named. Must never: fetch a site or depend on the photo library defaults.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { photoReport } from '../lib/photo-check.mjs';

const match = (list, dest) => list.find((p) => p.slot.startsWith('place:') && dest.includes(p.slot.slice(6))) ?? null;
const site = {
  site_photos: [
    { slot: 'hero', src: 'stock:kerala-palms' },
    { slot: 'story', src: '7f1c2a3e-0000-4000-8000-000000000001' },
    { slot: 'place:Kerala', src: 'stock:kerala-sunset' },
    { slot: 'place:Iceland', src: 'stock:iceland' },
  ],
};

describe('photoReport', () => {
  it('counts stand-ins that travellers actually see, and journeys with no photo', () => {
    const tours = [
      { code: 'a', version: { title: 'Backwaters', destination: 'Alleppey, Kerala', images: [] } },
      { code: 'b', version: { title: 'Own photo', destination: 'Goa', images: [{ id: 'x' }] } },
      { code: 'c', version: { title: 'Desert', destination: 'Jaisalmer, Rajasthan', images: [] } },
    ];
    const r = photoReport(site, tours, match);
    assert.equal(r.standIns, 2); // hero + Kerala; the Iceland stand-in is not shown, the story is the owner's own
    assert.deepEqual(r.withoutPhoto, ['Desert (Jaisalmer, Rajasthan)']);
  });

  it('copes with no photo library and no tours', () => {
    assert.deepEqual(photoReport({}, [], null), { standIns: 0, withoutPhoto: [] });
  });
});
