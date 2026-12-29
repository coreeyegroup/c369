'use client';
/**
 * Change your own name, mobile and email on the account page, confirmed with your password (0.27.0, DEC-38).
 * The API checks the password, that nobody else uses the email or number, and that one way to sign in stays.
 * Must never: keep the password after sending. Consumer: /account.
 */
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

export function DetailsForm({ name, email, mobile }: { name: string; email: string | null; mobile: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/details', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      const data = await res.json().catch(() => null);
      (form.elements.namedItem('currentPassword') as HTMLInputElement).value = '';
      if (!res.ok) return setError(data?.message ?? 'Your details were not changed.');
      setOpen(false);
      setSaved(true);
      router.refresh();
    } catch {
      setError('Cannot reach the server. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (!open)
    return (
      <>
        {saved && <p role="status">Your details are saved.</p>}
        <button type="button" className="secondary" onClick={() => { setOpen(true); setSaved(false); }}>
          Change my details
        </button>
      </>
    );
  return (
    <form onSubmit={onSubmit} className="form my-form" aria-label="Change my details">
      <label>
        Name
        <input name="displayName" autoComplete="name" required maxLength={120} defaultValue={name} />
      </label>
      <label>
        Mobile number
        <input name="mobile" type="tel" autoComplete="tel" maxLength={22} placeholder="98765 43210" defaultValue={mobile ?? ''} />
      </label>
      <label>
        Email
        <input name="email" type="email" autoComplete="email" maxLength={254} defaultValue={email ?? ''} />
        <small>You sign in with these from now on. Bookings already made keep the contact details given then.</small>
      </label>
      <label>
        Your password, to confirm
        <input name="currentPassword" type="password" autoComplete="current-password" required maxLength={200} />
      </label>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <p className="actions">
        <button type="submit" disabled={busy}>
          {busy ? 'Please wait…' : 'Save my details'}
        </button>
        <button type="button" className="secondary" disabled={busy} onClick={() => { setOpen(false); setError(''); }}>
          Cancel
        </button>
      </p>
    </form>
  );
}
