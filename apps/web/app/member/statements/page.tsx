/**
 * Statements (0.27.0, DEC-38; data of 0.24.0, DEC-34). 0.28.0 (DEC-39): what each month earned, entry by entry with the
 * reason, first. Then one row per month with the sale values in each state,
 * each month linked to its bookings and to a file to download, and what is still to come (payouts) from lib/workspaces.
 * Entries that came from a test payment are marked as not real money.
 * Must never: show a sale value as an earning, or a payout before Phase 6 brings real ones.
 */
import Link from 'next/link';
import { rupees } from '@c369/contracts';
import { day } from '../../../lib/format';
import { Block, LoadError, MyShell } from '../../../components/my/MyShell';
import { openWorkspace } from '../../../lib/guard';
import { monthName, readableReason } from '../../../lib/my-space';
import { memberEarnings, memberSales } from '../../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Statements · LinkUp369' };

export default async function MemberStatements() {
  const { account, ws, preview } = await openWorkspace('member');
  const [data, earnings] = preview ? [null, null] : await Promise.all([memberSales(), memberEarnings()]);
  return (
    <MyShell account={account} area="statements" preview={preview} title="Statements" lead="What you earned each month, and the bookings behind it.">
      {!data && !preview && <LoadError what="Your statements" />}
      {!earnings && !preview && <LoadError what="Your earnings" />}
      <Block title="Earnings">
        {!earnings?.months.length ? (
          <p className="my-empty">Nothing earned yet. An amount appears here when a trip you were credited with is paid, travelled and past its waiting period, and its tour has a commission plan.</p>
        ) : (
          <div className="my-months" data-testid="earnings">
            {earnings.months.map((m, i) => (
              <details key={m.month} open={i === 0}>
                <summary>
                  <span>{monthName(m.month)}</span>
                  <strong>{rupees(m.total)}</strong>
                </summary>
                <div className="table-scroll">
                  <table className="my-table">
                    <thead>
                      <tr>
                        <th scope="col">Trip</th>
                        <th scope="col">What</th>
                        <th scope="col" className="num">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {m.entries.map((e) => (
                        <tr key={e.id}>
                          <td data-label="Trip">
                            {e.tourTitle}
                            <small>{day(e.date)}</small>
                          </td>
                          <td data-label="What">
                            {e.what}
                            {e.test && <span className="my-tag wait">Test payment, not real money</span>}
                            <small>{readableReason(e.reason)}</small>
                          </td>
                          <td data-label="Amount" className="num">{rupees(e.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="my-soft">
                  {m.adjustments !== 0 && `${rupees(m.awards)} earned, ${rupees(m.adjustments)} in changes such as refunds. `}
                  {m.entries.some((e) => e.test) && `${rupees(m.entries.filter((e) => e.test).reduce((n, e) => n + e.amount, 0))} of this came from test payments and is not real money. `}
                  {m.closed ? 'This month is closed. Later changes appear in the month they happen. ' : ''}
                  <a href={`/member/earnings/${m.month}`} download>
                    Download {monthName(m.month)}
                  </a>
                </p>
              </details>
            ))}
          </div>
        )}
      </Block>
      <Block title="Credited bookings by month">
        {!data?.statements.length ? (
          <p className="my-empty">Your first monthly statement appears when a booking is credited to you.</p>
        ) : (
          <div className="table-scroll">
            <table className="my-table" data-testid="statements">
              <thead>
                <tr>
                  <th scope="col">Month</th>
                  <th scope="col" className="num">Bookings</th>
                  <th scope="col" className="num">Estimated</th>
                  <th scope="col" className="num">Eligible</th>
                  <th scope="col" className="num">On hold</th>
                  <th scope="col" className="num">Not eligible</th>
                  <th scope="col">File</th>
                </tr>
              </thead>
              <tbody>
                {data.statements.map((m) => (
                  <tr key={m.month}>
                    <td data-label="Month">
                      <Link href={`/member/sales?month=${m.month}`}>{monthName(m.month)}</Link>
                    </td>
                    <td data-label="Bookings" className="num">{m.credited}</td>
                    <td data-label="Estimated" className="num">{rupees(m.estimated.basis)}</td>
                    <td data-label="Eligible" className="num">{rupees(m.eligible.basis)}</td>
                    <td data-label="On hold" className="num">{rupees(m.held.basis)}</td>
                    <td data-label="Not eligible" className="num">{rupees(m.notEligible.basis)}</td>
                    <td data-label="File">
                      <a href={`/member/statements/${m.month}`} download aria-label={`Download ${monthName(m.month)}`}>Download</a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Block>
      <Block title="About the file">
        <p className="my-soft">Each month downloads as a CSV file that opens in Excel or Google Sheets: one line per booking, customers by initials only. States can still change until a trip is over and its waiting period has passed.</p>
      </Block>
      <Block title="Payouts">
        <p>Payouts are not open yet. Amounts you earn are recorded above and paid once payouts open; you will need verified KYC.</p>
      </Block>
      <Block title="Still to come">
        <dl className="my-terms">
          {ws.planned.map((p) => (
            <div key={p.title}>
              <dt>{p.title}</dt>
              <dd>
                {p.contents} <span className="my-soft">(Phase {p.phase})</span>
              </dd>
            </div>
          ))}
        </dl>
      </Block>
    </MyShell>
  );
}
