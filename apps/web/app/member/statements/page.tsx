/**
 * Statements and payouts (0.27.0, DEC-38; data of 0.24.0, DEC-34): one row per month with the sale values in each state,
 * each month linked to its bookings and to a file to download, and what is still to come (amounts, adjustments, payouts) from lib/workspaces.
 * Must never: show a sale value as an earning, or a payout before Phase 6 brings real ones.
 */
import Link from 'next/link';
import { rupees } from '@c369/contracts';
import { Block, LoadError, MyShell } from '../../../components/my/MyShell';
import { openWorkspace } from '../../../lib/guard';
import { monthName } from '../../../lib/my-space';
import { memberSales } from '../../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Statements · LinkUp369' };

export default async function MemberStatements() {
  const { account, ws, preview } = await openWorkspace('member');
  const data = preview ? null : await memberSales();
  return (
    <MyShell account={account} area="statements" preview={preview} title="Statements" lead="The value of bookings credited to you each month. These are not earnings.">
      {!data && !preview && <LoadError what="Your statements" />}
      <Block title="By month">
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
        <p>None yet. Payouts open once a commission plan is approved and published, and need verified KYC.</p>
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
