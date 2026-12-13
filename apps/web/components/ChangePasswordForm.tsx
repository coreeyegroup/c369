'use client';
/**
 * Change your own password (also how a temporary password set by staff is replaced). Other sessions end on success.
 * Must never: keep either password after submitting.
 */
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { PASSWORD_MIN } from '@c369/contracts';

export function ChangePasswordForm({ next }: { next: string }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (f.get('newPassword') !== f.get('repeat')) return setError('The two new passwords differ.');
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/password', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ currentPassword: f.get('currentPassword'), newPassword: f.get('newPassword') }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) return setError(data?.message ?? 'The password was not changed.');
      router.replace(next);
      router.refresh();
    } catch {
      setError('Cannot reach the server. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="form">
      <label>
        Current password
        <input name="currentPassword" type="password" autoComplete="current-password" required maxLength={200} />
      </label>
      <label>
        New password
        <input name="newPassword" type="password" autoComplete="new-password" required minLength={PASSWORD_MIN} maxLength={200} />
        <small>At least {PASSWORD_MIN} characters. Longer is safer.</small>
      </label>
      <label>
        New password again
        <input name="repeat" type="password" autoComplete="new-password" required minLength={PASSWORD_MIN} maxLength={200} />
      </label>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy}>
        {busy ? 'Please wait…' : 'Change password'}
      </button>
    </form>
  );
}
