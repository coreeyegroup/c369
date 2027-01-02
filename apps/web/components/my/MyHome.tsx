/**
 * The first page after sign-in for Customers (/customer) and Members (/member) (0.27.0, DEC-38): the next trip, what needs
 * attention, and for Members a short view of their credited sales with their link.
 * Must never: show an amount as earned or payable (credits are sale values, in states; what was
 * earned comes from the recorded awards, 0.28.0), count people introduced, or invite a Customer to join the Member Program.
 * Consumers: /customer, /member.
 */
import Link from 'next/link';
import { rupees, type Account } from '@c369/contracts';
import { memberEarnings, memberSales, myBookings, myDisputes, myShare, programmeMe, publicTours, siteSettings } from '../../lib/session';
import { attention, groupTrips, nextTrip } from '../../lib/my-space';
import { real, tel, whatsapp } from '../../lib/site';
import { ShareLink } from '../ShareLink';
import { Block, LoadError, MyShell } from './MyShell';
import { NextTrip, TripRow } from './Trips';

export async function MyHome({ account, preview }: { account: Account; preview: boolean }) {
  const isMember = account.roles.includes('member');
  const [bookings, me, sales, share, disputes, tours, site, money] = await Promise.all([
    preview ? [] : myBookings(), programmeMe(), isMember ? memberSales() : null, isMember ? myShare() : null, isMember ? myDisputes() : null, publicTours(), siteSettings(), isMember ? memberEarnings() : null,
  ]);
  const scenery = { tours: tours ?? [], photos: site.site_photos };
  const { coming } = groupTrips(bookings ?? []);
  const next = nextTrip(coming);
  const others = coming.filter((b) => b !== next).slice(0, 3);
  const todo = attention({ bookings: bookings ?? [], me, isMember, disputes: disputes ?? [] });
  const phone = real(site.contact_phone);
  const wa = real(site.contact_whatsapp);
  const sum = sales?.summary;
  const earned = (money?.months ?? []).flatMap((m) => m.entries).reduce((n, e) => n + (e.test ? 0 : e.amount), 0); // test payments are not money
  return (
    <MyShell account={account} area="home" title={`Hello, ${account.displayName.split(' ')[0]}`} preview={preview}>
      {todo.length > 0 && (
        <Block title="Needs your attention">
          <ul className="my-todo" data-testid="attention">
            {todo.map((t) => (
              <li key={t.id} className={t.urgent ? 'urgent' : undefined}>
                <div>
                  <strong>{t.title}</strong>
                  <span>{t.detail}</span>
                </div>
                <Link href={t.href} aria-label={`${t.action}: ${t.title}`}>
                  {t.action}
                </Link>
              </li>
            ))}
          </ul>
        </Block>
      )}
      <Block title="Your next trip" action={coming.length > 0 && <Link href="/customer/trips">All trips</Link>}>
        {bookings === null ? (
          <LoadError what="Your trips" />
        ) : next ? (
          <>
            <NextTrip b={next} scenery={scenery} />
            {others.length > 0 && (
              <ul className="my-trips">
                {others.map((b) => (
                  <TripRow key={b.id} b={b} scenery={scenery} />
                ))}
              </ul>
            )}
          </>
        ) : (
          <div className="my-empty">
            <p>No trip is planned yet.</p>
            <p>
              <Link className="my-btn" href="/tours">
                Find a trip
              </Link>{' '}
              <Link href="/booking/lookup">Booked without signing in? Find your booking</Link>
            </p>
          </div>
        )}
      </Block>
      {isMember && (
        <Block title="Business" action={<Link href="/member/sales">All sales</Link>}>
          {sum ? (
            <dl className="my-figures" data-testid="business-summary">
              <div>
                <dt>Estimated</dt>
                <dd>{sum.estimated.count}</dd>
                <dd className="my-soft">{rupees(sum.estimated.basis)} sale value</dd>
              </div>
              <div>
                <dt>Eligible</dt>
                <dd>{sum.eligible.count}</dd>
                <dd className="my-soft">{rupees(sum.eligible.basis)} sale value</dd>
              </div>
              <div>
                <dt>On hold</dt>
                <dd>{sum.held.count}</dd>
                <dd className="my-soft">{rupees(sum.held.basis)} sale value</dd>
              </div>
            </dl>
          ) : (
            <LoadError what="Your credited bookings" />
          )}
          <p className="my-soft">
            These are the values of trips you were credited with, not your earnings.{' '}
            {money?.months.length ? (
              <>
                You have earned <strong>{rupees(earned)}</strong> so far, without test payments. <Link href="/member/statements">See how</Link>, or see <Link href="/member/payouts">your payouts</Link>.
              </>
            ) : (
              'You have not earned a commission yet.'
            )}
          </p>
          {share && <ShareLink path={share.path} />}
        </Block>
      )}
      <Block title="Help">
        <p>
          {phone && (
            <>
              Call <a href={tel(phone)}>{phone}</a>.{' '}
            </>
          )}
          {wa && (
            <>
              <a href={whatsapp(wa, 'Hello, I have a question about my trip.')} rel="noopener">
                WhatsApp us
              </a>
              .{' '}
            </>
          )}
          <Link href="/contact">Contact us</Link> about a change, a cancellation or anything else. Not happy with something? <Link href="/grievance">Raise a complaint</Link> or{' '}
          <Link href="/grievance/track">follow one you raised</Link>.
        </p>
      </Block>
    </MyShell>
  );
}
