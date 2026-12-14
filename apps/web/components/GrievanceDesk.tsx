'use client';
/**
 * Complaint desk (0.10.0, DEC-20): every complaint with its due dates, overdue flags, the message and contacts.
 * cases.update acknowledges with a note; cases.close resolves with a note. Each note is emailed to the complainant
 * and shown on their tracking page.
 * Must never: change a complaint without a note, or offer a step the person's permissions do not allow.
 */
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { GRIEVANCE_CATEGORY_WORDS, GRIEVANCE_STATUS_WORDS, type GrievanceStaff } from '@c369/contracts';
import { api, message } from './api';

const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

export function GrievanceDesk({ rows, canAck, canResolve }: { rows: GrievanceStaff[]; canAck: boolean; canResolve: boolean }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  function act(g: GrievanceStaff) {
    return async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const step = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'resolve' ? 'resolve' : 'acknowledge';
      setBusy(true);
      setError('');
      setDone('');
      const r = await api('POST', `/api/admin/grievances/${g.id}/${step}`, { note: f.get('note') });
      setBusy(false);
      if (!r.ok) return setError(`${g.ticket}: ${message(r)}`);
      setDone(`${g.ticket}: ${step === 'resolve' ? 'resolved' : 'acknowledged'}; the customer has been emailed.`);
      router.refresh();
    };
  }

  if (!rows.length) return <p className="empty">No complaints here.</p>;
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
        {rows.map((g) => (
          <li key={g.id} className="panel" data-testid={`grievance-${g.ticket}`}>
            <p>
              <strong>{g.ticket}</strong> · {GRIEVANCE_CATEGORY_WORDS[g.category]} · {GRIEVANCE_STATUS_WORDS[g.status]}
              {g.ackOverdue && <span className="pill bad"> Acknowledgement overdue</span>}
              {g.resolveOverdue && <span className="pill bad"> Resolution overdue</span>}
            </p>
            <p className="note">
              Received {when(g.createdAt)} · acknowledge by {when(g.ackDueAt)} · resolve by {when(g.resolveDueAt)}
            </p>
            <p>
              {g.name} · <a href={`mailto:${g.email}`}>{g.email}</a>
              {g.phone && ` · ${g.phone}`}
              {g.bookingReference && ` · booking ${g.bookingReference}`}
            </p>
            <blockquote>{g.message}</blockquote>
            {g.updates.length > 1 && (
              <ol className="timeline">
                {g.updates.slice(1).map((u, i) => (
                  <li key={i}>
                    {when(u.at)} · {GRIEVANCE_STATUS_WORDS[u.status]}: {u.text}
                  </li>
                ))}
              </ol>
            )}
            {g.status !== 'resolved' && (canAck || canResolve) && (
              <form className="row-actions" onSubmit={act(g)} aria-label={`Answer ${g.ticket}`}>
                <input name="note" required minLength={3} maxLength={2000} placeholder="Note to the customer (emailed)" aria-label={`Note to the customer about ${g.ticket}`} />
                {canAck && g.status === 'received' && (
                  <button type="submit" className="small" value="acknowledge" disabled={busy}>
                    Acknowledge
                  </button>
                )}
                {canResolve && (
                  <button type="submit" className="small" value="resolve" disabled={busy}>
                    Resolve
                  </button>
                )}
              </form>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
