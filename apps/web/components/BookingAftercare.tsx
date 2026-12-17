'use client';
/**
 * Staff panel for one booking's money and aftercare (0.23.0, DEC-33): payments (record offline, verify as a second
 * person, mark a flagged payment reviewed, sandbox chargeback), refunds (request, approve, record an offline
 * refund), cancellations (ask with the policy estimate, decide as a second person), changes (substitution, add-ons,
 * itinerary), supplier confirmations, delivery evidence, documents and the change history.
 * Each control shows only with its permission; the API checks every action again (scope, separation of duties,
 * amount limits, the Owner threshold).
 * Must never: compute money (the API does), or hide why an action was refused.
 * Consumers: BookingDesk.
 */
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import {
  CANCELLATION_CAUSES, DOCUMENT_WORDS, FULFILLMENT_WORDS, PAYMENT_STATUS_WORDS, REFUND_STATUS_WORDS, SUPPLIER_KINDS, type Booking, type BookingDocument, type CancellationCalc,
} from '@c369/contracts';
import { api, message } from './api';
import { DocumentView } from './DocumentView';
import { day, ist, rupees } from '../lib/format';

export type SupplierOption = { id: string; name: string; kind: (typeof SUPPLIER_KINDS)[number]; status: string };
const paise = (v: FormDataEntryValue | null) => Math.round(Number(v ?? 0) * 100);

