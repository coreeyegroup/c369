'use client';
/**
 * The tester's choices on the sandbox payment page (0.23.0, DEC-33): pay successfully, fail, or leave.
 * Must never: collect card, UPI or bank details.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, message } from './api';
import { rupees } from '../lib/format';

type Order = { orderId: string; amount: number; reference: string; status: string; tourTitle: string };

export function SandboxPay({ order }: { order: string }) {
  const [o, setO] = useState<Order | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void api('GET', `/api/payments/sandbox/${encodeURIComponent(order)}`).then((r) => (r.ok ? setO(r.data) : setError(message(r))));
  }, [order]);

  async function choose(outcome: 'success' | 'failure' | 'abandon') {
    setBusy(true);
    const r = await api('POST', `/api/payments/sandbox/${encodeURIComponent(order)}`, { outcome });
    setBusy(false);
    if (!r.ok) return setError(message(r));
    setDone(outcome === 'success' ? 'Payment made (test). You can close this tab; your booking page updates by itself.' : outcome === 'failure' ? 'The payment failed (test). Close this tab and try again from your booking.' : 'You left without paying. Close this tab.');
    if (outcome !== 'abandon') setTimeout(() => window.close(), 2500);
  }

  if (error)
    return (
      <p className="error" role="alert">
        {error}
      </p>
    );
  if (!o) return <p role="status">Loading the test payment…</p>;
  return (
    <section className="sandbox-pay">
      <p className="doc-test">SANDBOX · test payment page · no real money moves</p>
      <h1>Pay {rupees(o.amount)}</h1>
      <p>
        Booking {o.reference} · {o.tourTitle}
      </p>
      {done ? (
        <p role="status" className="banner success">
          {done}
        </p>
      ) : o.status !== 'created' ? (
        <p className="note">This test payment is already {o.status}.</p>
      ) : (
        <p className="actions">
          <button type="button" disabled={busy} onClick={() => void choose('success')}>
            Pay successfully
          </button>{' '}
          <button type="button" className="secondary" disabled={busy} onClick={() => void choose('failure')}>
            Make it fail
          </button>{' '}
          <button type="button" className="link-button" disabled={busy} onClick={() => void choose('abandon')}>
            Leave without paying
          </button>
        </p>
      )}
      <p className="note">
        Lost your booking tab? <Link href={`/booking/lookup`}>Find your booking</Link>
      </p>
    </section>
  );
}
