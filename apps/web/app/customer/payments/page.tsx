/**
 * Payments and documents of all the person's trips in one place (0.27.0, DEC-38): what is left to pay, payments and
 * refunds, and receipts, invoices, vouchers and credit notes to open or print. Paying itself stays on the booking page.
 * Must never: compute an amount due (the API's money summary says it), or show another person's papers.
 */
import Link from 'next/link';
import { DOCUMENT_WORDS, PAYMENT_STATUS_WORDS, REFUND_STATUS_WORDS } from '@c369/contracts';
import { DocumentButton } from '../../../components/my/DocumentButton';
import { Block, LoadError, MyShell } from '../../../components/my/MyShell';
import { requireAccount } from '../../../lib/guard';
import { day, ist, rupees } from '../../../lib/format';
import { myBookings } from '../../../lib/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Payments and documents · LinkUp369' };

const PURPOSE = { deposit: 'Deposit', full: 'Full payment', balance: 'Balance' } as const;
const METHOD = { online: 'online', bank_transfer: 'bank transfer', upi: 'UPI', cash: 'cash', cheque: 'cheque' } as const;

export default async function MyPayments() {
  const account = await requireAccount('/customer/payments');
  const bookings = await myBookings();
  const all = bookings ?? [];
  const due = all
    .filter((b) => (b.status === 'confirmed' || b.status === 'pending_confirmation') && (b.money?.due ?? 0) > 0)
    .sort((x, y) => Number(y.money!.options.length > 0) - Number(x.money!.options.length > 0) || x.startDate.localeCompare(y.startDate));
  // A payment that was started and never finished tells the person nothing, so only real outcomes are listed.
  const moves = all
    .flatMap((b) => [
      ...b.payments.filter((p) => p.status !== 'created' && p.status !== 'expired').map((p) => ({ id: p.id, b, what: `${PURPOSE[p.purpose]}, ${METHOD[p.method]}`, amount: p.capturedAmount ?? p.amount, status: PAYMENT_STATUS_WORDS[p.status], at: p.capturedAt ?? p.createdAt })),
      ...b.refunds.map((r) => ({ id: r.id, b, what: 'Refund', amount: r.amount, status: REFUND_STATUS_WORDS[r.status], at: r.completedAt ?? r.createdAt })),
    ])
    .sort((x, y) => y.at.localeCompare(x.at));
  const docs = all.flatMap((b) => b.documents.filter((d) => d.status === 'issued').map((d) => ({ ...d, b }))).sort((x, y) => y.issuedAt.localeCompare(x.issuedAt));
  return (
    <MyShell account={account} area="payments" title="Payments and documents">
      {bookings === null && <LoadError what="Your payments" />}
      {all.some((b) => b.money?.sandbox) && <p className="banner">Test payments: no real money moves on this site yet.</p>}
      <Block title="To pay">
        {due.length === 0 ? (
          <p className="my-soft">Nothing is due.</p>
        ) : (
          <div className="table-scroll">
            <table className="my-table">
              <thead>
                <tr>
                  <th scope="col">Trip</th>
                  <th scope="col">Due by</th>
                  <th scope="col" className="num">Left to pay</th>
                  <th scope="col">
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {due.map((b) => (
                  <tr key={b.id}>
                    <td data-label="Trip">{b.tourTitle}</td>
                    <td data-label="Due by">{b.money!.options.length === 0 ? (b.money!.closedReason ?? '') : b.money!.balanceDueDate ? day(b.money!.balanceDueDate) : 'Now'}</td>
                    <td data-label="Left to pay" className="num">
                      {rupees(b.money!.due)}
                    </td>
                    <td>
                      <Link href={`/booking/${b.reference}`} aria-label={`${b.money!.options.length ? 'Pay' : 'Open'} ${b.reference}`}>
                        {b.money!.options.length ? 'Pay' : 'Open'}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Block>
      <Block title="Documents">
        {docs.length === 0 ? (
          <p className="my-soft">Receipts, invoices and travel vouchers appear here once they are issued.</p>
        ) : (
          <div className="table-scroll">
            <table className="my-table" data-testid="my-documents">
              <thead>
                <tr>
                  <th scope="col">Document</th>
                  <th scope="col">Trip</th>
                  <th scope="col">Issued</th>
                  <th scope="col">
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {docs.map((d) => (
                  <tr key={d.id}>
                    <td data-label="Document">
                      {DOCUMENT_WORDS[d.kind]}
                      <small>{d.number}</small>
                    </td>
                    <td data-label="Trip">{d.b.tourTitle}</td>
                    <td data-label="Issued">{ist(d.issuedAt)}</td>
                    <td>
                      <DocumentButton reference={d.b.reference} number={d.number} label={`${DOCUMENT_WORDS[d.kind]} ${d.number}`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Block>
      <Block title="Payments and refunds">
        {moves.length === 0 ? (
          <p className="my-soft">No payments yet.</p>
        ) : (
          <div className="table-scroll">
            <table className="my-table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Trip</th>
                  <th scope="col">What</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {moves.map((m) => (
                  <tr key={m.id}>
                    <td data-label="Date">{ist(m.at)}</td>
                    <td data-label="Trip">
                      <Link href={`/booking/${m.b.reference}`}>{m.b.tourTitle}</Link>
                    </td>
                    <td data-label="What">{m.what}</td>
                    <td data-label="Status">{m.status}</td>
                    <td data-label="Amount" className="num">
                      {rupees(m.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Block>
    </MyShell>
  );
}
