'use client';
/**
 * The Customer's payments, documents and cancellation on their booking page (0.23.0, DEC-33).
 * - Pay: the server offers deposit, full or balance with fixed amounts; the payment page opens in a new tab, and this
 *   page asks the server (which asks the provider) until the result is known. The guest token or checkout email stays
 *   in this page's memory and request bodies only, never in another address.
 * - Documents: receipts, invoice, voucher and credit notes, viewed and printed here.
 * - Cancel: the whole booking or some travellers, with the estimate from the booking's own policy; a person at the
 *   tour desk decides.
 * Must never: send an amount, or decide anything itself (the API decides every step).
 * Consumers: BookingView.
 */
import { useEffect, useRef, useState } from 'react';
import { PAYMENT_STATUS_WORDS, REFUND_STATUS_WORDS, DOCUMENT_WORDS, type Booking, type BookingDocument, type CancellationCalc } from '@c369/contracts';
import { api, message } from './api';
import { DocumentView } from './DocumentView';
import { day, ist, rupees } from '../lib/format';

export function BookingMoney({ booking: b, token, email, onChange, reload }: { booking: Booking; token?: string; email?: string; onChange: (b: Booking) => void; reload: () => Promise<void> }) {
  const proof = token ? { token } : email ? { email } : {};
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState<string | null>(null);
  const [doc, setDoc] = useState<BookingDocument | null>(null);
  const [askCancel, setAskCancel] = useState(false);
  const [estimate, setEstimate] = useState<CancellationCalc | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const m = b.money;

  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current);
  }, []);

  if (!m) return null;
  const live = b.status === 'confirmed' || b.status === 'pending_confirmation';
  const paidSomething = m.paid > 0;

  async function pay(option: string) {
    setBusy(true);
    setError('');
    const tab = window.open('', '_blank');
    const r = await api('POST', `/api/bookings/${b.reference}/payments`, { option, ...proof });
    setBusy(false);
    if (!r.ok) {
      tab?.close();
      return setError(message(r));
    }
    if (tab) tab.location.href = r.data.checkoutUrl;
    else window.open(r.data.checkoutUrl, '_blank');
    setWaiting(r.data.paymentId);
    let tries = 0;
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(async () => {
      tries++;
      const v = await api('POST', `/api/bookings/${b.reference}/payments/${r.data.paymentId}/verify`, proof);
      if ((v.ok && v.data.status !== 'created') || tries > 200) {
        if (timer.current) clearInterval(timer.current);
        setWaiting(null);
        await reload();
      }
    }, 3000);
  }

  async function view(number: string) {
    const r = await api('POST', `/api/bookings/${b.reference}/documents/${encodeURIComponent(number)}`, proof);
    if (r.ok) setDoc(r.data);
    else setError(message(r));
  }

  function chosen(form: HTMLFormElement) {
    const f = new FormData(form);
    const positions = f.getAll('pos').map(Number);
    return { scope: positions.length ? 'travellers' : 'full', positions, reason: String(f.get('reason') ?? '') };
  }

  async function estimateFor(form: HTMLFormElement) {
    const c = chosen(form);
    const r = await api('POST', `/api/bookings/${b.reference}/cancellation-estimate`, { scope: c.scope, positions: c.positions, ...proof });
    if (r.ok) setEstimate(r.data);
    else setError(message(r));
  }

  async function requestCancel(form: HTMLFormElement) {
    setBusy(true);
    const r = await api('POST', `/api/bookings/${b.reference}/cancellation-request`, { ...chosen(form), ...proof });
    setBusy(false);
    if (!r.ok) return setError(message(r));
    setAskCancel(false);
    setEstimate(null);
    onChange(r.data);
  }

  async function withdraw() {
    const r = await api('POST', `/api/bookings/${b.reference}/cancellation-request/withdraw`, proof);
    if (r.ok) onChange(r.data);
    else setError(message(r));
  }

  const open = b.cancellation?.status === 'requested' ? b.cancellation : null;
  const active = b.travellers.map((t, i) => ({ ...t, position: i + 1, status: b.travellerStatus[i] ?? 'active' })).filter((t) => t.status === 'active');

  return (
    <section className="money-box" aria-labelledby="pay-h">
      <h2 id="pay-h">Payment and documents</h2>
      {m.sandbox && <p className="doc-test">Test payments: this site uses a sandbox. No real money moves and no card is asked for.</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <dl className="money-sum">
        <div>
          <dt>Trip price</dt>
          <dd>{rupees(m.value)}</dd>
        </div>
        <div>
          <dt>Paid</dt>
          <dd>{rupees(m.paid)}</dd>
        </div>
        {m.refunded > 0 && (
          <div>
            <dt>Refunded</dt>
            <dd>{rupees(m.refunded)}</dd>
          </div>
        )}
        <div>
          <dt>To pay</dt>
          <dd>
            <strong>{rupees(m.due)}</strong>
          </dd>
        </div>
      </dl>
      {m.balanceDueDate && m.paid > 0 && m.due > 0 && <p className="note">Balance due by {day(m.balanceDueDate)}.</p>}
      {m.credit > 0 && <p className="note">You have paid {rupees(m.credit)} more than the current price. Our team will refund it.</p>}
      {m.options.length > 0 && live && (
        <p className="actions">
          {m.options.map((o) => (
            <button key={o.option} type="button" className={o.option === 'full' && m.options.length > 1 ? 'secondary' : ''} disabled={busy || !!waiting} onClick={() => void pay(o.option)}>
              {o.label}: {rupees(o.amount)}
            </button>
          ))}
        </p>
      )}
      {waiting && (
        <p className="note" role="status">
          The payment page opened in a new tab. This page updates when the payment company tells us the result.
        </p>
      )}
      {m.closedReason && m.due > 0 && <p className="note">{m.closedReason}</p>}

      {b.payments.length > 0 && (
        <ul className="plain">
          {b.payments.map((p) => (
            <li key={p.id}>
              {rupees(p.capturedAmount ?? p.amount)} · {p.method === 'online' ? 'online' : p.method.replace('_', ' ')} · {PAYMENT_STATUS_WORDS[p.status]} · {ist(p.capturedAt ?? p.createdAt)}
            </li>
          ))}
        </ul>
      )}
      {b.refunds.length > 0 && (
        <>
          <h3>Refunds</h3>
          <ul className="plain">
            {b.refunds.map((r) => (
              <li key={r.id}>
                {rupees(r.amount)} · {REFUND_STATUS_WORDS[r.status]}
                {r.completedAt ? ` · ${ist(r.completedAt)}` : ''}
              </li>
            ))}
          </ul>
        </>
      )}
      {b.documents.length > 0 && (
        <>
          <h3>Your documents</h3>
          <ul className="plain">
            {b.documents.map((d) => (
              <li key={d.id}>
                <button type="button" className="link-button" onClick={() => void view(d.number)}>
                  {DOCUMENT_WORDS[d.kind]} {d.number}
                </button>
                {d.amount ? ` · ${rupees(d.amount)}` : ''}
              </li>
            ))}
          </ul>
        </>
      )}

      {open && (
        <div className="next-box">
          <h3>Cancellation requested</h3>
          <p>
            {open.scope === 'full' ? 'The whole booking' : `${open.positions.length} traveller${open.positions.length === 1 ? '' : 's'}`} · estimated refund {rupees(open.overrideRefund ?? open.refundEstimate)} · asked {ist(open.createdAt)}
          </p>
          <p className="note">Our team checks it and tells you the outcome. The refund is worked out again on the day it is approved.</p>
          <button type="button" className="small secondary" onClick={() => void withdraw()}>
            Withdraw the request
          </button>
        </div>
      )}
      {b.cancellation && b.cancellation.status !== 'requested' && (
        <p className="note">
          Last cancellation request: {b.cancellation.status}
          {b.cancellation.decisionNote ? ` (${b.cancellation.decisionNote})` : ''}.
        </p>
      )}
      {live && !open && (b.status === 'confirmed' || paidSomething) && !askCancel && (
        <p>
          <button type="button" className="link-button" onClick={() => setAskCancel(true)}>
            Cancel all or part of this booking
          </button>
        </p>
      )}
      {askCancel && (
        <form
          className="cancel-form"
          onSubmit={(e) => {
            e.preventDefault();
            void requestCancel(e.currentTarget);
          }}
          onChange={() => setEstimate(null)}
        >
          <fieldset>
            <legend>Who is not travelling?</legend>
            <p className="hint">Tick nobody to cancel the whole booking.</p>
            {active.map((t) => (
              <label key={t.position} className="check">
                <input type="checkbox" name="pos" value={t.position} /> {t.fullName}
              </label>
            ))}
          </fieldset>
          <label>
            Reason
            <input name="reason" required minLength={3} maxLength={500} />
          </label>
          <p className="actions">
            <button type="button" className="secondary" onClick={(e) => void estimateFor(e.currentTarget.form!)}>
              See the refund
            </button>{' '}
            <button type="submit" disabled={busy || !estimate}>
              Ask to cancel
            </button>{' '}
            <button type="button" className="link-button" onClick={() => setAskCancel(false)}>
              Keep my booking
            </button>
          </p>
          {estimate && (
            <p className="note" role="status">
              {estimate.daysBefore} days before departure your policy refunds {estimate.refundPercent}% · cancellation charge {rupees(estimate.charge)} · refund {rupees(estimate.refund)}
              {estimate.chargeCapped ? ' (the charge is never more than what you paid)' : ''}.
            </p>
          )}
        </form>
      )}
      {doc && <DocumentView doc={doc} onClose={() => setDoc(null)} />}
    </section>
  );
}
