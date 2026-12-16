/**
 * All destinations (0.17.0, DEC-27): the world regions with journeys on sale, each opening its own page.
 * 0.18.0 (DEC-28): photo tiles from the site photo library; a region without a photo shows a typographic tile.
 * Must never: list a region with nothing on sale as if it had journeys (it shows "Made to order").
 */
import type { Metadata } from 'next';
import Link from 'next/link';
import { WORLD_REGIONS, photoForPlace, regionOf } from '@c369/contracts';
import { Photo, TypeTile } from '../../components/Photo';
import { publicTours, siteSettings } from '../../lib/session';
import { pick, slugOf } from '../../lib/site';

export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  const site = await siteSettings();
  return { title: `Destinations · ${site.brand_name}`, description: 'Journeys across India and the world, region by region.' };
}

export default async function Destinations() {
  const [site, all] = await Promise.all([siteSettings(), publicTours()]);
  const count = (r: string) => (all ?? []).filter((t) => regionOf(t.version.destination, t.version.category) === r).length;
  return (
    <main className="wide">
      <header className="page-head">
        <p className="label">Destinations</p>
        <h1>Where in the world?</h1>
        <p className="lead">Choose a part of the world to see its journeys, or <Link href="/tours">browse every journey</Link>.</p>
      </header>
      <ul className="bento regions">
        {WORLD_REGIONS.map((r) => {
          const n = count(r);
          const legacy = pick(site.region_photos, r);
          const photo = /^[0-9a-f-]{36}$/i.test(legacy) ? { src: legacy.toLowerCase(), alt: '', focal: '50% 50%' } : photoForPlace(site.site_photos, r);
          return (
            <li key={r}>
              <Link href={`/destinations/${slugOf(r)}`} className="photo-tile">
                {photo ? <Photo photo={photo} decorative sizes="(max-width: 640px) 50vw, 33vw" /> : <TypeTile name={r} />}
                <span className="pt-text">
                  <strong>{r}</strong>
                  <small>{n > 0 ? `${n} ${n === 1 ? 'journey' : 'journeys'}` : 'Made to order'}</small>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
