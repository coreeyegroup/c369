'use client';
/**
 * Payments desk (0.23.0, DEC-33): exceptions with inline decisions for approvers, recent payments, reconciliation.
 * Must never: decide anything itself; each button calls the API, which checks permission, scope and separation of duties.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { PAYMENT_STATUS_WORDS } from '@c369/contracts';
import { api, message } from './api';
import { ist, rupees } from '../lib/format';
import type { ExceptionRow, PaymentRow, RunRow } from '../lib/session';

type Line = { id: string; settlementId: string; kind: string; providerPaymentId: string; providerRefundId: string; amount: number; fee: number; tax: number; settledOn: string; matchStatus: string; reference: string | null; note: string };
const today = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

export function PaymentsDesk({ exceptions, recent, runs, can }: { exceptions: ExceptionRow[] | null; recent: PaymentRow[] | null; runs: RunRow[] | null; can: string[] }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState<Line[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number> | null>(null);

  async function run(url: string, body: unknown, ok: string) {
    setBusy(true);
    setError('');
    setDone('');
    const r = await api('POST', url, body);
    setBusy(false);
    if (!r.ok) return setError(message(r));
    setDone(ok);
    router.refresh();
    return r.data;
  }
  const decide = (url: string) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const action = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value;
    const f = new FormData(e.currentTarget);
    void run(url, url.endsWith('/verify') || url.endsWith('/decision') ? { approve: action !== 'no', note: f.get('note') } : { note: f.get('note') }, 'Done.');
  };
  async function reconcile(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const data = await run('/api/admin/payments/reconcile', { from: f.get('from'), to: f.get('to') }, 'Reconciled.');
    if (data) {
      setLines(data.lines);
      setCounts(data.counts);
    }
  }
  const approvable: Record<string, { perm: string; url: (x: ExceptionRow) => string; yes: string; no: string }> = {
    refund_requested: { perm: 'refunds.approve', url: (x) => `/api/admin/refunds/${x.id}/decision`, yes: 'Approve refund', no: 'Reject' },
    cancellation_requested: { perm: 'bookings.cancel.approve', url: (x) => `/api/admin/cancellations/${x.id}/decision`, yes: 'Approve cancellation', no: 'Reject' },
    payment_unverified: { perm: 'payments.record', url: (x) => `/api/admin/payments/${x.id}/verify`, yes: 'Verify', no: 'Not received' },
    payment_review: { perm: 'payments.record', url: (x) => `/api/admin/payments/${x.id}/review`, yes: 'Mark reviewed', no: '' },
  };

  return (
    <div className="manager">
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
      <h2>Needs a person ({exceptions?.length ?? 0})</h2>
      {exceptions === null ? (
        <p className="error">Could not load. Try again.</p>
      ) : exceptions.length === 0 ? (
        <p className="empty">Nothing waiting.</p>
      ) : (
        <ul className="queue">
          {exceptions.map((x) => {
            const a = approvable[x.kind];
            return (
              <li key={`${x.kind}:${x.id}`} className="panel exception">
                <p>
                  <strong>{x.reference ?? '—'}</strong> · {x.amount !== null ? rupees(x.amount) : ''} · {x.reason}
                </p>
                <p className="note">
                  {x.action} · since {ist(x.at)} IST · <Link href={`/admin/bookings?ref=${encodeURIComponent(x.reference ?? '')}`}>Open booking</Link>
                </p>
                {a && can.includes(a.perm) && (
                  <form className="row-actions" onSubmit={decide(a.url(x))}>
                    <input name="note" required minLength={3} placeholder="Note (saved and audited)" aria-label={`Note for ${x.reference}`} />
                    <button className="small" value="yes" disabled={busy}>
                      {a.yes}
                    </button>
                    {a.no && (
                      <button className="small secondary" value="no" disabled={busy}>
                        {a.no}
                      </button>
                    )}
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {can.includes('payments.read') && (
        <>
          <h2>Reconcile with the payment company</h2>
          {can.includes('payments.record') ? (
            <form className="row-actions" onSubmit={reconcile}>
              <label>
                From <input name="from" type="date" defaultValue={today()} required />
              </label>
              <label>
                To <input name="to" type="date" defaultValue={today()} required />
              </label>
              <button className="small" disabled={busy}>
                Import and match
              </button>
            </form>
          ) : (
            <p className="hint">Running a reconciliation needs the “record payments” permission.</p>
          )}
          {counts && (
            <p className="note">
              {counts.lines} lines · {counts.matched} matched · {counts.mismatch} not matching · {counts.unknown} unknown to us · {counts.alreadyImported} already imported · {counts.unsettled} of our payments not
              settled yet
            </p>
          )}
          {lines && lines.length > 0 && (
            <div className="table-scroll">
              <table className="accounts">
                <thead>
                  <tr>
                    <th scope="col">Settled</th>
                    <th scope="col">Kind</th>
                    <th scope="col">Booking</th>
                    <th scope="col">Amount</th>
                    <th scope="col">Fee + tax</th>
                    <th scope="col">Match</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={l.id}>
                      <td>{l.settledOn}</td>
                      <td>{l.kind}</td>
                      <td>{l.reference ?? l.providerPaymentId}</td>
                      <td>{rupees(l.amount)}</td>
                      <td>{rupees(l.fee + l.tax)}</td>
                      <td>{l.matchStatus === 'matched' ? 'Matched' : `${l.matchStatus}: ${l.note}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {runs && runs.length > 0 && (
            <details>
              <summary>Earlier runs ({runs.length})</summary>
              <ul className="plain">
                {runs.map((r) => (
                  <li key={r.id}>
                    {r.from} to {r.to} · {r.counts.matched ?? 0} matched, {r.counts.mismatch ?? 0} not matching · {r.by} · {ist(r.at)}
                  </li>
                ))}
              </ul>
            </details>
          )}

          <h2>Recent payments</h2>
          {!recent || recent.length === 0 ? (
            <p className="empty">No payments yet.</p>
          ) : (
            <div className="table-scroll">
              <table className="accounts">
                <thead>
                  <tr>
                    <th scope="col">When</th>
                    <th scope="col">Booking</th>
                    <th scope="col">Amount</th>
                    <th scope="col">How</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((p) => (
                    <tr key={p.id}>
                      <td>{ist(p.capturedAt ?? p.createdAt)}</td>
                      <td>
                        <Link href={`/admin/bookings?ref=${encodeURIComponent(p.reference)}`}>{p.reference}</Link>
                      </td>
                      <td>{rupees(p.capturedAmount ?? p.amount)}</td>
                      <td>
                        {p.method.replace('_', ' ')} · {p.provider}
                        {p.evidenceRef ? ` · ${p.evidenceRef}` : ''}
                      </td>
                      <td>
                        {PAYMENT_STATUS_WORDS[p.status as keyof typeof PAYMENT_STATUS_WORDS] ?? p.status}
                        {p.review && !p.reviewed ? ' · needs a look' : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
