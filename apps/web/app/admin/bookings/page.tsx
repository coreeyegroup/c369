/**
 * Booking desk page (Phase 2): the queue, decisions, waitlist and booking options. The API decides every action.
 * Must never: be the only check on who may see bookings.
 */
import { notFound } from 'next/navigation';
import { BOOKING_STATUSES } from '@c369/contracts';
import { BookingDesk } from '../../../components/BookingDesk';
import { StaffNav } from '../../../components/StaffNav';
import { requireAccount } from '../../../lib/guard';
import { bookingCounts, bookingQueue, bookingSettings, waitlist } from '../../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Booking desk · Connect369' };

export default async function BookingsAdmin({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const account = await requireAccount('/admin/bookings', '/admin/sign-in');
  const can = account.permissions ?? [];
  if (!can.includes('bookings.read')) notFound();
  const raw = (await searchParams).status ?? '';
  const status = (BOOKING_STATUSES as readonly string[]).includes(raw) ? raw : '';
  const [bookings, wl, settings, counts] = await Promise.all([bookingQueue(status || undefined), waitlist(), bookingSettings(), bookingCounts()]);
  return (
    <main className="dash">
      <StaffNav account={account} current="bookings" />
      <h1>Booking desk</h1>
      <p>Waiting for confirmation comes first. Confirm once the hotel or operator confirms; payment arrives with Phase 3. Each booking lists the emails sent to the customer.</p>
      {bookings === null ? (
        <p className="error" role="alert">
          Bookings could not be loaded. Try again.
        </p>
      ) : (
        <BookingDesk bookings={bookings} status={status} waitlist={wl} settings={settings} can={can} counts={counts ?? {}} />
      )}
    </main>
  );
}
