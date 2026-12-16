/**
 * One world region (0.17.0, DEC-27): India, Asia, Middle East, Europe, Africa, Americas or Oceania, at
 * /destinations/middle-east and so on, with its introduction and photo from the Website settings and its journeys.
 * Must never: answer for a region that is not one of WORLD_REGIONS (404).
 */
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { WORLD_REGIONS, photoForPlace, regionOf } from '@c369/contracts';
import { Collection } from '../../../components/Collection';
import { publicTours, siteSettings } from '../../../lib/session';
import { fromSlug, pick, publicUrl, slugOf } from '../../../lib/site';
import { sortTours } from '../../../lib/tour-filter';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ region: string }> }): Promise<Metadata> {
  const r = fromSlug((await params).region, WORLD_REGIONS);
  const site = await siteSettings();
  if (!r) return { title: `Destinations · ${site.brand_name}` };
  const intro = pick(site.region_intros, r);
  return { title: `${r} holidays and tours · ${site.brand_name}`, description: intro || `Journeys in ${r}, priced in full.`, alternates: { canonical: `${publicUrl()}/destinations/${slugOf(r)}` } };
}

export default async function Region({ params }: { params: Promise<{ region: string }> }) {
  const r = fromSlug((await params).region, WORLD_REGIONS);
  if (!r) notFound();
  const [site, all] = await Promise.all([siteSettings(), publicTours()]);
  const inRegion = (name: string) => (all ?? []).filter((t) => regionOf(t.version.destination, t.version.category) === name);
  const legacy = pick(site.region_photos, r);
  const photo = /^[0-9a-f-]{36}$/i.test(legacy) ? { src: legacy.toLowerCase(), alt: '', focal: '50% 50%' } : photoForPlace(site.site_photos, r);
  return (
    <Collection
      kind="Destinations"
      name={r}
      intro={pick(site.region_intros, r)}
      photo={photo}
      photos={site.site_photos}
      tours={all ? sortTours(inRegion(r), site.tour_sort_default, site.featured_tours) : null}
      lowSeats={site.low_seats_alert}
      others={WORLD_REGIONS.filter((x) => x !== r).map((x) => ({ name: x, href: `/destinations/${slugOf(x)}`, count: inRegion(x).length })).filter((x) => x.count > 0)}
      plan={site.custom_trip_text}
    />
  );
}
