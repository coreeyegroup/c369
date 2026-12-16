/**
 * One travel style (0.17.0, DEC-27): Honeymoon, Family holidays and the other holiday styles in the Website
 * settings, at /travel-styles/honeymoon and so on, with its introduction and the journeys tagged with it.
 * Must never: answer for a style that is not in the Website setting holiday_styles (404).
 */
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { photoForStyle } from '@c369/contracts';
import { Collection } from '../../../components/Collection';
import { publicTours, siteSettings } from '../../../lib/session';
import { fromSlug, pick, publicUrl, slugOf } from '../../../lib/site';
import { sortTours } from '../../../lib/tour-filter';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ style: string }> }): Promise<Metadata> {
  const site = await siteSettings();
  const s = fromSlug((await params).style, site.holiday_styles);
  if (!s) return { title: `Travel styles · ${site.brand_name}` };
  return { title: `${s} · ${site.brand_name}`, description: pick(site.style_intros, s) || `${s} journeys, priced in full.`, alternates: { canonical: `${publicUrl()}/travel-styles/${slugOf(s)}` } };
}

export default async function Style({ params }: { params: Promise<{ style: string }> }) {
  const [site, all] = await Promise.all([siteSettings(), publicTours()]);
  const s = fromSlug((await params).style, site.holiday_styles);
  if (!s) notFound();
  const tagged = (name: string) => (all ?? []).filter((t) => t.version.styles.includes(name));
  return (
    <Collection
      kind="Travel styles"
      name={s}
      intro={pick(site.style_intros, s)}
      photo={photoForStyle(site.site_photos, s)}
      photos={site.site_photos}
      tours={all ? sortTours(tagged(s), site.tour_sort_default, site.featured_tours) : null}
      lowSeats={site.low_seats_alert}
      others={site.holiday_styles.filter((x) => x !== s).map((x) => ({ name: x, href: `/travel-styles/${slugOf(x)}`, count: tagged(x).length }))}
      plan={site.custom_trip_text}
    />
  );
}
