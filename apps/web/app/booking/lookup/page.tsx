/**
 * Find a booking by its reference and the email given at checkout (for guests who lost their link).
 * Must never: say whether a reference exists when the email does not match.
 */
import Link from 'next/link';
import { BookingLookup } from '../../../components/BookingView';
import { deskOf, siteSettings } from '../../../lib/session';

export const metadata = { title: 'Find your booking · Connect369' };

export default async function Lookup() {
  const site = await siteSettings();
  return (
    <main className="narrow">
      <h1>Find your booking</h1>
      <p>Enter your booking reference (for example C369-100001) and the email you gave at checkout. The reference is in your booking email.</p>
      <BookingLookup desk={deskOf(site)} />
      <p className="note">
        Booked with an account? <Link href="/sign-in">Sign in</Link> to see all your bookings.
      </p>
    </main>
  );
}
