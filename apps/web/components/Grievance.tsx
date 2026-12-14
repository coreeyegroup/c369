'use client';
/**
 * Complaint form and tracking (0.10.0, DEC-20). The form returns a ticket number at once; tracking needs the ticket
 * and the same email address and shows the dates the business committed to and every public update.
 * Must never: keep the complainant's details after a successful submission in the page, or guess at a ticket.
 */
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { GRIEVANCE_CATEGORIES, GRIEVANCE_CATEGORY_WORDS, GRIEVANCE_STATUS_WORDS, type GrievancePublic } from '@c369/contracts';
import { api, message } from './api';

const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) + ' IST';

function Status({ g }: { g: GrievancePublic }) {
  return (
    <div className="panel" data-testid="grievance-status">
      <p>
        Ticket <strong>{g.ticket}</strong> · {GRIEVANCE_CATEGORY_WORDS[g.category]} · <strong>{GRIEVANCE_STATUS_WORDS[g.status]}</strong>
      </p>
      {g.status !== 'resolved' && (
        <p className="note">
          {g.status === 'received' && <>We acknowledge it by {when(g.ackDueAt)}. </>}
          We aim to resolve it by {when(g.resolveDueAt)}.
        </p>
      )}
      <ol className="timeline">
        {g.updates.map((u, i) => (
          <li key={i}>
            <span className="note">{when(u.at)}</span> · {GRIEVANCE_STATUS_WORDS[u.status]}: {u.text}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function GrievanceForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<GrievancePublic | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    const r = await api('POST', '/api/grievances', {
      name: f.get('name'), email: f.get('email'), phone: f.get('phone') ?? '', category: f.get('category'), bookingReference: f.get('bookingReference') ?? '', message: f.get('message'),
    });
    setBusy(false);
    if (!r.ok) return setError(message(r));
    setDone(r.data as GrievancePublic);
  }

  if (done) {
    return (
      <div aria-live="polite">
        <p role="status" className="banner success">
          Thank you. Your ticket number is <code data-testid="ticket">{done.ticket}</code>. We have emailed it to you as well.
        </p>
        <Status g={done} />
        <p>
          Follow it any time on <Link href={`/grievance/track?ticket=${encodeURIComponent(done.ticket)}`}>Track a complaint</Link>.
        </p>
      </div>
    );
  }
  return (
    <form className="form" onSubmit={submit} aria-label="Complaint">
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <label>
        Your name
        <input name="name" required minLength={2} maxLength={120} autoComplete="name" />
      </label>
      <label>
        Email
        <input name="email" type="email" required maxLength={254} autoComplete="email" />
      </label>
      <label>
        Phone (optional)
        <input name="phone" type="tel" maxLength={30} autoComplete="tel" />
      </label>
      <label>
        What is it about?
        <select name="category" required defaultValue="booking">
          {GRIEVANCE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {GRIEVANCE_CATEGORY_WORDS[c]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Booking reference (optional)
        <input name="bookingReference" maxLength={20} placeholder="C369-100001" />
      </label>
      <label>
        What happened, and what would you like us to do?
        <textarea name="message" required minLength={10} maxLength={4000} rows={6} />
      </label>
      <p className="note">We use these details only to handle your complaint.</p>
      <button type="submit" disabled={busy}>
        Send complaint
      </button>
    </form>
  );
}

export function GrievanceTrack({ ticket }: { ticket: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [g, setG] = useState<GrievancePublic | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    const r = await api('POST', '/api/grievances/lookup', { ticket: f.get('ticket'), email: f.get('email') });
    setBusy(false);
    if (!r.ok) {
      setG(null);
      return setError(message(r));
    }
    setG(r.data as GrievancePublic);
  }

  return (
    <>
      <form className="form" onSubmit={submit} aria-label="Track a complaint">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <label>
          Ticket number
          <input name="ticket" required minLength={5} maxLength={20} defaultValue={ticket} placeholder="G-ABC2345" />
        </label>
        <label>
          Email you wrote from
          <input name="email" type="email" required maxLength={254} autoComplete="email" />
        </label>
        <button type="submit" disabled={busy}>
          Show my complaint
        </button>
      </form>
      <div aria-live="polite">{g && <Status g={g} />}</div>
    </>
  );
}
