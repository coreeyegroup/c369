'use client';
/**
 * Website pages screen (0.10.0, DEC-20): for each page, what the public sees now, the open draft, and the history.
 * Editors (site.pages.edit) write a draft with an effective date and submit it; a different person with
 * site.pages.publish publishes or returns it. The API enforces both rules; this screen only offers what fits.
 * Must never: offer to publish a version the signed-in person wrote or submitted.
 */
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import type { PageVersion, SitePageAdmin } from '@c369/contracts';
import { api, message } from './api';

const today = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const STATUS: Record<PageVersion['status'], string> = { draft: 'Draft', submitted: 'Waiting for review', published: 'Published', returned: 'Returned' };

export function PagesManager({ pages, canEdit, canPublish, me }: { pages: SitePageAdmin[]; canEdit: boolean; canPublish: boolean; me: string }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(label: string, method: string, url: string, body: unknown) {
    setBusy(true);
    setError('');
    setDone('');
    const r = await api(method, url, body);
    setBusy(false);
    if (!r.ok) return setError(`${label}: ${message(r)}`);
    setDone(`${label}: done.`);
    router.refresh();
  }

  return (
    <div className="manager">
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
      <ul className="settings-list">
        {pages.map((p) => {
          const open = p.versions.find((v) => v.status === 'draft' || v.status === 'submitted');
          const start = open ?? { title: p.live.title, body: p.live.body, effectiveDate: today() };
          const mine = open && (open.editedById === me || open.submittedById === me);
          const save = (e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run(`${p.live.title}, draft`, 'PUT', `/api/admin/pages/${p.slug}/draft`, { title: f.get('title'), body: f.get('body'), effectiveDate: f.get('effectiveDate') });
          };
          return (
            <li key={p.slug} className="panel" data-testid={`page-${p.slug}`}>
              <h2>
                {p.live.title} <span className="note">/{p.slug}</span>
              </h2>
              <p className="note">
                Public now: {p.live.versionNo === 0 ? 'standard text of this release' : `version ${p.live.versionNo}, effective ${p.live.effectiveDate}`} · <a href={`/${p.slug}`}>Open page</a>
              </p>
              {canEdit && open?.status !== 'submitted' && (
                <details>
                  <summary>{open ? `Edit draft (version ${open.versionNo})` : 'Write a new version'}</summary>
                  <form className="form" onSubmit={save} aria-label={`Draft of ${p.live.title}`}>
                    <label>
                      Title
                      <input name="title" required minLength={2} maxLength={120} defaultValue={start.title} />
                    </label>
                    <label>
                      Text (blank line between paragraphs; a line starting with ## is a heading; lines starting with - are a list)
                      <textarea name="body" required minLength={10} rows={14} defaultValue={start.body} />
                    </label>
                    <label>
                      Effective from
                      <input name="effectiveDate" type="date" required defaultValue={start.effectiveDate} />
                    </label>
                    <div className="row-actions">
                      <button type="submit" className="small" disabled={busy}>
                        Save draft
                      </button>
                    </div>
                  </form>
                </details>
              )}
              {canEdit && open?.status === 'draft' && (
                <form
                  className="row-actions"
                  aria-label={`Submit ${p.live.title}`}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(`${p.live.title}, submit`, 'POST', `/api/admin/pages/${p.slug}/submit`, { note: new FormData(e.currentTarget).get('note') ?? '' });
                  }}
                >
                  <input name="note" maxLength={500} placeholder="Note for the reviewer (optional)" aria-label={`Note for the reviewer of ${p.live.title}`} />
                  <button type="submit" className="small" disabled={busy}>
                    Submit for review
                  </button>
                </form>
              )}
              {open?.status === 'submitted' && (
                <div className="review">
                  <p>
                    Version {open.versionNo} is waiting for review (submitted by {open.submittedBy ?? 'someone'}
                    {open.submitNote && `: “${open.submitNote}”`}), effective from {open.effectiveDate}.
                  </p>
                  <details>
                    <summary>Read version {open.versionNo}</summary>
                    <pre className="page-text">{open.body}</pre>
                  </details>
                  {canPublish && !mine && (
                    <form
                      className="row-actions"
                      aria-label={`Review ${p.live.title}`}
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        const approve = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'publish';
                        void run(`${p.live.title}, ${approve ? 'publish' : 'return'}`, 'POST', `/api/admin/pages/${p.slug}/versions/${open.id}/decision`, { approve, note: f.get('note') ?? '' });
                      }}
                    >
                      <input name="note" maxLength={500} placeholder="Review note" aria-label={`Review note for ${p.live.title}`} />
                      <button type="submit" className="small" value="publish" disabled={busy}>
                        Publish
                      </button>
                      <button type="submit" className="small secondary" value="return" disabled={busy}>
                        Return
                      </button>
                    </form>
                  )}
                  {canPublish && mine && <p className="note">You wrote or submitted this version, so someone else must review it.</p>}
                </div>
              )}
              {p.versions.length > 0 && (
                <details>
                  <summary>History ({p.versions.length})</summary>
                  <ul>
                    {p.versions.map((v) => (
                      <li key={v.id}>
                        Version {v.versionNo}: {STATUS[v.status]}, effective {v.effectiveDate}
                        {v.editedBy && `, written by ${v.editedBy}`}
                        {v.decidedBy && `, ${v.status === 'returned' ? 'returned' : 'published'} by ${v.decidedBy}`}
                        {v.decisionNote && ` (“${v.decisionNote}”)`}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
