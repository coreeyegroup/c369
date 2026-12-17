/**
 * Member dashboard. 0.21.0 (DEC-31): a welcome, the Member's own share link, how sharing works in plain words, and how
 * many bookings followed their link (counts only).
 * Must never: show a customer's name or details to a Member, promise or estimate income, or treat recruiting as a sale.
 * 0.22.0 (DEC-32): two parts, as in the approved site preview: "My trips" (the Member's own bookings, read from their
 * account) and "My business" (sharing, attributed bookings, and the earnings and payout panels as they open).
 * Consumers: Members (role member).
 */
import Link from 'next/link';
import { DashboardHeader, LivePanel, PlannedPanels } from '../../components/Panels';
import { ShareLink } from '../../components/ShareLink';
import { openWorkspace } from '../../lib/guard';
import { myBookings, myShare } from '../../lib/session';
import { BOOKING_STATUS_WORDS } from '@c369/contracts';
import { day } from '../../lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Member dashboard · Connect369' };

export default async function MemberDashboard() {
  const { account, ws, preview } = await openWorkspace('member');
  const isMember = account.roles.includes('member');
  const [share, bookings] = await Promise.all([isMember ? myShare() : null, myBookings()]);
  const trips = (bookings ?? []).slice().sort((a, b) => b.startDate.localeCompare(a.startDate));
  return (
    <main className="dash th">
      <DashboardHeader ws={ws} preview={preview} />
      <nav className="member-tabs" aria-label="Member area">
        <a href="#trips">My trips</a>
        <a href="#business">My business</a>
      </nav>
      <section id="trips" aria-labelledby="trips-title">
        <h2 id="trips-title">My trips</h2>
        {trips.length ? (
          trips.map((b) => (
            <article className="m-trip" key={b.id}>
              <div>
                <h3>{b.tourTitle}</h3>
                <p>
                  {day(b.startDate)} to {day(b.endDate)} · {b.seats} {b.seats === 1 ? 'traveller' : 'travellers'} · {b.category === 'international' ? 'International' : 'India'} · Booking {b.reference}
                </p>
              </div>
              <div className="r">
                <span className={`tag${b.status === 'confirmed' ? ' ok' : b.status === 'pending_confirmation' || b.status === 'held' ? ' wait' : ''}`}>{BOOKING_STATUS_WORDS[b.status]}</span>
                <Link className="more" href={`/booking/${b.reference}`}>
                  Booking details
                </Link>
              </div>
            </article>
          ))
        ) : (
          <p className="soft">
            No trips booked with this account yet. <Link href="/tours">Find a trip</Link>
          </p>
        )}
      </section>
      <h2 id="business">My business</h2>
      <div className="grid">
        <LivePanel title="Your status">
          <p data-testid="member-status">{isMember ? 'Member role active. Enrolment and agreement open in Phase 4.' : 'Not a Member.'}</p>
        </LivePanel>
        {share && (
          <LivePanel title="Share journeys you believe in" wide>
            <p className="welcome">
              Welcome, {account.displayName.split(' ')[0]}. Connect369 grows the way good journeys always have: one person tells another. Send your link to people
              you would travel with, or use the share buttons on any journey while you are signed in.
            </p>
            <ShareLink path={share.path} />
            <ul className="share-facts">
              <li>The people you share with pay the same price as everyone else and get the same care. They never need to join anything.</li>
              <li>When someone books within {share.windowDays} days of opening your link, the booking records that you shared it. The latest link they opened counts.</li>
              <li>A booking you make through your own link is recorded, but never counts for you.</li>
              <li>Any earning follows the published Member Program rules and only ever comes from a verified sale. Nothing is paid for signing anyone up.</li>
            </ul>
            <p data-testid="share-counts">
              Bookings that followed your link: <strong>{share.bookings}</strong> ({share.confirmed} confirmed).
            </p>
            <p>
              <Link href="/tours">Find a journey to share</Link>
            </p>
          </LivePanel>
        )}
        <PlannedPanels panels={ws.planned} />
      </div>
    </main>
  );
}
