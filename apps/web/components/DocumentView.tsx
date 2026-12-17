'use client';
/**
 * One booking document on screen and on paper (0.23.0, DEC-33): receipt, invoice, travel voucher with the day-by-day
 * plan, or credit note. The content was frozen by the API when the document was issued; this only lays it out.
 * Sandbox documents carry a TEST mark on every page.
 * Must never: compute an amount, or keep the document after it is closed.
 * Consumers: BookingMoney (Customers), BookingAftercare (staff).
 */
import { useEffect } from 'react';
import { DOCUMENT_WORDS, type BookingDocument } from '@c369/contracts';
import { day, ist, rupees } from '../lib/format';

type Any = Record<string, any>;

export function DocumentView({ doc, onClose }: { doc: BookingDocument; onClose: () => void }) {
  const c = doc.content as Any;
  useEffect(() => {
    document.body.classList.add('doc-open');
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => {
      document.body.classList.remove('doc-open');
      window.removeEventListener('keydown', esc);
    };
  }, [onClose]);
  const seller = c.seller ?? {};
  const customer = c.customer ?? {};
  const bk = c.booking ?? {};
  return (
    <div className="doc-overlay" role="dialog" aria-modal="true" aria-labelledby="doc-title">
      <article className="doc-sheet">
        <div className="doc-tools">
          <button type="button" onClick={() => window.print()}>
            Print or save as PDF
          </button>{' '}
          <button type="button" className="secondary" onClick={onClose}>
            Close
          </button>
        </div>
        {c.test && <p className="doc-test">TEST DOCUMENT · sandbox payment, no money moved · not valid as a receipt or invoice</p>}
        <header className="doc-head">
          <div>
            <strong>{seller.name}</strong>
            {seller.brand && seller.brand !== seller.name ? <div>{seller.brand}</div> : null}
            {seller.office && <div className="note">{seller.office}</div>}
            {seller.registration && <div className="note">{seller.registration}</div>}
            {(seller.email || seller.phone) && <div className="note">{[seller.email, seller.phone].filter(Boolean).join(' · ')}</div>}
          </div>
          <div className="doc-id">
            <h2 id="doc-title">{c.title ?? DOCUMENT_WORDS[doc.kind]}</h2>
            <div>No. {doc.number}</div>
            <div>Issued {ist(doc.issuedAt)} IST</div>
            {doc.status === 'superseded' && <div className="tag">Replaced by a newer version</div>}
          </div>
        </header>
        <section className="doc-parties">
          <div>
            <p className="label">For</p>
            <p>
              {customer.name}
              {customer.email ? <br /> : null}
              {customer.email}
              {customer.mobile ? <br /> : null}
              {customer.mobile}
              {customer.gstin ? (
                <>
                  <br />
                  GSTIN {customer.gstin}
                </>
              ) : null}
            </p>
          </div>
          <div>
            <p className="label">Booking</p>
            <p>
              {doc.reference} · {bk.tour}
              <br />
              {bk.startDate && day(bk.startDate)} – {bk.endDate && day(bk.endDate)}
              {bk.destination ? (
                <>
                  <br />
                  {bk.destination}
                </>
              ) : null}
            </p>
          </div>
        </section>

        {doc.kind === 'receipt' && (
          <section>
            <p className="doc-amount">Received {rupees(c.payment?.amount ?? doc.amount)}</p>
            <p>
              {String(c.payment?.method ?? '').replace('_', ' ')} · {c.payment?.purpose}
              {c.payment?.reference ? ` · reference ${c.payment.reference}` : ''}
              {c.payment?.receivedAt ? ` · ${ist(c.payment.receivedAt)} IST` : ''}
            </p>
            {c.after && (
              <p className="note">
                Booking value {rupees(c.after.value)} · paid so far {rupees(c.after.netPaid)} · still to pay {rupees(c.after.due)}
              </p>
            )}
          </section>
        )}

        {doc.kind === 'invoice' && (
          <section>
            <table className="accounts">
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col">Qty</th>
                  <th scope="col">Rate</th>
                  <th scope="col">Amount</th>
                </tr>
              </thead>
              <tbody>
                {(c.lines ?? []).map((l: Any, i: number) => (
                  <tr key={i}>
                    <td>{l.label}</td>
                    <td>{l.quantity}</td>
                    <td>{rupees(l.unit)}</td>
                    <td>{rupees(l.amount)}</td>
                  </tr>
                ))}
                <tr>
                  <th scope="row" colSpan={3}>
                    Total
                  </th>
                  <td>
                    <strong>{rupees(c.total ?? doc.amount)}</strong>
                  </td>
                </tr>
              </tbody>
            </table>
            {c.taxNote && <p className="note">{c.taxNote}</p>}
          </section>
        )}

        {doc.kind === 'credit_note' && (
          <section>
            <p className="doc-amount">Credit {rupees(c.amount ?? doc.amount)}</p>
            <p>Against invoice {c.against}. The booking&apos;s value was reduced by a cancellation under its policy.</p>
            {c.calc && (
              <p className="note">
                {c.calc.daysBefore} days before departure · refund rate {c.calc.refundPercent}% · cancellation charge {rupees(c.calc.charge)}
              </p>
            )}
          </section>
        )}

        {doc.kind === 'voucher' && (
          <section>
            {!c.fullyPaid && <p className="note warn">A balance is still due on this booking.</p>}
            <h3>Travellers</h3>
            <ul className="plain">
              {(c.travellers ?? []).map((t: Any, i: number) => (
                <li key={i}>
                  {t.name} · {String(t.kind).replace(/_/g, ' ')}
                  {t.age !== null && t.age !== undefined ? ` · ${t.age} yrs` : ''}
                </li>
              ))}
            </ul>
            {(c.services ?? []).length > 0 && (
              <>
                <h3>Confirmed services</h3>
                <ul className="plain">
                  {c.services.map((s: Any, i: number) => (
                    <li key={i}>
                      {s.service} · {s.provider} · confirmation {s.confirmation}
                      {s.phone ? ` · ${s.phone}` : ''}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {(c.stays ?? []).length > 0 && (
              <>
                <h3>Stays</h3>
                <ul className="plain">
                  {c.stays.map((s: Any, i: number) => (
                    <li key={i}>
                      {s.nights} night{s.nights === 1 ? '' : 's'} · {s.place}
                      {s.hotel ? ` · ${s.hotel}` : ''}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <h3>Day by day</h3>
            <ol className="plain">
              {(c.itinerary ?? []).map((d: Any) => (
                <li key={d.day}>
                  <strong>
                    Day {d.day}: {d.title}
                  </strong>
                  {d.details ? <div>{d.details}</div> : null}
                </li>
              ))}
            </ol>
            {(c.changes ?? []).length > 0 && (
              <>
                <h3>Changes since booking</h3>
                <ul className="plain">
                  {c.changes.map((x: Any, i: number) => (
                    <li key={i}>{x.change}</li>
                  ))}
                </ul>
              </>
            )}
            {(c.inclusions ?? []).length > 0 && <p>Included: {c.inclusions.join(', ')}</p>}
            {(c.exclusions ?? []).length > 0 && <p>Not included: {c.exclusions.join(', ')}</p>}
            {c.emergency && (c.emergency.phone || c.emergency.whatsapp || c.emergency.email) && (
              <p>
                <strong>While you travel:</strong> {[c.emergency.phone && `Phone ${c.emergency.phone}`, c.emergency.whatsapp && `WhatsApp ${c.emergency.whatsapp}`, c.emergency.email].filter(Boolean).join(' · ')}
              </p>
            )}
            {c.policy?.policyText && <p className="note">Cancellation: {c.policy.policyText}</p>}
          </section>
        )}
      </article>
    </div>
  );
}
