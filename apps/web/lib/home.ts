/**
 * What the home page shows (0.26.0, DEC-36; moved here from TrustHome, 0.22.0, DEC-32): the departures, prices, places,
 * occasions, promises, people and contact lines, prepared once from the tours on sale and the Website settings, so every
 * layout with the same content shows the same facts.
 * Must never: invent a person, price, seat or promise, or keep a [Placeholder] value.
 * Consumers: components/TrustHome, components/earth/EarthHome.
 */
import { photoForStyle, photosFor, type ReviewSummary, type SitePhoto, type SiteSettings, type TourPublic } from '@c369/contracts';
import type { Place } from './places';
import { real, slugOf, teamOf } from './site';

export type HomeProps = {
  site: SiteSettings;
  tours: TourPublic[];
  places: Place[];
  reviews: ReviewSummary | null;
  months: { value: string; label: string }[];
};

export const stock = (slug: string, alt: string): Pick<SitePhoto, 'src' | 'alt' | 'focal'> => ({ src: `stock:${slug}`, alt, focal: '50% 50%' });

/** The next open departure of a tour, or null. */
function nextOpen(t: TourPublic) {
  const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  return t.departures.filter((d) => d.availability === 'available' && d.startDate >= today && d.seatsLeft > 0).sort((a, b) => a.startDate.localeCompare(b.startDate))[0] ?? null;
}

export function homeContent({ site, tours, places, reviews }: Omit<HomeProps, 'months'>) {
  const lib = site.site_photos;
  const phone = real(site.contact_phone);
  const wa = real(site.contact_whatsapp);
  const email = real(site.contact_email);
  const hours = real(site.office_hours);
  const team = teamOf(site.team);
  const host = team[0];
  const privateHref = site.private_enabled ? '/private' : null;
  const styleHref = (name: string) => (site.holiday_styles.some((s) => s.toLowerCase() === name.toLowerCase()) ? `/travel-styles/${slugOf(name)}` : '/contact#plan');
  const occasions = [
    { name: 'Family holidays', text: 'Connecting rooms, short drives and an easy pace.', slug: 'bali-family', alt: 'A family walking on a beach at sunset' },
    { name: 'Honeymoon', text: 'Quiet hotels, a few special evenings, nothing rushed.', slug: 'greece-oia', alt: 'Whitewashed houses above the sea in Oia' },
    { name: 'Trips with friends', text: 'Beaches, treks and cities, planned so sharing the cost is easy.', slug: 'thailand-krabi', alt: 'Clear water below limestone cliffs in Krabi' },
  ].map((o) => ({ ...o, href: styleHref(o.name), photo: photoForStyle(lib, o.name) ?? stock(o.slug, o.alt) }));

  // Group departures: the tours with an open departure, soonest first.
  // The Owner's featured tours (Website setting featured_tours) come first, in their order; featured_count 0 hides it.
  const featuredRank = (code: string) => {
    const i = site.featured_tours.indexOf(code);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  const departing = tours
    .map((t) => ({ t, d: nextOpen(t) }))
    .filter((x): x is { t: TourPublic; d: NonNullable<ReturnType<typeof nextOpen>> } => !!x.d)
    .sort((a, b) => featuredRank(a.t.code) - featuredRank(b.t.code) || a.d.startDate.localeCompare(b.d.startDate))
    .slice(0, site.featured_count);
  const groupFrom = tours.length ? Math.min(...tours.map((t) => t.fromPrice)) : 0;
  const india = places.filter((p) => p.country === 'india').slice(0, 6);
  const abroad = places.filter((p) => p.country !== 'india').slice(0, 6);
  const trust = site.trust_points.slice(0, 4).map((l) => {
    const [title, ...rest] = l.replace(/^[a-z-]+\s*\|\s*(?=.*\|)/i, '').split('|');
    return { title: title.trim(), text: rest.join('|').trim() };
  });
  const privPhoto: Pick<SitePhoto, 'src' | 'alt' | 'focal'> = site.private_photo
    ? { src: site.private_photo, alt: 'A private journey', focal: '50% 50%' }
    : (photosFor(lib, 'private')[0] ?? stock('greece-caldera', 'A private terrace above the Santorini caldera'));
  const quotes = site.reviews_enabled ? (reviews?.items ?? []).slice(0, 3) : [];

  return { lib, phone, wa, email, hours, team, host, privateHref, occasions, departing, groupFrom, india, abroad, trust, privPhoto, quotes };
}
