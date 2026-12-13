'use client';
/**
 * Sign-in and registration form. Posts to the same-origin API; the session cookie is set by the API (HttpOnly).
 * States: idle, submitting (button disabled), error (announced to screen readers), success (goes to the dashboards).
 * Must never: store the password or the session anywhere in the browser.
 */
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { safeNext } from '../lib/safe-next';

export interface Audience {
  /** Shown in the refusal message, e.g. "Member". */
  label: string;
  /** The account needs at least one of these roles; otherwise it is signed out again with a clear message. */
  roles: string[];
  /** Where to go after signing in when no ?next= is given. */
  home: string;
}

export function AuthForm({ mode, audience }: { mode: 'sign-in' | 'register'; audience?: Audience }) {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const next = safeNext(params.get('next'), audience?.home);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const form = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const res = await fetch(mode === 'sign-in' ? '/api/auth/login' : '/api/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(form),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(body?.message ?? 'Something went wrong. Please try again.');
        return;
      }
      if (audience) {
        const account = await res.json().catch(() => null);
        if (!audience.roles.some((r) => account?.roles?.includes(r))) {
          await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
          setError(`This account has no ${audience.label} access. Use the sign-in page for your account type.`);
          return;
        }
      }
      router.replace(next);
      router.refresh();
    } catch {
      setError('Cannot reach the server. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="form" noValidate={false}>
      {mode === 'register' && (
        <label>
          Your name
          <input name="displayName" autoComplete="name" required maxLength={120} />
        </label>
      )}
      <label>
        Email
        <input name="email" type="email" autoComplete="email" required maxLength={254} />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
          required
          minLength={mode === 'register' ? 12 : 1}
          maxLength={200}
        />
        {mode === 'register' && <small>At least 12 characters. A short sentence works well.</small>}
      </label>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy}>
        {busy ? 'Please wait…' : mode === 'sign-in' ? 'Sign in' : 'Create account'}
      </button>
    </form>
  );
}
