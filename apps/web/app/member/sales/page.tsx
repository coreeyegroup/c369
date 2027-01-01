/**
 * The Member's credited bookings (0.27.0, DEC-38; data of 0.24.0, DEC-34): totals per state, then each booking with its
 * state and the reason, filtered by state or by statement month from the address.
 * Must never: show a customer's name, contact or booking reference, or show a sale value as an earning.
 */
import Link from 'next/link';
import { ATTRIBUTION_SOURCE_WORDS, ELIGIBILITY_STATES, ELIGIBILITY_WORDS, rupees, type EligibilityState } from '@c369/contracts';
import { Block, LoadError, MyShell } from '../../../components/my/MyShell';
import { openWorkspace } from '../../../lib/guard';
import { day } from '../../../lib/format';
import { monthName, readableReason, saleMonth } from '../../../lib/my-space';
import { memberEarnings, memberSales } from '../../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Credited sales · LinkUp369' };

const BOOKING: Record<string, string> = { pending_confirmation: 'Being confirmed', confirmed: 'Confirmed', cancelled: 'Cancelled', rejected: 'Not confirmed', waitlisted: 'On the waitlist' };

export default async function MemberSalesPage({ searchParams }: { searchParams: Promise<{ state?: string | string[]; month?: string | string[] }> }) {
  const { account, preview } = await openWorkspace('member');
  const q = await searchParams;
  const state = ELIGIBILITY_STATES.find((s) => s === q.state) ?? null;
  const month = typeof q.month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(q.month) ? q.month : null;
  const [data, money] = preview ? [null, null] : await Promise.all([memberSales(), memberEarnings()]);
  const earns = !!money && (Object.keys(money.earned).length > 0 || Object.keys(money.estimates).length > 0);
  const inMonth = (data?.sales ?? []).filter((s) => !month || saleMonth(s.creditedAt) === month);
  const list = inMonth.filter((s) => !state || s.state === state);
  const total = (st: EligibilityState) => {
    const of = inMonth.filter((s) => s.state === st);
    return { count: of.length, basis: of.reduce((n, s) => n + s.basis, 0) };
  };
  const href = (s: string | null) => {
    const p = new URLSearchParams({ ...(month ? { month } : {}), ...(s ? { state: s } : {}) }).toString();
    return `/member/sales${p ? `?${p}` : ''}`;
  };
  return (
    <MyShell account={account} area="sales" preview={preview} title="Credited sales" lead="Trips booked with your link or Member ID.">
      {!data && !preview && <LoadError what="Your credited bookings" />}
      {month && (
        <p className="my-filter">
          Credited in {monthName(month)}. <Link href={state ? `/member/sales?state=${state}` : '/member/sales'}>Show all months</Link>
        </p>
      )}
      <nav className="my-states" aria-label="Filter by state" data-testid="earnings-summary">
        <Link href={href(null)} aria-current={state ? undefined : 'page'}>
          <span>All</span>
          <strong>{inMonth.length}</strong>
        </Link>
        {ELIGIBILITY_STATES.map((s) => {
          const t = total(s);
          return (
            <Link key={s} href={href(s)} aria-current={state === s ? 'page' : undefined}>
              <span>{ELIGIBILITY_WORDS[s]}</span>
              <strong>{t.count}</strong>
              <small>{rupees(t.basis)}</small>
            </Link>
          );
        })}
      </nav>
      <Block title={state ? `${ELIGIBILITY_WORDS[state]} sales` : 'All sales'}>
        {list.length === 0 ? (
          <p className="my-empty">{inMonth.length === 0 && !month ? 'No bookings are credited to you yet. When a traveller books after opening your link, or gives your Member ID, the trip appears here.' : 'No bookings here.'}</p>
        ) : (
          <div className="table-scroll">
            <table className="my-table" data-testid="credited-bookings">
              <thead>
                <tr>
                  <th scope="col">Trip</th>
                  <th scope="col">Traveller</th>
                  <th scope="col">Booking</th>
                  <th scope="col">State</th>
                  <th scope="col" className="num">Sale value</th>
                  {earns && <th scope="col" className="num">You earn</th>}
                </tr>
              </thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.id}>
                    <td data-label="Trip">
                      {s.tourTitle}
                      <small>
                        {day(s.startDate)} to {day(s.endDate)}
                      </small>
                    </td>
                    <td data-label="Traveller">
                      {s.customer}
                      <small>
                        {s.travellers} {s.travellers === 1 ? 'person' : 'people'}
                      </small>
                    </td>
                    <td data-label="Booking">
                      {BOOKING[s.bookingStatus] ?? s.bookingStatus}
                      <small>{s.selfPurchase ? 'Your own booking' : ATTRIBUTION_SOURCE_WORDS[s.source]}</small>
                    </td>
                    <td data-label="State">
                      <span className={`my-tag ${s.state === 'eligible' ? 'ok' : s.state === 'not_eligible' ? 'off' : 'wait'}`}>{ELIGIBILITY_WORDS[s.state]}</span>
                      <small>{readableReason(s.reason)}</small>
                    </td>
                    <td data-label="Sale value" className="num">
                      {rupees(s.basis)}
                    </td>
                    {earns && (
                      <td data-label="You earn" className="num">
                        {s.id in money!.earned ? (
                          rupees(money!.earned[s.id]!)
                        ) : s.id in money!.estimates ? (
                          <>
                            {rupees(money!.estimates[s.id]!)}
                            <small>estimate</small>
                          </>
                        ) : (
                          'No amount yet'
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Block>
      <Block title="What the states mean">
        <dl className="my-terms">
          <div>
            <dt>Estimated</dt>
            <dd>Booked, but not yet paid in full, travelled{data ? ` and ${data.holdDays} days past the end of the trip` : ' and past the waiting period'}.</dd>
          </div>
          <div>
            <dt>Eligible</dt>
            <dd>All of that is done. The approved commission plan can count it.</dd>
          </div>
          <div>
            <dt>On hold</dt>
            <dd>Our team is checking something first.</dd>
          </div>
          <div>
            <dt>Not eligible</dt>
            <dd>Cancelled, not travelled, or your own booking.</dd>
          </div>
        </dl>
        <p className="my-soft">
          Sale value is what the traveller paid, not what you earn.{' '}
          {earns ? (
            <>
              An estimate is not a promise: it counts only once the sale is eligible, and can change. <Link href="/member/statements">See what you earned</Link>.
            </>
          ) : (
            'Your earning is shown here once a commission plan applies to a booking. None does so far.'
          )}{' '}
          You see travellers&apos; initials only, to protect their privacy.{' '}
          <Link href="/member/questions">Is a booking missing?</Link>
        </p>
      </Block>
    </MyShell>
  );
}
