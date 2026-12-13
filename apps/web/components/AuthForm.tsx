'use client';
/**
 * Sign-in and registration form. Posts to the same-origin API; the session cookie is set by the API (HttpOnly).
 * Sign-in takes a Member ID, mobile number, email or user ID in one box; when two-step sign-in is on, a second step
 * asks for the authenticator code (or a recovery code). A temporary password leads to the change-password page.
 * States: idle, submitting (button disabled), code step, error (announced to screen readers), success.
 * Must never: store the password, code or session anywhere in the browser.
 */
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { PASSWORD_MIN } from '@c369/contracts';
import { safeNext } from '../lib/safe-next';

export interface Audience {
  /** Shown in the refusal message, e.g. "Member". */
  label: string;
  /** The account needs at least one of these roles; otherwise it is signed out again with a clear message. */
  roles: string[];
  /** Where to go after signing in when no ?next= is given. */
  home: string;
  /** …or at least one of these permissions (custom permission sets, DEC-15). */
  permissions?: string[];
}

async function post(url: string, body: unknown): Promise<{ ok: boolean; data: any }> {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { ok: res.ok, data: await res.json().catch(() => null) };
}

export function AuthForm({ mode, audience }: { mode: 'sign-in' | 'register'; audience?: Audience }) {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [codeStep, setCodeStep] = useState(false);
  const next = safeNext(params.get('next'), audience?.home);

  async function finish(account: any) {
    if (audience && !audience.roles.some((r) => account?.roles?.includes(r)) && !(audience.permissions ?? []).some((p) => account?.permissions?.includes(p))) {
      await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
      setCodeStep(false);
      setError(`This account has no ${audience.label} access. Use the sign-in page for your account type.`);
      return;
    }
    router.replace(account?.mustChangePassword ? `/account/password?next=${encodeURIComponent(next)}` : next);
    router.refresh();
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const form = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const url = codeStep ? '/api/auth/login/code' : mode === 'sign-in' ? '/api/auth/login' : '/api/auth/register';
      const r = await post(url, form);
      if (!r.ok) {
        setError(r.data?.message ?? 'Something went wrong. Please try again.');
        return;
      }
      if (r.data?.mfaRequired) {
        setCodeStep(true);
        return;
      }
      await finish(r.data);
    } catch {
      setError('Cannot reach the server. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="form" key={codeStep ? 'code' : 'password'}>
      {codeStep ? (
        <label>
          Code from your authenticator app
          <input name="code" inputMode="text" autoComplete="one-time-code" required minLength={6} maxLength={20} autoFocus />
          <small>Or one of your recovery codes. The code changes every 30 seconds.</small>
        </label>
      ) : (
        <>
          {mode === 'register' && (
            <>
              <label>
                Your name
                <input name="displayName" autoComplete="name" required maxLength={120} />
              </label>
              <label>
                Mobile number
                <input name="mobile" type="tel" autoComplete="tel" maxLength={22} placeholder="98765 43210" />
              </label>
              <label>
                Email
                <input name="email" type="email" autoComplete="email" maxLength={254} />
                <small>Give a mobile number, an email, or both.</small>
              </label>
            </>
          )}
          {mode === 'sign-in' && (
            <label>
              Member ID, mobile, email or user ID
              <input name="login" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={254} />
            </label>
          )}
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
              required
              minLength={mode === 'register' ? PASSWORD_MIN : 1}
              maxLength={200}
            />
            {mode === 'register' && <small>At least {PASSWORD_MIN} characters. Longer is safer.</small>}
          </label>
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy}>
        {busy ? 'Please wait…' : codeStep ? 'Confirm code' : mode === 'sign-in' ? 'Sign in' : 'Create account'}
      </button>
      {codeStep && (
        <button type="button" className="secondary small" onClick={() => setCodeStep(false)}>
          Start again
        </button>
      )}
    </form>
  );
}
