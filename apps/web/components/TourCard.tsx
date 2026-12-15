/**
 * One tour as a card (home page and tour list, 0.9.0; restyled 0.11.0): cover photo with its alt text, destination and
 * length, title, the operator who runs it (when the Website shows operators), the next departures and the lowest
 * adult price. Without a photo the card shows a plain coloured band. 0.13.0 (DEC-23): "Only N seats left" when the next
 * open departure is at or below the Website's low-seat alert (0 = never), so scarcity is shown only when it is real.
 * 0.16.0 (DEC-26): a drawn scene stands in for a missing photo, the length sits on the photo as a badge, and the
 * operator is named on the tour page rather than on every card.
 * 0.17.0 (DEC-27): the dates read "Next: 9 Jan · 1 more date" instead of two bare dates.
 * Must never: show anything the public tour view does not contain, or compute a price (fromPrice comes from the API).
 */
import Link from 'next/link';
import { mediaUrl, type TourPublic } from '@c369/contracts';
import { day, nightsText, rupees } from '../lib/format';
import { Scene } from './Scene';

export function TourCard({ t, lowSeats = 0 }: { t: TourPublic; lowSeats?: number }) {
  const upcoming = t.departures.filter((d) => d.availability !== 'closed');
  const first = upcoming.find((d) => d.availability === 'available') ?? upcoming[0];
  const more = upcoming.length - 1;
  const open = t.departures.find((d) => d.availability === 'available');
  const few = !!open && lowSeats > 0 && open.seatsLeft <= lowSeats;
  const cover = t.version.images[0];
  return (
    <Link className="card tour-card" href={`/tours/${t.code}`}>
      <span className="cover-wrap">
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- served by the API with its own caching; no image optimiser on the server yet
          <img className="cover" src={mediaUrl(cover.id)} alt={cover.alt} loading="lazy" decoding="async" />
        ) : (
          <Scene seed={t.code} className="cover" />
        )}
        <span className="badge">{nightsText(t.version.nights)}</span>
      </span>
      <span className="kicker">{t.version.destination}</span>
      <strong className="title">{t.version.title}</strong>
      <span className="dates">
        {first
          ? `Next: ${day(first.startDate)}${first.availability === 'sold_out' ? ' (waitlist)' : ''}${more > 0 ? ` · ${more} more date${more === 1 ? '' : 's'}` : ''}`
          : 'New dates coming soon'}
      </span>
      {few && (
        <span className="few">
          Only {open!.seatsLeft} {open!.seatsLeft === 1 ? 'seat' : 'seats'} left on {day(open!.startDate)}
        </span>
      )}
      <span className="from">
        From <strong className="price">{rupees(t.fromPrice)}</strong> per person
      </span>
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
