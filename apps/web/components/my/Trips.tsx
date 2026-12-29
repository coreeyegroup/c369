/**
 * Trips in the signed-in area (0.27.0, DEC-38): the large next trip on the home page and one row per booking, with the
 * place's photograph, a short status, and what is paid and due (the API's own amounts).
 * Must never: compute a price, or show another person's booking (the pages pass only the signed-in person's own).
 * Consumers: MyHome, /customer/trips.
 */
import Link from 'next/link';
import { photoForPlace, type Booking, type SitePhoto, type TourPublic } from '@c369/contracts';
import { Photo, TypeTile } from '../Photo';
import { day, rupees } from '../../lib/format';
import { countdown, tripStatus } from '../../lib/my-space';

export interface Scenery {
  tours: TourPublic[];
  photos: SitePhoto[];
}

/** The tour's own cover, else its destination's library photo, else a lettered tile (never a borrowed picture). */
function Picture({ b, scenery, sizes }: { b: Booking; scenery: Scenery; sizes: string }) {
  const tour = scenery.tours.find((t) => t.code === b.tourCode);
  const own = tour?.version.images[0];
  if (own) return <Photo photo={{ src: own.id, alt: own.alt, focal: '50% 50%' }} decorative sizes={sizes} />;
  const lib = photoForPlace(scenery.photos, tour?.version.destination ?? b.tourTitle);
  return lib ? <Photo photo={lib} decorative sizes={sizes} /> : <TypeTile name={tour?.version.destination ?? b.tourTitle} />;
}

export function StatusTag({ b }: { b: Booking }) {
  const s = tripStatus(b);
  return <span className={`my-tag ${s.tone}`}>{s.word}</span>;
}

const facts = (b: Booking) => `${day(b.startDate)} to ${day(b.endDate)} · ${b.seats} ${b.seats === 1 ? 'traveller' : 'travellers'}`;

function moneyLine(b: Booking): string {
  const m = b.money;
  if (!m) return rupees(b.total);
  if (m.due > 0 && (b.status === 'confirmed' || b.status === 'pending_confirmation')) return `${rupees(m.paid)} paid of ${rupees(m.value)}`;
  if (m.refunded > 0) return `${rupees(m.refunded)} refunded`;
  return m.paid > 0 ? `${rupees(m.paid)} paid` : rupees(m.value);
}

export function NextTrip({ b, scenery }: { b: Booking; scenery: Scenery }) {
  const away = countdown(b);
  return (
    <article className="my-next" data-testid="next-trip">
      <div className="my-pic">
        <Picture b={b} scenery={scenery} sizes="(max-width: 900px) 100vw, 560px" />
      </div>
      <div className="my-next-text">
        <p className="my-away">{away}</p>
        <h3>{b.tourTitle}</h3>
        <p>{facts(b)}</p>
        <p>
          <StatusTag b={b} /> <span className="my-soft">{moneyLine(b)}</span>
        </p>
        <Link className="my-btn" href={`/booking/${b.reference}`}>
          Open booking
        </Link>
      </div>
    </article>
  );
}

export function TripRow({ b, scenery }: { b: Booking; scenery: Scenery }) {
  return (
    <li className="my-trip">
      <Link href={`/booking/${b.reference}`}>
        <span className="my-pic">
          <Picture b={b} scenery={scenery} sizes="160px" />
        </span>
        <span className="my-trip-text">
          <strong>{b.tourTitle}</strong>
          <span>{facts(b)}</span>
          <span>
            {moneyLine(b)} · {b.reference}
          </span>
        </span>
        <StatusTag b={b} />
      </Link>
    </li>
  );
}
