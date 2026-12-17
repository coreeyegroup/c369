/**
 * Phone booking (0.23.0, DEC-33; DEC-17 proposal "staff-created bookings"): staff price, hold and check out a booking
 * for a caller with the same rules as the website. The caller gets the booking email and can pay from "Find your
 * booking"; the desk confirms as usual.
 * Must never: take a price from staff (the API prices it), or be reachable without bookings.create.
 */
import Link from 'next/link';
import { PhoneBookingForm } from '../../../../components/PhoneBookingForm';
import { StaffNav } from '../../../../components/StaffNav';
import { requireStaff } from '../../../../lib/staff';
import { adminTours } from '../../../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Phone booking · Connect369' };

export default async function PhoneBooking() {
  const account = await requireStaff('/admin/bookings/new', ['bookings.create']);
  const tours = await adminTours();
  const options = (tours ?? [])
    .filter((t) => t.published)
    .flatMap((t) =>
      t.departures
        .filter((d) => d.availability === 'available')
        .map((d) => ({ id: d.id, label: `${t.published!.title} · ${d.startDate} · ${d.seatsLeft} seats, ${d.roomsLeft} rooms left`, addons: t.published!.addons.map((a) => ({ code: a.code, name: a.name })), nights: t.published!.nights })),
    );
  return (
    <main className="dash">
      <StaffNav account={account} current="bookings" />
      <h1>Book for a caller</h1>
      <p>
        The price comes from the published tour, exactly as on the website. The caller receives the booking email and can pay online from “Find your booking”, or you record a bank
        transfer on the booking. <Link href="/admin/bookings">Back to the booking desk</Link>
      </p>
      {tours === null ? <p className="error">Tours could not be loaded (needs the “view tours” permission).</p> : <PhoneBookingForm departures={options} />}
    </main>
  );
}
