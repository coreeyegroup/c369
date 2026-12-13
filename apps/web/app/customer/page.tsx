/**
 * Customer dashboard: tours and bookings are live (Phase 2); payments, documents and support arrive later (listed with
 * their phase).
 * Must never: require or suggest joining any programme to buy.
 */
import { loginLabel } from '@c369/contracts';
import Link from 'next/link';
import { DashboardHeader, LivePanel, PlannedPanels } from '../../components/Panels';
import { openWorkspace } from '../../lib/guard';
import { day, rupees } from '../../lib/format';
import { myBookings } from '../../lib/session';
import { BOOKING_STATUS_WORDS } from '@c369/contracts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Customer dashboard · Connect369' };

export default async function CustomerDashboard() {
  const { account, ws, preview } = await openWorkspace('customer');
  const bookings = preview ? [] : await myBookings();
  return (
    <main className="dash">
      <DashboardHeader ws={ws} preview={preview} />
      <div className="grid">
        <LivePanel title="Your profile">
          <p>
            {account.displayName}
            <br />
            {loginLabel(account)}
          </p>
          <Link href="/account">Account details</Link>
        </LivePanel>
        <LivePanel title="Browse tours">
          <p>Domestic and international packages with dates, seats left and an itemised price before you hold seats.</p>
          <Link href="/tours">See all tours</Link>
        </LivePanel>
        <LivePanel title="My bookings" wide>
          {bookings === null ? (
            <p className="error" role="alert">
              Your bookings could not be loaded. Try again.
            </p>
          ) : bookings.length === 0 ? (
            <p className="empty">
              No bookings yet. <Link href="/tours">Find a tour</Link>. Booked as a guest? <Link href="/booking/lookup">Find it with your email</Link>.
            </p>
          ) : (
            <table className="accounts">
              <thead>
                <tr>
                  <th scope="col">Reference</th>
                  <th scope="col">Tour</th>
                  <th scope="col">Dates</th>
                  <th scope="col">Total</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <Link href={`/booking/${b.reference}`}>{b.reference}</Link>
                    </td>
                    <td>{b.tourTitle}</td>
                    <td>{day(b.startDate)}</td>
                    <td>{rupees(b.total)}</td>
                    <td>{BOOKING_STATUS_WORDS[b.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </LivePanel>
        <PlannedPanels panels={ws.planned} />
      </div>
    </main>
  );
}
