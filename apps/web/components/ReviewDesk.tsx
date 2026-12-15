'use client';
/**
 * Review desk (0.17.0, DEC-27): traveller reviews waiting first. A person with catalog.publish publishes a review or
 * keeps it off the site, each with a note; the traveller's words are never edited.
 * Must never: change a review's text, or decide without a note (the API refuses both, and refuses a decision on a
 * review of the person's own booking).
 */
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { REVIEW_STATUS_WORDS, type ReviewStaff } from '@c369/contracts';
import { api, message } from './api';
import { Stars } from './Stars';

const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

export function ReviewDesk({ rows }: { rows: ReviewStaff[] }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  function decide(r: ReviewStaff) {
    return async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const status = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'hidden' ? 'hidden' : 'published';
      setBusy(true);
      setError('');
      setDone('');
      const res = await api('POST', `/api/admin/reviews/${r.id}/decision`, { status, note: f.get('note') });
      setBusy(false);
      if (!res.ok) return setError(`${r.bookingReference}: ${message(res)}`);
      setDone(`${r.bookingReference}: ${REVIEW_STATUS_WORDS[status].toLowerCase()}.`);
      router.refresh();
    };
  }
  if (!rows.length) return <p className="empty">No reviews here yet.</p>;
  return (
    <>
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
      <ul className="queue">
        {rows.map((r) => (
          <li key={r.id} className="panel">
            <p>
              <Stars value={r.rating} /> <strong>{r.title}</strong> · <span className={r.status === 'pending' ? 'pill bad' : 'pill'}>{REVIEW_STATUS_WORDS[r.status]}</span>
            </p>
            <p className="note">
              {r.tourTitle} · travelled {r.travelledOn} · booking {r.bookingReference} · received {when(r.createdAt)} · shown as &quot;{r.displayName}&quot;
            </p>
            <blockquote>{r.body}</blockquote>
            {r.decidedBy && (
              <p className="note">
                {REVIEW_STATUS_WORDS[r.status]} by {r.decidedBy}
                {r.decisionNote ? `: ${r.decisionNote}` : ''}
              </p>
            )}
            <form className="row-form" onSubmit={decide(r)}>
              <label>
                Note (internal)
                <input name="note" required minLength={3} maxLength={500} placeholder="Checked: genuine, no personal details" />
              </label>
              <button type="submit" value="published" disabled={busy}>
                Publish
              </button>
              <button type="submit" value="hidden" className="secondary" disabled={busy}>
                Keep off the site
              </button>
            </form>
          </li>
        ))}
      </ul>
    </>
  );
}
