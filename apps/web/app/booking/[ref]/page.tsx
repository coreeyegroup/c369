/**
 * A booking's page: checkout while seats are held, then status, price, policy and history (Phase 2).
 * Guests reach it with the link holding their one-time token (?t=); signed-in Customers and staff without it.
 * 0.13.0 (DEC-23): passes the tour desk's contacts and "what happens next" (Website settings) to the page body.
 * 0.27.0 (DEC-38): a signed-in person gets a way back to My trips.
 * Must never: send the token to another site (no-referrer), or show the booking to anyone else (the API decides).
 */
import Link from 'next/link';
import { BookingView } from '../../../components/BookingView';
import { currentAccount, deskOf, siteSettings } from '../../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your booking · LinkUp369', referrer: 'no-referrer' as const };

export default async function BookingPage({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<{ t?: string | string[] }> }) {
  const [{ ref }, { t }, site, account] = await Promise.all([params, searchParams, siteSettings(), currentAccount()]);
  return (
    <main className="wide">
      {account && !t && (
        <p className="back-link">
          <Link href="/customer/trips">Back to my trips</Link>
        </p>
      )}
      <BookingView reference={ref.toUpperCase()} token={typeof t === 'string' ? t : undefined} desk={deskOf(site)} />
    </main>
  );
}
