/**
 * A destination or travel-style page body (0.17.0, DEC-27): a full-bleed photo banner (0.18.0: from the site photo
 * library, else a typographic tile), the introduction, the journeys on sale, links to the other regions or styles, and an
 * invitation to plan a custom trip. Server component.
 * Must never: invent tours or facts (journeys come from the public API; texts from the Website settings).
 */
import Link from 'next/link';
import type { SitePhoto, TourPublic } from '@c369/contracts';
import { Photo, TypeTile } from './Photo';
import { TourCard } from './TourCard';

type Props = {
  kind: string;
  name: string;
  intro: string;
  photo: Pick<SitePhoto, 'src' | 'alt' | 'focal'> | null;
  photos: SitePhoto[];
  tours: TourPublic[] | null;
  lowSeats: number;
  others: { name: string; href: string; count: number }[];
  plan: string;
};

export function Collection({ kind, name, intro, photo, photos, tours, lowSeats, others, plan }: Props) {
  return (
    <main className="collection">
      <section className={`collection-hero${photo ? ' has-photo' : ''}`} aria-labelledby="col-h" data-under-header="">
        {photo ? <Photo photo={photo} decorative priority className="band-photo" /> : <TypeTile name={name} className="collection-scene" />}
        <div className="wrap collection-inner">
          <nav aria-label="Breadcrumb" className="crumbs">
            <Link href="/">Home</Link> <span aria-hidden="true">/</span> <span>{kind}</span>
          </nav>
          <h1 id="col-h">{name}</h1>
          {intro && <p className="lead">{intro}</p>}
        </div>
      </section>
      <div className="wrap">
        <section aria-labelledby="col-tours">
          <div className="section-head left split-head">
            <h2 id="col-tours">{tours && tours.length ? `${tours.length} ${tours.length === 1 ? 'journey' : 'journeys'}` : 'Journeys'}</h2>
          </div>
          {tours === null ? (
            <p className="error" role="alert">
              Journeys could not be loaded. Please try again in a minute.
            </p>
          ) : tours.length === 0 ? (
            <p className="empty">
              No journeys here are on sale right now. <Link href="/contact#plan">Tell us what you have in mind</Link> and we will plan one around you.
            </p>
          ) : (
            <ul className="cards tours">
              {tours.map((t) => (
                <li key={t.code}>
                  <TourCard t={t} lowSeats={lowSeats} photos={photos} />
                </li>
              ))}
            </ul>
          )}
        </section>
        {others.length > 0 && (
          <nav className="region-tabs others" aria-label={`Other ${kind.toLowerCase()}`}>
            {others.map((o) => (
              <Link key={o.href} href={o.href}>
                {o.name} {o.count > 0 && <small>{o.count}</small>}
              </Link>
            ))}
          </nav>
        )}
        <section className="plan-cta" aria-labelledby="plan-h">
          <h2 id="plan-h">Something different in mind?</h2>
          <p>{plan}</p>
          <Link className="button" href="/contact#plan">
            Plan a custom trip
          </Link>
        </section>
      </div>
    </main>
  );
}
