'use client';
/**
 * Enquiries desk list (0.15.0, DEC-25): each private consultation request with the visitor's own words, how they want
 * to be contacted, and its history. cases.update moves it on (or adds a note) with an internal note.
 * Must never: change an enquiry without a note, offer a step the person's permissions do not allow, or email the
 * visitor from here (contact happens in the way they chose).
 */
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ENQUIRY_CONTACT_WORDS, ENQUIRY_SERVICE_WORDS, ENQUIRY_STATUS_WORDS, type EnquiryStaff, type EnquiryStatus } from '@c369/contracts';
import { api, message } from './api';

const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const MOVES: Record<EnquiryStatus, { to: EnquiryStatus; label: string }[]> = {
  new: [{ to: 'in_progress', label: 'Mark in conversation' }, { to: 'closed', label: 'Close' }],
  in_progress: [{ to: 'in_progress', label: 'Add note' }, { to: 'closed', label: 'Close' }],
  closed: [{ to: 'in_progress', label: 'Reopen' }],
};

export function EnquiryDesk({ rows, canUpdate }: { rows: EnquiryStaff[]; canUpdate: boolean }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  function act(q: EnquiryStaff) {
    return async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const to = ((e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') ?? 'in_progress') as EnquiryStatus;
      setBusy(true);
      setError('');
      setDone('');
      const r = await api('POST', `/api/admin/enquiries/${q.id}/status`, { status: to, note: f.get('note') });
      setBusy(false);
      if (!r.ok) return setError(`${q.reference}: ${message(r)}`);
      setDone(`${q.reference}: ${ENQUIRY_STATUS_WORDS[to].toLowerCase()}.`);
      e.currentTarget?.reset();
      router.refresh();
    };
  }

  if (!rows.length) return <p className="empty">No enquiries here.</p>;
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
        {rows.map((q) => (
          <li key={q.id} className="panel" data-testid={`enquiry-${q.reference}`}>
            <p>
              <strong>{q.reference}</strong> · {ENQUIRY_SERVICE_WORDS[q.service]} · <span className={q.status === 'new' ? 'pill bad' : 'pill'}>{ENQUIRY_STATUS_WORDS[q.status]}</span>
            </p>
            <p className="note">
              Received {when(q.createdAt)} · prefers: {ENQUIRY_CONTACT_WORDS[q.contactWay]}
            </p>
            <p>
              {q.name} · <a href={`mailto:${q.email}`}>{q.email}</a>
              {q.phone && ` · ${q.phone}`}
            </p>
            {(q.interest || q.destinations || q.timing || q.travellers) && (
              <p className="note">
                {[q.interest, q.destinations && `Where: ${q.destinations}`, q.timing && `When: ${q.timing}`, q.travellers && `${q.travellers} travelling`].filter(Boolean).join(' · ')}
              </p>
            )}
            <blockquote>{q.message}</blockquote>
            {q.events.length > 1 && (
              <ol className="timeline">
                {q.events.slice(1).map((ev, i) => (
                  <li key={i}>
                    {when(ev.at)} · {ENQUIRY_STATUS_WORDS[ev.status]} · {ev.by}: {ev.note}
                  </li>
                ))}
              </ol>
            )}
            {canUpdate && (
              <form className="row-actions" onSubmit={act(q)} aria-label={`Work on ${q.reference}`}>
                <input name="note" required minLength={3} maxLength={2000} placeholder="Internal note (not sent)" aria-label={`Internal note about ${q.reference}`} />
                {MOVES[q.status].map((m) => (
                  <button key={m.label} type="submit" className="small" value={m.to} disabled={busy}>
                    {m.label}
                  </button>
                ))}
              </form>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
