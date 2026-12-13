/**
 * A booking's page: checkout while seats are held, then status, price, policy and history (Phase 2).
 * Guests reach it with the link holding their one-time token (?t=); signed-in Customers and staff without it.
 * Must never: send the token to another site (no-referrer), or show the booking to anyone else (the API decides).
 */
import { BookingView } from '../../../components/BookingView';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your booking · Connect369', referrer: 'no-referrer' as const };

export default async function BookingPage({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<{ t?: string | string[] }> }) {
  const { ref } = await params;
  const t = (await searchParams).t;
  return (
    <main>
      <BookingView reference={ref.toUpperCase()} token={typeof t === 'string' ? t : undefined} />
    </main>
  );
}
