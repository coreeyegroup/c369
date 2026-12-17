/**
 * Booking desk page (Phase 2): the queue, decisions, waitlist and booking options. The API decides every action.
 * Must never: be the only check on who may see bookings.
 */
import { notFound } from 'next/navigation';
import { BOOKING_STATUSES } from '@c369/contracts';
import { BookingDesk } from '../../../components/BookingDesk';
import { StaffNav } from '../../../components/StaffNav';
import { requireAccount } from '../../../lib/guard';
import Link from 'next/link';
import { bookingCounts, bookingQueue, bookingSettings, suppliersList, waitlist } from '../../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Booking desk · Connect369' };

export default async function BookingsAdmin({ searchParams }: { searchParams: Promise<{ status?: string; ref?: string }> }) {
  const account = await requireAccount('/admin/bookings', '/admin/sign-in');
  const can = account.permissions ?? [];
  if (!can.includes('bookings.read')) notFound();
  const sp = await searchParams;
  const raw = sp.status ?? '';
  const ref = (sp.ref ?? '').trim().toUpperCase();
  const status = (BOOKING_STATUSES as readonly string[]).includes(raw) ? raw : '';
  const [all, wl, settings, counts, sup] = await Promise.all([
    bookingQueue(status || undefined), waitlist(), bookingSettings(), bookingCounts(),
    can.includes('suppliers.read') || can.includes('bookings.update') ? suppliersList() : Promise.resolve(null),
  ]);
  const bookings = all && ref ? all.filter((b) => b.reference === ref) : all;
  return (
    <main className="dash">
      <StaffNav account={account} current="bookings" />
      <h1>Booking desk</h1>
      <p>
        Waiting for confirmation comes first. Confirm once the hotel or operator confirms. Each booking shows its messages to the customer and, under “Payments and aftercare”, its money,
        cancellations, changes, suppliers, delivery and documents.{can.includes('bookings.create') ? ' ' : ''}
        {can.includes('bookings.create') && <Link href="/admin/bookings/new">Book for a caller (phone booking)</Link>}
        {ref ? (
          <>
            {' '}
            · Showing {ref} only. <Link href="/admin/bookings">Show all</Link>
          </>
        ) : null}
      </p>
      {bookings === null ? (
        <p className="error" role="alert">
          Bookings could not be loaded. Try again.
        </p>
      ) : (
        <BookingDesk bookings={bookings} status={status} waitlist={wl} settings={settings} can={can} counts={counts ?? {}} suppliers={sup ?? []} />
      )}
    </main>
  );
}
