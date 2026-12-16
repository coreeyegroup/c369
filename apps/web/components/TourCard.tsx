/**
 * One journey as a card (home page, tour list, destination and style pages, shortlist). 0.18.0 (DEC-28), in the order
 * travellers scan a trip card (Intrepid, Airbnb): a 4:5 photo with the length badge and a save heart, the destination,
 * the name, the next date, real seats left only, "From ₹ per person", and the operator who runs it in small type.
 * The photo is the tour's own cover, else its destination's photo from the site library, else a typographic tile.
 * History: 0.9.0 card, 0.11.0 restyle, 0.13.0 honest low-seat line (DEC-23), 0.17.0 date line (DEC-27).
 * Must never: show anything the public tour view does not contain, compute a price (fromPrice comes from the API), or
 * show scarcity that is not a real seat count.
 */
import Link from 'next/link';
import { photoForPlace, type SitePhoto, type TourPublic } from '@c369/contracts';
import { day, nightsText, rupees } from '../lib/format';
import { Photo, TypeTile } from './Photo';
import { ShortlistButton } from './ShareTools';

type Props = { t: TourPublic; lowSeats?: number; photos?: SitePhoto[]; save?: boolean; priority?: boolean };

export function TourCard({ t, lowSeats = 0, photos = [], save = true, priority = false }: Props) {
  const upcoming = t.departures.filter((d) => d.availability !== 'closed');
  const first = upcoming.find((d) => d.availability === 'available') ?? upcoming[0];
  const more = upcoming.length - 1;
  const open = t.departures.find((d) => d.availability === 'available');
  const few = !!open && lowSeats > 0 && open.seatsLeft <= lowSeats;
  const own = t.version.images[0];
  const lib = own ? null : photoForPlace(photos, t.version.destination);
  return (
    <div className="tour-card-wrap">
      <Link className="card tour-card" href={`/tours/${t.code}`}>
        <span className="cover-wrap">
          {own ? (
            <Photo photo={{ src: own.id, alt: own.alt, focal: '50% 50%' }} className="cover" sizes="(max-width: 640px) 80vw, (max-width: 1100px) 45vw, 25vw" priority={priority} />
          ) : lib ? (
            <Photo photo={lib} className="cover" sizes="(max-width: 640px) 80vw, (max-width: 1100px) 45vw, 25vw" />
          ) : (
            <TypeTile name={t.version.destination} className="cover" />
          )}
          <span className="badge">{nightsText(t.version.nights)}</span>
        </span>
        <span className="tc-body">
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
          {t.operator && <span className="operator">Hosted by {t.operator}</span>}
        </span>
      </Link>
      {save && <ShortlistButton code={t.code} title={t.version.title} />}
    </div>
  );
}

/**
 * Featured tours first in the order staff chose, then the tours whose next departure is soonest. 0.18.0: among the
 * automatic picks, journeys with their own photo come before those shown with a destination photo, and journeys with
 * no photo at all come last, so a tile without a photo is never featured while photographed ones exist.
 */
export function pickFeatured(tours: TourPublic[], featured: string[], count: number, photos: SitePhoto[] = []): TourPublic[] {
  const soonest = (t: TourPublic) => t.departures.find((d) => d.availability !== 'closed')?.startDate ?? '9999-12-31';
  const rank = (t: TourPublic) => (t.version.images.length ? 0 : photoForPlace(photos, t.version.destination) ? 1 : 2);
  const chosen = featured.map((c) => tours.find((t) => t.code === c)).filter((t): t is TourPublic => !!t);
  const rest = tours.filter((t) => !chosen.includes(t)).sort((a, b) => rank(a) - rank(b) || soonest(a).localeCompare(soonest(b)));
  return [...chosen, ...rest].slice(0, count);
}
