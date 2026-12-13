'use client';
/**
 * What the signed-in person holds but cannot use yet (DEC-16), shown on the dashboards:
 * - permissions that need two-step sign-in, with a link to turn it on;
 * - eligible permissions (for example payout release), with a form to activate them for a few hours with a
 *   two-step code and a reason, and a button to end the activation early.
 * The API decides; this only explains and offers the next step. Must never: keep the code after sending it.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { PERMISSION_CATALOGUE, type Account } from '@c369/contracts';

const LABEL = new Map<string, string>(PERMISSION_CATALOGUE.map((p) => [p.code, p.label]));
const ist = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

export function AccessStatus({ account }: { account: Account }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const withheld = account.withheld ?? [];
  const twoStep = withheld.filter((w) => w.why === 'two_step');
  const eligible = withheld.filter((w) => w.why === 'activation');
  if (!twoStep.length && !eligible.length && !account.activeUntil) return null;

  async function post(url: string, body?: unknown) {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      const data = await res.json().catch(() => null);
      if (!res.ok) setError(Array.isArray(data?.message) ? data.message.join(' ') : (data?.message ?? 'Refused.'));
      else router.refresh();
    } catch {
      setError('Cannot reach the server. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function activate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await post('/api/access/activation', { hours: Number(f.get('hours')), reason: String(f.get('reason') ?? ''), code: String(f.get('code') ?? '') });
    (e.target as HTMLFormElement).reset();
  }

  return (
    <section className="panel live wide-row" aria-label="Your access">
      <h2>Your access</h2>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {twoStep.length > 0 && (
        <p className="banner" data-testid="needs-two-step">
          Turn on <Link href="/account">two-step sign-in</Link> to use: {twoStep.map((w) => LABEL.get(w.code) ?? w.code).join(' · ')}.
        </p>
      )}
      {account.activeUntil && (
        <p className="banner" data-testid="activation-on">
          Eligible permissions are on until {ist(account.activeUntil)} (India time).{' '}
          <button type="button" className="secondary small" disabled={busy} onClick={() => post('/api/access/activation/end')}>
            End now
          </button>
        </p>
      )}
      {eligible.length > 0 && (
        <form onSubmit={activate} className="form activate">
          <p>These work only while you turn them on: {eligible.map((w) => LABEL.get(w.code) ?? w.code).join(' · ')}.</p>
          <label>
            Hours
            <input name="hours" type="number" min={1} max={24} defaultValue={2} required />
            <small>Up to the limit set by the office (8 hours unless changed).</small>
          </label>
          <label>
            Reason
            <input name="reason" required minLength={3} maxLength={500} placeholder="e.g. release payout batch 12" />
          </label>
          <label>
            Two-step code
            <input name="code" required autoComplete="one-time-code" inputMode="numeric" maxLength={40} />
          </label>
          <button type="submit" disabled={busy}>
            Turn on
          </button>
        </form>
      )}
    </section>
  );
}
