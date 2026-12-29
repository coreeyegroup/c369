/**
 * My trips (0.27.0, DEC-38): coming, travelled, and bookings that ended without a trip. Customers and Members.
 * Must never: show a booking that is not the signed-in person's own (the API returns only theirs).
 */
import Link from 'next/link';
import { Block, LoadError, MyShell } from '../../../components/my/MyShell';
import { TripRow } from '../../../components/my/Trips';
import { requireAccount } from '../../../lib/guard';
import { groupTrips } from '../../../lib/my-space';
import { myBookings, publicTours, siteSettings } from '../../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'My trips · LinkUp369' };

export default async function MyTrips() {
  const account = await requireAccount('/customer/trips');
  const [bookings, tours, site] = await Promise.all([myBookings(), publicTours(), siteSettings()]);
  const g = groupTrips(bookings ?? []);
  const scenery = { tours: tours ?? [], photos: site.site_photos };
  const groups = [
    { title: 'Coming up', list: g.coming },
    { title: 'Travelled', list: g.past },
    { title: 'Cancelled and expired', list: g.ended },
  ].filter((x) => x.list.length > 0);
  return (
    <MyShell account={account} area="trips" title="My trips" lead="Open a trip to pay, see its documents, or ask to cancel.">
      {bookings === null && <LoadError what="Your trips" />}
      {bookings?.length === 0 && (
        <div className="my-empty">
          <p>No trips booked with this account yet.</p>
          <Link className="my-btn" href="/tours">
            Find a trip
          </Link>
        </div>
      )}
      {groups.map((x) => (
        <Block key={x.title} title={x.title}>
          <ul className="my-trips">
            {x.list.map((b) => (
              <TripRow key={b.id} b={b} scenery={scenery} />
            ))}
          </ul>
        </Block>
      ))}
      <p className="my-soft">
        A booking made without signing in is not listed here. <Link href="/booking/lookup">Find it with its reference and email</Link>.
      </p>
    </MyShell>
  );
}
