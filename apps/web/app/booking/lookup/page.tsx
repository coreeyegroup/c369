/**
 * Find a booking by its reference and the email given at checkout (for guests who lost their link).
 * Must never: say whether a reference exists when the email does not match.
 */
import { BookingLookup } from '../../../components/BookingView';

export const metadata = { title: 'Find your booking · Connect369' };

export default function Lookup() {
  return (
    <main className="narrow">
      <h1>Find your booking</h1>
      <p>Enter your booking reference (for example C369-100001) and the email you gave at checkout.</p>
      <BookingLookup />
    </main>
  );
}
