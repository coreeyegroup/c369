/**
 * Places and photos for the public pages (0.18.0, DEC-28): destinations built from the tours on sale (with their
 * photo from the site library, else the first tour cover), their country for the "world, connected" counts, and the
 * cover a tour card shows (its own photo first, else its destination's library photo).
 * Must never: invent a place, a count or a photo; every number comes from the tours on sale.
 * 0.19.0 (DEC-29): each place also carries its lowest published price and its coordinates for the globe.
 * Consumers: home page, tour cards, destination pages, header menu.
 */
import { photoForPlace, pointOf, regionOf, type SitePhoto, type SiteSettings, type TourPublic, type WorldRegion } from '@c369/contracts';

export type Place = { name: string; count: number; region: WorldRegion | null; photo: Pick<SitePhoto, 'src' | 'alt' | 'focal'> | null; point: [number, number] | null; country: string; from: number | null };

const COUNTRY_WORDS = new Set(
  'india|indonesia|thailand|vietnam|malaysia|singapore|japan|china|south korea|korea|sri lanka|maldives|nepal|bhutan|cambodia|laos|myanmar|philippines|taiwan|hong kong|mongolia|bangladesh|kazakhstan|uzbekistan|kyrgyzstan|azerbaijan|georgia|armenia|uae|united arab emirates|oman|qatar|saudi arabia|bahrain|kuwait|jordan|israel|turkey|türkiye|egypt|france|italy|spain|portugal|greece|germany|switzerland|austria|netherlands|belgium|uk|united kingdom|england|scotland|ireland|iceland|norway|sweden|finland|denmark|czechia|czech republic|hungary|poland|croatia|montenegro|slovenia|romania|bulgaria|malta|cyprus|monaco|estonia|latvia|lithuania|kenya|tanzania|south africa|morocco|mauritius|seychelles|madagascar|namibia|botswana|zambia|zimbabwe|uganda|rwanda|ethiopia|tunisia|ghana|usa|united states|canada|mexico|brazil|argentina|peru|chile|colombia|ecuador|bolivia|cuba|costa rica|panama|jamaica|bahamas|australia|new zealand|fiji|french polynesia|papua new guinea'.split('|'),
);
const ALIAS: Record<string, string> = { uae: 'united arab emirates', 'united states': 'usa', 'türkiye': 'turkey', england: 'united kingdom', scotland: 'united kingdom', uk: 'united kingdom', korea: 'south korea', bali: 'indonesia', dubai: 'united arab emirates', 'abu dhabi': 'united arab emirates' };

/** The country of a destination ("Ubud, Bali, Indonesia" → indonesia; a domestic tour → india). */
export function countryOf(destination: string, category?: string): string {
  if (category === 'domestic') return 'india';
  const parts = destination.toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
  for (const p of [...parts].reverse()) {
    if (ALIAS[p]) return ALIAS[p];
    if (COUNTRY_WORDS.has(p)) return p;
  }
  return regionOf(destination, category) === 'India' ? 'india' : (parts.at(-1) ?? destination.toLowerCase());
}

/** Destinations on sale with their journey count, most journeys first. */
export function placesOf(tours: TourPublic[], site: SiteSettings): Place[] {
  const by = new Map<string, Place>();
  for (const t of tours) {
    const name = t.version.destination.trim();
    const key = name.toLowerCase();
    const d: Place = by.get(key) ?? { name, count: 0, region: regionOf(name, t.version.category), photo: photoForPlace(site.site_photos, name), point: pointOf(name), country: countryOf(name, t.version.category), from: null };
    d.count += 1;
    // Lowest published "from" price among this place's journeys (from the API, never computed here).
    if (t.fromPrice > 0 && (d.from === null || t.fromPrice < d.from)) d.from = t.fromPrice;
    d.photo ??= t.version.images[0] ? { src: t.version.images[0].id, alt: t.version.images[0].alt, focal: '50% 50%' } : null;
    by.set(key, d);
  }
  return [...by.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** The photo a tour card shows: its own cover, else its destination's photo from the library, else none. */
export function coverOf(t: TourPublic, site: SiteSettings): { photo: Pick<SitePhoto, 'src' | 'alt' | 'focal'>; own: boolean } | null {
  const own = t.version.images[0];
  if (own) return { photo: { src: own.id, alt: own.alt, focal: '50% 50%' }, own: true };
  const lib = photoForPlace(site.site_photos, t.version.destination);
  return lib ? { photo: lib, own: false } : null;
}

/** A place's position as travellers read it on a map: "9.5° N · 76.3° E" (0.19.0). */
export function coordsOf(point: [number, number] | null): string {
  if (!point) return '';
  const [lat, lon] = point;
  return `${Math.abs(lat).toFixed(1)}° ${lat >= 0 ? 'N' : 'S'} · ${Math.abs(lon).toFixed(1)}° ${lon >= 0 ? 'E' : 'W'}`;
}

/** "Kerala" → "Kerala"; "{places} places" lines filled with real counts. */
export const fill = (line: string, vars: Record<string, number>) => line.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`));
