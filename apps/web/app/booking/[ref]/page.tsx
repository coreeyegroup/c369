/**
 * A booking's page: checkout while seats are held, then status, price, policy and history (Phase 2).
 * Guests reach it with the link holding their one-time token (?t=); signed-in Customers and staff without it.
 * 0.13.0 (DEC-23): passes the tour desk's contacts and "what happens next" (Website settings) to the page body.
 * Must never: send the token to another site (no-referrer), or show the booking to anyone else (the API decides).
 */
import { BookingView } from '../../../components/BookingView';
import { deskOf, siteSettings } from '../../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your booking · Connect369', referrer: 'no-referrer' as const };

export default async function BookingPage({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<{ t?: string | string[] }> }) {
  const [{ ref }, { t }, site] = await Promise.all([params, searchParams, siteSettings()]);
  return (
    <main className="wide">
      <BookingView reference={ref.toUpperCase()} token={typeof t === 'string' ? t : undefined} desk={deskOf(site)} />
    </main>
  );
}
