/**
 * Photo credits (0.18.0, DEC-28): every photograph in the site photo library with its author, licence and source,
 * as the Creative Commons Attribution licence asks of the stand-in photos. Linked from the footer of every page.
 * Must never: list a photo without its credit, or claim a stand-in as the company's own photograph.
 */
import type { Metadata } from 'next';
import { STOCK_LICENCE_URL, photoSource, stockPhoto } from '@c369/contracts';
import { Photo } from '../../components/Photo';
import { siteSettings } from '../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Photo credits' };

export default async function PhotoCredits() {
  const site = await siteSettings();
  const seen = new Set<string>();
  const photos = site.site_photos.filter((p) => !seen.has(p.src) && seen.add(p.src));
  return (
    <main className="wrap page-body credits">
      <h1>Photo credits</h1>
      <p className="lede">The photographs on this site and the people who took them.</p>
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
