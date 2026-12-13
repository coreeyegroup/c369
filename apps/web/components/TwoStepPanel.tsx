'use client';
/**
 * Optional two-step sign-in (owner decision DEC-14): scan a QR code with an authenticator app (Google Authenticator,
 * Microsoft Authenticator, Authy …), confirm with a code, keep the recovery codes; or turn it off with password + code.
 * Must never: keep the secret or the recovery codes after this screen is left.
 */
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

async function post(url: string, body: unknown = {}): Promise<{ ok: boolean; data: any }> {
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: res.ok, data: await res.json().catch(() => null) };
  } catch {
    return { ok: false, data: { message: 'Cannot reach the server. Try again.' } };
  }
}

export function TwoStepPanel({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [setup, setSetup] = useState<{ secret: string; qrDataUrl: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    await fn();
    setBusy(false);
  }

  const start = () =>
    run(async () => {
      const r = await post('/api/auth/mfa/setup');
      if (r.ok) setSetup(r.data);
      else setError(r.data?.message ?? 'Could not start the setup.');
    });

  const confirm = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get('code') ?? '');
    return run(async () => {
      const r = await post('/api/auth/mfa/confirm', { code });
      if (!r.ok) return setError(r.data?.message ?? 'That code does not match.');
      setSetup(null);
      setCodes(r.data.recoveryCodes);
    });
  };

  const disable = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    return run(async () => {
      const r = await post('/api/auth/mfa/disable', { password: f.get('password'), code: f.get('code') });
      if (!r.ok) return setError(r.data?.message ?? 'Two-step sign-in was not turned off.');
      router.refresh();
    });
  };

  return (
    <section aria-labelledby="two-step" className="panel">
      <h2 id="two-step">Two-step sign-in</h2>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {codes ? (
        <div className="banner" role="status" data-testid="recovery-codes">
          <p>
            <strong>Two-step sign-in is on.</strong> Keep these recovery codes somewhere safe. Each works once if you lose your
            phone. They are shown only now.
          </p>
          <ul className="codes">
            {codes.map((c) => (
              <li key={c}>
                <code>{c}</code>
              </li>
            ))}
          </ul>
          <button type="button" className="secondary small" onClick={() => (setCodes(null), router.refresh())}>
            I have saved them
          </button>
        </div>
      ) : enabled ? (
        <>
          <p>On. Sign-in asks for a code from your authenticator app after your password.</p>
          <form onSubmit={disable} className="form">
            <label>
              Password
              <input name="password" type="password" autoComplete="current-password" required />
            </label>
            <label>
              Code from the app (or a recovery code)
              <input name="code" autoComplete="one-time-code" required minLength={6} maxLength={20} />
            </label>
            <button type="submit" className="secondary" disabled={busy}>
              Turn off two-step sign-in
            </button>
          </form>
        </>
      ) : setup ? (
        <form onSubmit={confirm} className="form">
          <p>1. Scan this with an authenticator app (Google Authenticator, Microsoft Authenticator, Authy or similar).</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.qrDataUrl} alt="QR code for your authenticator app" width={220} height={220} />
          <p>
            Or type this key: <code data-testid="totp-secret">{setup.secret}</code>
          </p>
          <label>
            2. Enter the 6-digit code the app shows
            <input name="code" inputMode="numeric" pattern="[0-9]{6}" autoComplete="one-time-code" required maxLength={6} />
          </label>
          <button type="submit" disabled={busy}>
            Turn on
          </button>
        </form>
      ) : (
        <>
          <p>Off (optional). With it on, signing in also needs a code from an app on your phone, so a stolen password is not enough.</p>
          <button type="button" onClick={start} disabled={busy}>
            Set up two-step sign-in
          </button>
        </>
      )}
    </section>
  );
}
