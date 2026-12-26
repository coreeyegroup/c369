/**
 * Photo credits (0.18.0, DEC-28): every photograph in the site photo library with its author, licence and source,
 * as the Creative Commons Attribution licence asks of the stand-in photos. Linked from the footer of every page.
 * 0.26.0 (DEC-36): with the Earth layout, also the photographs on the globe and the source of the Earth pictures.
 * Must never: list a photo without its credit, or claim a stand-in as the company's own photograph.
 */
import type { Metadata } from 'next';
import { STOCK_LICENCE_URL, photoSource, stockPhoto } from '@c369/contracts';
import { FAMOUS_PLACES } from '../../lib/famous-places';
import { Photo } from '../../components/Photo';
import { siteSettings } from '../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Photo credits' };

const EARTH_PHOTOS = ['group-himalaya', 'greece-caldera', 'greece-oia', 'thailand-krabi', 'maldives-pool', 'bali-family'];

export default async function PhotoCredits() {
  const site = await siteSettings();
  const seen = new Set<string>();
  // The Earth layout may show these stand-ins even after the library changed.
  const shown = site.home_layout === 'earth' ? EARTH_PHOTOS.map((slug) => ({ slot: '', src: `stock:${slug}`, alt: stockPhoto(slug)?.title ?? '', focal: '50% 50%', credit: '', licence: '' })) : [];
  const photos = [...site.site_photos, ...shown].filter((p) => !seen.has(p.src) && seen.add(p.src));
  return (
    <main className="wrap page-body credits">
      <h1>Photo credits</h1>
      <p className="lede">The photographs on this site and the people who took them.</p>
      {site.home_layout === 'earth' && <p>The Earth and the maps are made from NASA Blue Marble pictures, with Natural Earth coasts, rivers and relief.</p>}
      <ul className="credit-list">
        {site.home_wide_open && (
          <li>
            {/* Packaged editorial photo, served from this application. */}
            <img src="/photos/home/faroe-mobile.webp" width="120" height="120" alt="A waterfall off the cliffs at Gásadalur" loading="lazy" />
            <div><strong>Gásadalur, Faroe Islands</strong><p>
              Photograph by Andrew St Lawrence, <a href="https://unsplash.com/photos/TOLpHefimGg" rel="noopener nofollow">on Unsplash</a>, under the{' '}
              <a href="https://unsplash.com/license" rel="noopener nofollow">Unsplash License</a>. Cropped and resized.
            </p></div>
          </li>
        )}
        {site.home_layout === 'earth' &&
          FAMOUS_PLACES.map((p) => {
            const stock = p.credit ? undefined : stockPhoto(p.key);
            const { title, author, source } = p.credit ?? { title: stock?.title ?? '', author: stock?.author ?? '', source: stock?.source ?? '' };
            return (
              <li key={p.key}>
                {/* eslint-disable-next-line @next/next/no-img-element -- packaged photo */}
                <img className="photo" src={`/photos/world/${p.key}.webp`} width="120" height="80" alt={`${p.name}, ${p.area}`} loading="lazy" />
                <div>
                  <strong>
                    {p.name}, {p.area}
                  </strong>
                  <p>
                    “{title}” by {author}, <a href={source} rel="noopener nofollow">on Flickr</a>, licensed under{' '}
                    <a href={STOCK_LICENCE_URL} rel="noopener nofollow">
                      CC BY 2.0
                    </a>
                    . Cropped, resized, colour-graded and sharpened by software.
                  </p>
                </div>
              </li>
            );
          })}
        {photos.map((p) => {
          const s = photoSource(p);
          const stock = s.kind === 'stock' ? stockPhoto(s.slug) : undefined;
          return (
            <li key={p.src}>
              <Photo photo={p} sizes="120px" />
              <div>
                <strong>{p.alt}</strong>
                {stock ? (
                  <p>
                    “{stock.title}” by {stock.author}, <a href={stock.source} rel="noopener nofollow">on Flickr</a>, licensed under{' '}
                    <a href={STOCK_LICENCE_URL} rel="noopener nofollow">
                      CC BY 2.0
                    </a>
                    . Cropped and resized.
                  </p>
                ) : (
                  <p>{[p.credit, p.licence].filter(Boolean).join(' · ') || 'Photograph by our team.'}</p>
                )}
                
              </div>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
