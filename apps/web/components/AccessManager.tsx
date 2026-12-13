'use client';
/**
 * Permission sets and access requests (DEC-15). Office staff draft a set of permissions, a second person approves it;
 * then someone requests that set for a person, optionally with a last day, and a second person approves that.
 * Effective access shows each permission a person holds and where it comes from.
 * The API decides every action (permissions, separation of duties, "not your own", Developer-only power over access);
 * this screen only hides what the viewer cannot do. Must never: approve on the viewer's behalf or skip a note.
 */
import { useRouter } from 'next/navigation';
import { useMemo, useState, type FormEvent } from 'react';
import { PERMISSION_CATALOGUE, conflictsIn, loginLabel, type Account, type Assignment, type PermissionSet } from '@c369/contracts';

const LABEL = new Map<string, string>(PERMISSION_CATALOGUE.map((p) => [p.code, p.label]));
const MODULES = [...new Set(PERMISSION_CATALOGUE.map((p) => p.module))];
const ist = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
  });
/** valid_to is the start of the day after the last day (IST); show the last day. */
const lastDay = (iso: string) => ist(new Date(new Date(iso).getTime() - 1).toISOString());

async function send(method: string, url: string, body?: unknown): Promise<{ ok: boolean; data: any }> {
  try {
    const res = await fetch(url, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { ok: res.ok, data: await res.json().catch(() => null) };
  } catch {
    return {
      ok: false,
      data: { message: 'Cannot reach the server. Try again.' },
    };
  }
}

export function AccessManager({ sets, assignments, accounts, me, can }: { sets: PermissionSet[]; assignments: Assignment[] | null; accounts: Account[]; me: string; can: string[] }) {
  const router = useRouter();
  const has = (p: string) => can.includes(p);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [editing, setEditing] = useState<PermissionSet | null>(null);
  const [effective, setEffective] = useState<{
    who: string;
    permissions: { code: string; sources: string[] }[];
  } | null>(null);
  const conflicts = useMemo(() => conflictsIn(picked), [picked]);
  const custom = sets.filter((s) => !s.builtIn);
  const waiting = sets.filter((s) => s.pending?.status === 'submitted');
  const pendingReq = (assignments ?? []).filter((a) => a.status === 'pending');
  const current = (assignments ?? []).filter((a) => a.status === 'active');

  async function act(method: string, url: string, body: Record<string, unknown>, ok: string): Promise<boolean> {
    setBusy(true);
    setError('');
    setDone('');
    const r = await send(method, url, body);
    setBusy(false);
    if (!r.ok) {
      setError(Array.isArray(r.data?.message) ? r.data.message.join(' ') : (r.data?.message ?? 'The change was refused.'));
      return false;
    }
    setDone(ok);
    router.refresh();
    return true;
  }

  const needNote = () => {
    if (note.trim().length >= 3) return false;
    setError('Write a note first (at least 3 characters). It is saved in the audit log.');
    return true;
  };

  async function submitSet(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (needNote()) return;
    const f = new FormData(e.currentTarget);
    const form = e.currentTarget;
    const ok = editing
      ? await act('POST', `/api/access/sets/${editing.id}/versions`, { permissions: picked, note: note.trim() }, `Change to "${editing.name}" sent for approval.`)
      : await act(
          'POST',
          '/api/access/sets',
          {
            name: f.get('name'),
            description: f.get('description'),
            permissions: picked,
            note: note.trim(),
          },
          'Permission set sent for approval.',
        );
    if (ok) {
      form.reset();
      setPicked([]);
      setEditing(null);
    }
  }

  async function requestAccess(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (needNote()) return;
    const f = new FormData(e.currentTarget);
    const form = e.currentTarget;
    if (
      await act(
        'POST',
        '/api/access/assignments',
        {
          login: f.get('login'),
          setId: f.get('setId'),
          validTo: f.get('validTo'),
          reason: note.trim(),
        },
        'Access request sent for approval.',
      )
    )
      form.reset();
  }

  async function showEffective(id: string) {
    if (!id) return setEffective(null);
    const r = await send('GET', `/api/access/effective/${id}`);
    if (!r.ok) return setError(r.data?.message ?? 'Could not load that person’s access.');
    const a = accounts.find((x) => x.id === id);
    setEffective({
      who: a ? `${a.displayName} (${loginLabel(a)})` : id,
      permissions: r.data.permissions,
    });
  }

  const toggle = (code: string) => setPicked((p) => (p.includes(code) ? p.filter((c) => c !== code) : [...p, code]));

  return (
    <div className="manager access">
      {(has('access.sets.draft') || has('access.sets.approve') || has('access.assignments.request') || has('access.assignments.approve') || has('access.assignments.revoke')) && (
        <label className="reason">
          Note or reason (saved in the audit log)
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. audit desk cover for March, approved by owner" maxLength={500} />
        </label>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="banner">
          {done}
        </p>
      )}

      <h3>Waiting for approval</h3>
      {waiting.length === 0 && pendingReq.length === 0 && <p className="empty">Nothing is waiting.</p>}
      {waiting.length > 0 && (
        <ul className="roles" aria-label="Permission set changes waiting">
          {waiting.map((s) => {
            const mine = s.pending!.submittedBy === me;
            return (
              <li key={s.id} data-set={s.name}>
                <strong>{s.name}</strong> · version {s.pending!.versionNo}
                {s.pending!.note && <> · “{s.pending!.note}”</>}
                <br />
                <small>{s.pending!.permissions.map((c) => LABEL.get(c) ?? c).join(' · ')}</small>
                <br />
                {mine ? (
                  <small>You submitted this; someone else must approve it.</small>
                ) : (
                  has('access.sets.approve') && (
                    <span className="row-actions">
                      <button
                        type="button"
                        className="small"
                        disabled={busy}
                        onClick={() => !needNote() && act('POST', `/api/access/sets/${s.id}/versions/${s.pending!.versionId}/decision`, { approve: true, note: note.trim() }, `"${s.name}" approved.`)}
                      >
                        Approve set
                      </button>
                      <button
                        type="button"
                        className="secondary small"
                        disabled={busy}
                        onClick={() => !needNote() && act('POST', `/api/access/sets/${s.id}/versions/${s.pending!.versionId}/decision`, { approve: false, note: note.trim() }, `"${s.name}" rejected.`)}
                      >
                        Reject
                      </button>
                    </span>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}
      {pendingReq.length > 0 && (
        <ul className="roles" aria-label="Access requests waiting">
          {pendingReq.map((a) => {
            const mine = a.requestedBy === me || a.userId === me;
            return (
              <li key={a.id} data-request={`${a.userLabel} ${a.setName}`}>
                <strong>{a.setName}</strong> for {a.userLabel}
                {a.validTo ? ` until ${lastDay(a.validTo)}` : ' (no end date)'} · “{a.reason}”
                <br />
                {mine ? (
                  <small>You asked for this or it is for you; someone else must approve it.</small>
                ) : (
                  has('access.assignments.approve') && (
                    <span className="row-actions">
                      <button
                        type="button"
                        className="small"
                        disabled={busy}
                        onClick={() => !needNote() && act('POST', `/api/access/assignments/${a.id}/decision`, { approve: true, note: note.trim() }, 'Access approved.')}
                      >
                        Approve access
                      </button>
                      <button
                        type="button"
                        className="secondary small"
                        disabled={busy}
                        onClick={() => !needNote() && act('POST', `/api/access/assignments/${a.id}/decision`, { approve: false, note: note.trim() }, 'Access request rejected.')}
                      >
                        Reject
                      </button>
                    </span>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}

      <h3>Current access from custom sets</h3>
      {current.length === 0 ? (
        <p className="empty">Nobody holds a custom set yet. Built-in sets come with roles (Accounts and roles above).</p>
      ) : (
        <table className="accounts">
          <thead>
            <tr>
              <th scope="col">Person</th>
              <th scope="col">Set</th>
              <th scope="col">From</th>
              <th scope="col">Last day</th>
              {has('access.assignments.revoke') && <th scope="col">Change</th>}
            </tr>
          </thead>
          <tbody>
            {current.map((a) => (
              <tr key={a.id} data-assignment={`${a.userLabel} ${a.setName}`}>
                <td>{a.userLabel}</td>
                <td>{a.setName}</td>
                <td>{ist(a.validFrom)}</td>
                <td>{a.validTo ? lastDay(a.validTo) : 'none'}</td>
                {has('access.assignments.revoke') && (
                  <td>
                    <button
                      type="button"
                      className="secondary small"
                      disabled={busy}
                      onClick={() => !needNote() && act('POST', `/api/access/assignments/${a.id}/revoke`, { reason: note.trim() }, 'Access removed.')}
                    >
                      Remove
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {has('access.assignments.request') && custom.some((s) => s.publishedVersion !== null) && (
        <form onSubmit={requestAccess} className="form access-form">
          <h3>Request access for a person</h3>
          <label>
            Person (Member ID, mobile, email or user ID)
            <input name="login" required maxLength={254} autoCapitalize="none" spellCheck={false} />
          </label>
          <label>
            Permission set
            <select name="setId" required defaultValue="">
              <option value="" disabled>
                Choose…
              </option>
              {custom
                .filter((s) => s.publishedVersion !== null)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Last day (optional)
            <input name="validTo" type="date" />
            <small>Access ends after this day (India time) without anyone having to remember.</small>
          </label>
          <button type="submit" disabled={busy}>
            Send request
          </button>
        </form>
      )}

      <h3>Permission sets</h3>
      <ul className="roles" aria-label="Permission sets">
        {sets.map((s) => (
          <li key={s.id}>
            <details>
              <summary>
                <strong>{s.name}</strong>
                {s.builtIn ? ' · comes with the role' : ' · custom'}
                {s.publishedVersion === null ? ' · not approved yet' : ` · version ${s.publishedVersion}`} · {s.permissions.length} permissions
              </summary>
              {s.description && <small>{s.description}</small>}
              <ul>
                {s.permissions.map((c) => (
                  <li key={c}>
                    <small>{LABEL.get(c) ?? c}</small>
                  </li>
                ))}
              </ul>
              {!s.builtIn && has('access.sets.draft') && !s.pending && (
                <button
                  type="button"
                  className="secondary small"
                  onClick={() => {
                    setEditing(s);
                    setPicked(s.permissions);
                  }}
                >
                  Change this set
                </button>
              )}
            </details>
          </li>
        ))}
      </ul>

      {has('access.sets.draft') && (
        <form onSubmit={submitSet} className="form access-form">
          <h3>{editing ? `Change “${editing.name}”` : 'New permission set'}</h3>
          {!editing && (
            <>
              <label>
                Name
                <input name="name" required minLength={3} maxLength={80} placeholder="e.g. Audit reader" />
              </label>
              <label>
                Description
                <input name="description" maxLength={300} />
              </label>
            </>
          )}
          {MODULES.map((m) => (
            <fieldset key={m}>
              <legend>{m}</legend>
              {PERMISSION_CATALOGUE.filter((p) => p.module === m).map((p) => (
                <label key={p.code} className="check">
                  <input type="checkbox" checked={picked.includes(p.code)} onChange={() => toggle(p.code)} value={p.code} /> {p.label}
                  {p.phase > 1 && <small> · works from phase {p.phase}</small>}
                </label>
              ))}
            </fieldset>
          ))}
          {conflicts.length > 0 && (
            <p role="alert" className="error">
              One set cannot include both sides of “{conflicts[0].why}”. Make two sets for two people.
            </p>
          )}
          <p className="hint">Someone other than you must approve it. Sets with power over accounts, access or settings need a Developer.</p>
          <button type="submit" disabled={busy || picked.length === 0 || conflicts.length > 0}>
            Send for approval
          </button>
          {editing && (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setEditing(null);
                setPicked([]);
              }}
            >
              Cancel
            </button>
          )}
        </form>
      )}

      <h3>Effective access</h3>
      <label>
        Show what a person can do
        <select defaultValue="" onChange={(e) => showEffective(e.target.value)} aria-label="Person to inspect">
          <option value="">Choose a person…</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.displayName} ({loginLabel(a)})
            </option>
          ))}
        </select>
      </label>
      {effective && (
        <div data-testid="effective">
          <p>
            <strong>{effective.who}</strong>: {effective.permissions.length === 0 ? 'no staff permissions.' : `${effective.permissions.length} permissions.`}
          </p>
          <ul>
            {effective.permissions.map((p) => (
              <li key={p.code}>
                <small>
                  {LABEL.get(p.code) ?? p.code} · from {p.sources.join(', ')}
                </small>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
