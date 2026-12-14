/**
 * One tour as a card (home page and tour list, 0.9.0): cover photo with its alt text, type, title, destination,
 * length, lowest adult price and the next departures. Without a photo the card shows a plain coloured band.
 * Must never: show anything the public tour view does not contain, or compute a price (fromPrice comes from the API).
 */
import Link from 'next/link';
import { mediaUrl, type TourPublic } from '@c369/contracts';
import { day, nightsText, rupees } from '../lib/format';

export function TourCard({ t }: { t: TourPublic }) {
  const next = t.departures.filter((d) => d.availability !== 'closed').slice(0, 3);
  const cover = t.version.images[0];
  return (
    <Link className="card tour-card" href={`/tours/${t.code}`}>
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element -- served by the API with its own caching; no image optimiser on the server yet
        <img className="cover" src={mediaUrl(cover.id)} alt={cover.alt} loading="lazy" decoding="async" />
      ) : (
        <span className={`cover blank ${t.version.category}`} aria-hidden="true">
          {t.version.destination}
        </span>
      )}
      <span className="tag">{t.version.category === 'domestic' ? 'Domestic' : 'International'}</span>
      <strong>{t.version.title}</strong>
      <span>
        {t.version.destination} · {nightsText(t.version.nights)}
      </span>
      <span>
        From <strong className="price">{rupees(t.fromPrice)}</strong> per person
      </span>
      <span>{next.length ? `Next: ${next.map((d) => day(d.startDate) + (d.availability === 'sold_out' ? ' (sold out)' : '')).join(', ')}` : 'New dates coming soon'}</span>
    </Link>
  );
}

/** Featured tours first in the order staff chose, then the tours whose next departure is soonest. */
export function pickFeatured(tours: TourPublic[], featured: string[], count: number): TourPublic[] {
  const soonest = (t: TourPublic) => t.departures.find((d) => d.availability !== 'closed')?.startDate ?? '9999-12-31';
  const chosen = featured.map((c) => tours.find((t) => t.code === c)).filter((t): t is TourPublic => !!t);
  const rest = tours.filter((t) => !chosen.includes(t)).sort((a, b) => soonest(a).localeCompare(soonest(b)));
  return [...chosen, ...rest].slice(0, count);
}