export function BookingAftercare({ b, can, suppliers }: { b: Booking; can: string[]; suppliers: SupplierOption[] }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  const [doc, setDoc] = useState<BookingDocument | null>(null);
  const [est, setEst] = useState<CancellationCalc | null>(null);
  const has = (p: string) => can.includes(p);
  const m = b.money;
  const live = b.status === 'confirmed' || b.status === 'pending_confirmation';
  const travellers = b.travellers.map((t, i) => ({ ...t, position: i + 1, status: b.travellerStatus[i] ?? 'active' }));

  async function run(method: string, url: string, body: unknown, ok: string) {
    setBusy(true);
    setError('');
    setDone('');
    const r = await api(method, url, body);
    setBusy(false);
    if (!r.ok) return setError(message(r));
    setDone(ok);
    router.refresh();
  }
  /** Passes the form's fields and the value of the button that sent it (approve / reject, add / remove). */
  const submit = (fn: (f: FormData, action: string) => void) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    fn(new FormData(e.currentTarget), ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value ?? '');
  };
  async function view(number: string) {
    const r = await api('POST', `/api/admin/bookings/${b.id}/documents/${encodeURIComponent(number)}`, {});
    if (r.ok) setDoc(r.data);
    else setError(message(r));
  }
  function cancelBody(f: FormData) {
    const positions = f.getAll('pos').map(Number);
    const override = f.get('override');
    return {
      scope: positions.length ? 'travellers' : 'full', positions, roomsReleased: Number(f.get('rooms') || 0), cause: f.get('cause'), reason: f.get('reason'),
      ...(f.get('share') ? { shareValue: paise(f.get('share')) } : {}),
      ...(override ? { overrideRefund: paise(override), overrideReason: f.get('overrideReason') } : {}),
    };
  }

  return (
    <details className="aftercare">
      <summary>
        Payments and aftercare{m ? ` · paid ${rupees(m.paid)} of ${rupees(m.value)}${m.due ? ` · ${rupees(m.due)} to pay` : ''}` : ''}
        {b.cancellation?.status === 'requested' ? ' · cancellation asked' : ''}
        {b.refunds.some((r) => r.status === 'requested') ? ' · refund to approve' : ''}
        {b.payments.some((p) => p.review && !p.reviewed) ? ' · payment to review' : ''}
      </summary>
      <div aria-live="polite">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {done && (
          <p role="status" className="banner success">
            {done}
          </p>
        )}
      </div>
      {m && (
        <p>
          Value {rupees(m.value)} · paid {rupees(m.paid)} · refunded {rupees(m.refunded)}
          {m.disputed ? ` · lost in chargebacks ${rupees(m.disputed)}` : ''} · <strong>to pay {rupees(m.due)}</strong>
          {m.credit ? ` · credit ${rupees(m.credit)}` : ''}
          {m.balanceDueDate ? ` · balance due ${day(m.balanceDueDate)}` : ''} · delivery: {FULFILLMENT_WORDS[b.fulfillment]} · {b.channel === 'phone' ? 'phone booking' : 'online booking'}
          {m.sandbox ? ' · sandbox payments' : ''}
        </p>
      )}

      <h4>Payments</h4>
      {b.payments.length === 0 ? (
        <p className="empty">No payments yet.</p>
      ) : (
        <ul className="plain">
          {b.payments.map((p) => (
            <li key={p.id} className={p.review && !p.reviewed ? 'exception' : undefined}>
              {rupees(p.capturedAmount ?? p.amount)} · {p.purpose} · {p.method.replace('_', ' ')} · {PAYMENT_STATUS_WORDS[p.status]}
              {p.providerPaymentId ? ` · ${p.providerPaymentId}` : ''}
              {p.evidenceRef ? ` · ref ${p.evidenceRef}` : ''} · {ist(p.capturedAt ?? p.createdAt)}
              {p.review && <div className="note">Needs a look: {p.review}{p.reviewed ? ' (reviewed)' : ''}</div>}
              {has('payments.record') && p.status === 'unverified' && (
                <form className="grid-form" onSubmit={submit((f, action) => void run('POST', `/api/admin/payments/${p.id}/verify`, { approve: action !== 'no', note: f.get('note') }, 'Payment decided.'))}>
                  <input name="note" required minLength={3} placeholder="Checked against the bank statement…" aria-label="Verification note" />
                  <button className="small" value="yes" disabled={busy}>
                    Verify
                  </button>
                  <button className="small secondary" value="no" disabled={busy}>
                    Not received
                  </button>
                </form>
              )}
              {has('payments.record') && p.review && !p.reviewed && (
                <form className="grid-form" onSubmit={submit((f) => void run('POST', `/api/admin/payments/${p.id}/review`, { note: f.get('note') }, 'Marked reviewed.'))}>
                  <input name="note" required minLength={3} placeholder="What was done" aria-label="Review note" />
                  <button className="small secondary" disabled={busy}>
                    Mark reviewed
                  </button>
                </form>
              )}
              {has('payments.record') && p.status === 'captured' && p.provider === 'sandbox' && (
                <button type="button" className="small secondary" disabled={busy} onClick={() => void run('POST', `/api/admin/payments/${p.id}/sandbox-dispute`, undefined, 'Test chargeback raised.')}>
                  Test a chargeback
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {has('payments.record') && live && (
        <form className="grid-form" onSubmit={submit((f) => void run('POST', `/api/admin/bookings/${b.id}/payments/manual`, { amount: paise(f.get('amount')), method: f.get('method'), evidenceRef: f.get('ref'), note: f.get('note') ?? '' }, 'Offline payment recorded; a second person verifies it.'))}>
          <strong>Record an offline payment:</strong>
          <input name="amount" type="number" min="1" step="0.01" required placeholder="₹" className="tiny" aria-label="Amount in rupees" />
          <select name="method" aria-label="Method">
            <option value="bank_transfer">Bank transfer</option>
            <option value="upi">UPI</option>
            <option value="cash">Cash</option>
            <option value="cheque">Cheque</option>
          </select>
          <input name="ref" required minLength={3} placeholder="UTR or transaction reference (no account numbers)" aria-label="Reference" />
          <input name="note" placeholder="Note" aria-label="Note" />
          <button className="small" disabled={busy}>
            Record
          </button>
        </form>
      )}

      <h4>Refunds</h4>
      {b.refunds.length === 0 ? (
        <p className="empty">No refunds.</p>
      ) : (
        <ul className="plain">
          {b.refunds.map((r) => (
            <li key={r.id}>
              {rupees(r.amount)} · {r.kind.replace(/_/g, ' ')} · {REFUND_STATUS_WORDS[r.status]} · {r.reason}
              {r.offlineRef ? ` · ${r.offlineRef}` : ''}
              {r.lastError ? ` · ${r.lastError}` : ''}
              {typeof r.calc?.rule === 'string' ? ` · rule ${r.calc.rule}` : ''}
              {has('refunds.approve') && r.status === 'requested' && (
                <form className="grid-form" onSubmit={submit((f, action) => void run('POST', `/api/admin/refunds/${r.id}/decision`, { approve: action !== 'no', note: f.get('note') }, 'Refund decided.'))}>
                  <input name="note" required minLength={3} placeholder="Decision note" aria-label="Decision note" />
                  <button className="small" value="yes" disabled={busy}>
                    Approve
                  </button>
                  <button className="small secondary" value="no" disabled={busy}>
                    Reject
                  </button>
                </form>
              )}
              {has('payments.record') && r.status === 'approved' && r.provider === 'offline' && (
                <form className="grid-form" onSubmit={submit((f) => void run('POST', `/api/admin/refunds/${r.id}/offline-paid`, { reference: f.get('ref') }, 'Offline refund recorded.'))}>
                  <input name="ref" required minLength={3} placeholder="Bank reference of the refund" aria-label="Refund bank reference" />
                  <button className="small" disabled={busy}>
                    Paid
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      {has('refunds.request') && b.payments.some((p) => p.status === 'captured') && (
        <form className="grid-form" onSubmit={submit((f) => void run('POST', `/api/admin/bookings/${b.id}/refunds`, { paymentId: f.get('payment'), amount: paise(f.get('amount')), kind: f.get('kind'), reason: f.get('reason') }, 'Refund requested; another person approves it.'))}>
          <strong>Request a refund:</strong>
          <select name="payment" aria-label="From payment">
            {b.payments
              .filter((p) => p.status === 'captured')
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {rupees(p.capturedAmount ?? p.amount)} {p.method.replace('_', ' ')} {ist(p.capturedAt ?? p.createdAt)}
                </option>
              ))}
          </select>
          <input name="amount" type="number" min="1" step="0.01" required placeholder="₹" className="tiny" aria-label="Refund in rupees" />
          <select name="kind" aria-label="Kind">
            <option value="goodwill">Goodwill</option>
            <option value="amendment">After a change</option>
            <option value="overpayment">Overpayment</option>
          </select>
          <input name="reason" required minLength={3} placeholder="Reason" aria-label="Refund reason" />
          <button className="small" disabled={busy}>
            Request
          </button>
        </form>
      )}

      <h4>Cancellation</h4>
      {b.cancellation && (
        <div className={b.cancellation.status === 'requested' ? 'exception' : undefined}>
          <p>
            {b.cancellation.scope === 'full' ? 'Whole booking' : `Travellers ${b.cancellation.positions.join(', ')}`} · asked by the {b.cancellation.requestedVia} · {b.cancellation.cause.replace('_', ' ')} · {b.cancellation.status} · {b.cancellation.reason}
          </p>
          <p className="note">
            {b.cancellation.calc.daysBefore} days before · {b.cancellation.calc.refundPercent}% · base {rupees(b.cancellation.calc.base)} · charge {rupees(b.cancellation.calc.charge)}
            {b.cancellation.calc.chargeCapped ? ' (capped at paid)' : ''} · refund {rupees(b.cancellation.calc.refund)}
            {b.cancellation.overrideRefund !== null ? ` · override ${rupees(b.cancellation.overrideRefund)}: ${b.cancellation.overrideReason}` : ''} · rule {b.cancellation.calc.rule}
          </p>
          {has('bookings.cancel.approve') && b.cancellation.status === 'requested' && (
            <form className="grid-form" onSubmit={submit((f, action) => void run('POST', `/api/admin/cancellations/${b.cancellation!.id}/decision`, { approve: action !== 'no', note: f.get('note') }, 'Cancellation decided.'))}>
              <input name="note" required minLength={3} placeholder="Decision note (the refund is worked out again today)" aria-label="Cancellation decision note" />
              <button className="small" value="yes" disabled={busy}>
                Approve and refund
              </button>
              <button className="small secondary" value="no" disabled={busy}>
                Reject
              </button>
            </form>
          )}
        </div>
      )}
      {has('bookings.update') && live && b.cancellation?.status !== 'requested' && (
        <form onSubmit={submit((f) => void run('POST', `/api/admin/bookings/${b.id}/cancellations`, cancelBody(f), 'Cancellation asked; a second person decides it.'))} onChange={() => setEst(null)}>
          <fieldset>
            <legend>Cancel all or some travellers (tick none for the whole booking)</legend>
            {travellers
              .filter((t) => t.status === 'active')
              .map((t) => (
                <label key={t.position} className="check">
                  <input type="checkbox" name="pos" value={t.position} /> {t.fullName}
                </label>
              ))}
          </fieldset>
          <div className="grid-form">
            <select name="cause" aria-label="Cause">
              {CANCELLATION_CAUSES.map((c) => (
                <option key={c} value={c}>
                  {c === 'customer' ? 'Customer asked' : c === 'operator' ? 'We cancelled (full refund)' : c === 'supplier' ? 'Supplier failed (full refund)' : 'Force majeure (policy)'}
                </option>
              ))}
            </select>
            <input name="rooms" type="number" min="0" defaultValue={0} className="tiny" aria-label="Rooms released (some travellers)" title="Rooms released" />
            <input name="share" type="number" min="0" step="0.01" placeholder="Value of their part ₹ (optional)" aria-label="Value of the cancelled part" />
            <input name="reason" required minLength={3} placeholder="Reason" aria-label="Cancellation reason" />
            <input name="override" type="number" min="0" step="0.01" placeholder="Different refund ₹ (optional)" aria-label="Different refund" />
            <input name="overrideReason" minLength={3} placeholder="Why a different refund" aria-label="Why a different refund" />
            <button
              type="button"
              className="small secondary"
              onClick={async (e) => {
                const r = await api('POST', `/api/admin/bookings/${b.id}/cancellation-estimate`, cancelBody(new FormData(e.currentTarget.form!)));
                if (r.ok) setEst(r.data);
                else setError(message(r));
              }}
            >
              Estimate
            </button>
            <button className="small" disabled={busy}>
              Ask to cancel
            </button>
          </div>
          {est && (
            <p className="note" role="status">
              {est.daysBefore} days before · {est.refundPercent}% · base {rupees(est.base)} · charge {rupees(est.charge)} · refund {rupees(est.refund)} · value falls by {rupees(est.valueReduction)}
            </p>
          )}
        </form>
      )}

      {has('bookings.update') && live && (
        <>
          <h4>Changes</h4>
          <form className="grid-form" onSubmit={submit((f) => void run('POST', `/api/admin/bookings/${b.id}/substitution`, { position: Number(f.get('position')), traveller: { fullName: f.get('name'), kind: travellers.find((t) => t.position === Number(f.get('position')))?.kind, age: f.get('age') ? Number(f.get('age')) : null }, reason: f.get('reason') }, 'Traveller replaced.'))}>
            <strong>Substitute:</strong>
            <select name="position" aria-label="Traveller to replace">
              {travellers
                .filter((t) => t.status === 'active')
                .map((t) => (
                  <option key={t.position} value={t.position}>
                    {t.fullName} ({t.kind.replace(/_/g, ' ')})
                  </option>
                ))}
            </select>
            <input name="name" required minLength={2} placeholder="New traveller's full name" aria-label="New traveller" />
            <input name="age" type="number" min="0" max="120" placeholder="Age" className="tiny" aria-label="Age" />
            <input name="reason" required minLength={3} placeholder="Reason" aria-label="Substitution reason" />
            <button className="small" disabled={busy}>
              Replace
            </button>
          </form>
          <form className="grid-form" onSubmit={submit((f, action) => void run('POST', `/api/admin/bookings/${b.id}/addons`, { code: f.get('code'), action: action || 'add', reason: f.get('reason') }, 'Add-on changed.'))}>
            <strong>Add-on:</strong>
            <input name="code" required placeholder="Add-on code (from the tour)" aria-label="Add-on code" />
            <input name="reason" required minLength={3} placeholder="Reason" aria-label="Add-on reason" />
            <button className="small" value="add" disabled={busy}>
              Add
            </button>
            <button className="small secondary" value="remove" disabled={busy}>
              Remove
            </button>
          </form>
          <form className="grid-form" onSubmit={submit((f) => void run('POST', `/api/admin/bookings/${b.id}/itinerary`, { change: f.get('change'), priceDelta: paise(f.get('delta')), reason: f.get('reason') }, 'Itinerary change recorded.'))}>
            <strong>Itinerary:</strong>
            <input name="change" required minLength={3} placeholder="What changes" aria-label="Itinerary change" />
            <input name="delta" type="number" step="0.01" defaultValue={0} className="tiny" aria-label="Price change in rupees (negative lowers)" title="Price change ₹" />
            <input name="reason" required minLength={3} placeholder="Reason" aria-label="Itinerary reason" />
            <button className="small" disabled={busy}>
              Record
            </button>
          </form>
        </>
      )}

      {(has('bookings.update') || has('suppliers.update')) && live && (
        <>
          <h4>Suppliers</h4>
          {b.suppliers.length > 0 && (
            <ul className="plain">
              {b.suppliers.map((s) => (
                <li key={s.id}>
                  {s.supplierName} · {s.service} · {s.status}
                  {s.confirmationRef ? ` · ${s.confirmationRef}` : ''}
                  {s.note ? ` · ${s.note}` : ''}
                </li>
              ))}
            </ul>
          )}
          {suppliers.length === 0 ? (
            <p className="empty">No suppliers on record yet (Suppliers page).</p>
          ) : (
            <form className="grid-form" onSubmit={submit((f) => void run('POST', `/api/admin/bookings/${b.id}/suppliers`, { supplierId: f.get('supplier'), service: f.get('service'), status: f.get('status'), confirmationRef: f.get('ref') ?? '', note: f.get('note') ?? '' }, 'Supplier record saved.'))}>
              <select name="supplier" aria-label="Supplier">
                {suppliers
                  .filter((s) => s.status === 'active')
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.kind})
                    </option>
                  ))}
              </select>
              <input name="service" required minLength={2} placeholder="Service, e.g. 1 double room, 3 nights" aria-label="Service" />
              <select name="status" aria-label="Status">
                <option value="requested">Requested</option>
                <option value="confirmed">Confirmed</option>
                <option value="declined">Declined</option>
                <option value="cancelled">Cancelled</option>
              </select>
              <input name="ref" placeholder="Confirmation number" aria-label="Confirmation number" />
              <input name="note" placeholder="Note" aria-label="Supplier note" />
              <button className="small" disabled={busy}>
                Save
              </button>
            </form>
          )}
        </>
      )}

      {has('bookings.update') && b.status === 'confirmed' && (
        <>
          <h4>Delivery</h4>
          {b.fulfillment === 'not_started' ? (
            <form className="grid-form" onSubmit={submit((f) => void run('POST', `/api/admin/bookings/${b.id}/fulfillment`, { outcome: f.get('outcome'), evidence: f.get('evidence'), noShowPositions: f.getAll('noshow').map(Number) }, 'Delivery recorded.'))}>
              <select name="outcome" aria-label="Outcome">
                <option value="completed">Travelled: completed</option>
                <option value="partially_performed">Partly delivered</option>
                <option value="no_show">Did not travel (no-show)</option>
              </select>
              <input name="evidence" required minLength={3} placeholder="Evidence: tour leader report, hotel checkout, supplier confirmation…" aria-label="Evidence" />
              {travellers
                .filter((t) => t.status === 'active')
                .map((t) => (
                  <label key={t.position} className="check">
                    <input type="checkbox" name="noshow" value={t.position} /> {t.fullName} did not travel
                  </label>
                ))}
              <button className="small" disabled={busy}>
                Record
              </button>
            </form>
          ) : (
            <p>{FULFILLMENT_WORDS[b.fulfillment]}</p>
          )}
          <button type="button" className="small secondary" disabled={busy} onClick={() => void run('POST', `/api/admin/bookings/${b.id}/voucher`, undefined, 'Voucher issued and sent.')}>
            Issue the voucher now{m && m.due > 0 ? ' (balance still due)' : ''}
          </button>
        </>
      )}

      <h4>Documents</h4>
      {b.documents.length === 0 ? (
        <p className="empty">None yet.</p>
      ) : (
        <ul className="plain">
          {b.documents.map((d) => (
            <li key={d.id}>
              <button type="button" className="link-button" onClick={() => void view(d.number)}>
                {DOCUMENT_WORDS[d.kind]} {d.number}
              </button>
              {d.amount ? ` · ${rupees(d.amount)}` : ''} · {ist(d.issuedAt)}
              {d.status === 'superseded' ? ' · replaced' : ''}
            </li>
          ))}
        </ul>
      )}
      {b.amendments.length > 0 && (
        <details>
          <summary>Changes after booking ({b.amendments.length})</summary>
          <ol className="history">
            {b.amendments.map((a, i) => (
              <li key={i}>
                {ist(a.at)} · {a.kind.replace(/_/g, ' ')}
                {a.priceDelta ? ` · ${a.priceDelta > 0 ? '+' : '−'}${rupees(Math.abs(a.priceDelta))}` : ''} · {a.reason}
              </li>
            ))}
          </ol>
        </details>
      )}
      {doc && <DocumentView doc={doc} onClose={() => setDoc(null)} />}
    </details>
  );
}
