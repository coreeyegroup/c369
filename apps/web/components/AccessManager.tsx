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
import {
  ACCESS_SETTING_LABELS,
  MONEY_PERMISSIONS,
  PERMISSION_CATALOGUE,
  SCOPE_LEVELS,
  conflictsIn,
  loginLabel,
  type AccessSettings,
  type Account,
  type Assignment,
  type PermissionSet,
} from '@c369/contracts';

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

const MONEY = MONEY_PERMISSIONS as readonly string[];
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN')}`;
const SCOPE_WORDS: Record<string, string> = { all: 'All records', region: 'One region', branch: 'One branch', own: 'Own records only' };
const scopeText = (a: { scope: string; scopeRef: string | null }) => (a.scopeRef ? `${SCOPE_WORDS[a.scope]}: ${a.scopeRef}` : SCOPE_WORDS[a.scope]);

export function AccessManager({
  sets,
  assignments,
  accounts,
  me,
  can,
  settings,
}: {
  sets: PermissionSet[];
  assignments: Assignment[] | null;
  accounts: Account[];
  me: string;
  can: string[];
  settings: AccessSettings | null;
}) {
  const router = useRouter();
  const has = (p: string) => can.includes(p);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [editing, setEditing] = useState<PermissionSet | null>(null);
  const [limits, setLimits] = useState<Record<string, string>>({});
  const [scope, setScope] = useState('all');
  const [effective, setEffective] = useState<{
    who: string;
    activeUntil: string | null;
    permissions: { code: string; sources: string[]; scopes: string[]; usable: boolean; why: 'two_step' | 'activation' | null }[];
  } | null>(null);
  /** Limits typed in rupees for picked money permissions, as paise. */
  const limitsPaise = () =>
    Object.fromEntries(
      Object.entries(limits)
        .filter(([code, v]) => picked.includes(code) && v.trim() !== '' && Number(v) > 0)
        .map(([code, v]) => [code, Math.round(Number(v) * 100)]),
    );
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
      ? await act('POST', `/api/access/sets/${editing.id}/versions`, { permissions: picked, limits: limitsPaise(), note: note.trim() }, `Change to "${editing.name}" sent for approval.`)
      : await act(
          'POST',
          '/api/access/sets',
          {
            name: f.get('name'),
            description: f.get('description'),
            permissions: picked,
            limits: limitsPaise(),
            note: note.trim(),
          },
          'Permission set sent for approval.',
        );
    if (ok) {
      form.reset();
      setPicked([]);
      setLimits({});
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
          scope: f.get('scope') ?? 'all',
          scopeRef: f.get('scopeRef') ?? '',
          mode: f.get('mode') ?? 'always',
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
      activeUntil: r.data.activeUntil ?? null,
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
        <p role="status" className="banner success">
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
              <th scope="col">Covers</th>
              <th scope="col">From</th>
              <th scope="col">Last day</th>
              {has('access.assignments.revoke') && <th scope="col">Change</th>}
            </tr>
          </thead>
          <tbody>
            {current.map((a) => (
              <tr key={a.id} data-assignment={`${a.userLabel} ${a.setName}`}>
                <td>{a.userLabel}</td>
                <td>
                  {a.setName}
                  {a.mode === 'eligible' && <small> · when activated</small>}
                </td>
                <td>{scopeText(a)}</td>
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
            Covers
            <select name="scope" value={scope} onChange={(e) => setScope(e.target.value)}>
              {(settings?.scope_levels ?? ['all']).map((l) => (
                <option key={l} value={l}>
                  {SCOPE_WORDS[l]}
                </option>
              ))}
            </select>
            <small>More levels (region, branch) can be switched on in the access settings.</small>
          </label>
          {(scope === 'region' || scope === 'branch') && (
            <label>
              {scope === 'region' ? 'Region name' : 'Branch name'}
              <input name="scopeRef" required maxLength={80} placeholder={scope === 'region' ? 'e.g. South' : 'e.g. Mysuru'} />
            </label>
          )}
          <label>
            Mode
            <select name="mode" defaultValue="always">
              <option value="always">Always on</option>
              <option value="eligible">Only when activated (two-step code and reason, a few hours)</option>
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
                    <small>
                      {LABEL.get(c) ?? c}
                      {s.limits[c] ? ` · up to ${rupees(s.limits[c])}` : ''}
                    </small>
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
                    setLimits(Object.fromEntries(Object.entries(s.limits).map(([k, v]) => [k, String(v / 100)])));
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
                  {MONEY.includes(p.code) && picked.includes(p.code) && (
                    <input
                      className="limit"
                      type="number"
                      min={1}
                      step="0.01"
                      aria-label={`Limit in rupees for ${p.label}`}
                      placeholder="limit ₹ (optional)"
                      value={limits[p.code] ?? ''}
                      onChange={(e) => setLimits((l) => ({ ...l, [p.code]: e.target.value }))}
                    />
                  )}
                </label>
              ))}
            </fieldset>
          ))}
          {conflicts.length > 0 && (
            <p role="alert" className="error">
              One set cannot include both sides of “{conflicts[0].why}”. Make two sets for two people.
            </p>
          )}
          <p className="hint">
            Someone other than you must approve it. Sets with power over accounts, access or settings need a Developer or the Owner. Money permissions can carry a limit; above{' '}
            {rupees(settings?.owner_approval_above_paise ?? 5_000_000)} the Owner approves refunds and payouts.
          </p>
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
          {effective.activeUntil && <p>Activated until {ist(effective.activeUntil)}.</p>}
          <p>
            <strong>{effective.who}</strong>: {effective.permissions.length === 0 ? 'no staff permissions.' : `${effective.permissions.length} permissions.`}
          </p>
          <ul>
            {effective.permissions.map((p) => (
              <li key={p.code}>
                <small>
                  {LABEL.get(p.code) ?? p.code} · from {p.sources.join(', ')}
                  {p.scopes.join(',') !== 'all' && ` · covers ${p.scopes.join(', ')}`}
                  {p.why === 'two_step' && ' · needs two-step sign-in'}
                  {p.why === 'activation' && ' · only when activated'}
                </small>
              </li>
            ))}
          </ul>
        </div>
      )}
      {settings && <SettingsPanel settings={settings} canEdit={has('system.settings.configure')} note={note} needNote={needNote} act={act} busy={busy} />}
    </div>
  );
}

/** The access options (DEC-16): each shown with its value; editable with system.settings.configure, with a note. */
function SettingsPanel({
  settings,
  canEdit,
  note,
  needNote,
  act,
  busy,
}: {
  settings: AccessSettings;
  canEdit: boolean;
  note: string;
  needNote: () => boolean;
  act: (m: string, u: string, b: Record<string, unknown>, ok: string) => Promise<boolean>;
  busy: boolean;
}) {
  const [draft, setDraft] = useState<AccessSettings>(settings);
  const save = (key: keyof AccessSettings) => !needNote() && act('PUT', '/api/access/settings', { key, value: draft[key], reason: note.trim() }, `${ACCESS_SETTING_LABELS[key]}: saved.`);
  const toggleIn = (key: 'scope_levels' | 'owner_approval_permissions' | 'eligible_permissions' | 'two_step_required', code: string) =>
    setDraft((d) => {
      const list = d[key] as string[];
      return { ...d, [key]: list.includes(code) ? list.filter((c) => c !== code) : [...list, code] };
    });
  const codeChecks = (key: 'owner_approval_permissions' | 'eligible_permissions' | 'two_step_required', codes: readonly string[]) => (
    <div className="checks">
      {codes.map((c) => (
        <label key={c} className="check">
          <input type="checkbox" disabled={!canEdit} checked={(draft[key] as string[]).includes(c)} onChange={() => toggleIn(key, c)} /> {LABEL.get(c) ?? c}
        </label>
      ))}
    </div>
  );
  const saveBtn = (key: keyof AccessSettings) =>
    canEdit && (
      <button type="button" className="small" disabled={busy} onClick={() => save(key)}>
        Save
      </button>
    );
  return (
    <section aria-label="Access settings" data-testid="access-settings">
      <h3>Access settings</h3>
      <p className="hint">Standard values are set; every option stays available. {canEdit ? 'Changes need a note and go into the audit log.' : 'Only a Developer or the Owner can change them.'}</p>
      <details>
        <summary>
          {ACCESS_SETTING_LABELS.scope_levels}: {settings.scope_levels.map((l) => SCOPE_WORDS[l]).join(', ')}
        </summary>
        <div className="checks">
          {SCOPE_LEVELS.map((l) => (
            <label key={l} className="check">
              <input type="checkbox" disabled={!canEdit || l === 'all'} checked={draft.scope_levels.includes(l)} onChange={() => toggleIn('scope_levels', l)} /> {SCOPE_WORDS[l]}
            </label>
          ))}
        </div>
        {saveBtn('scope_levels')}
      </details>
      <details>
        <summary>
          {ACCESS_SETTING_LABELS.owner_approval_above_paise}: {rupees(settings.owner_approval_above_paise)}
        </summary>
        <label>
          Amount in rupees
          <input
            type="number"
            min={1}
            disabled={!canEdit}
            value={draft.owner_approval_above_paise / 100}
            onChange={(e) => setDraft((d) => ({ ...d, owner_approval_above_paise: Math.round(Number(e.target.value) * 100) }))}
          />
        </label>
        {saveBtn('owner_approval_above_paise')}
      </details>
      <details>
        <summary>
          {ACCESS_SETTING_LABELS.owner_approval_permissions}: {settings.owner_approval_permissions.map((c) => LABEL.get(c) ?? c).join(', ') || 'none'}
        </summary>
        {codeChecks('owner_approval_permissions', MONEY)}
        {saveBtn('owner_approval_permissions')}
      </details>
      <details>
        <summary>
          {ACCESS_SETTING_LABELS.eligible_permissions}: {settings.eligible_permissions.map((c) => LABEL.get(c) ?? c).join(', ') || 'none'}
        </summary>
        {codeChecks(
          'eligible_permissions',
          PERMISSION_CATALOGUE.map((p) => p.code),
        )}
        {saveBtn('eligible_permissions')}
      </details>
      <details>
        <summary>
          {ACCESS_SETTING_LABELS.activation_max_hours}: {settings.activation_max_hours}
        </summary>
        <label>
          Hours (1 to 24)
          <input type="number" min={1} max={24} disabled={!canEdit} value={draft.activation_max_hours} onChange={(e) => setDraft((d) => ({ ...d, activation_max_hours: Number(e.target.value) }))} />
        </label>
        {saveBtn('activation_max_hours')}
      </details>
      <details>
        <summary>
          {ACCESS_SETTING_LABELS.two_step_required}: {settings.two_step_required.length} permissions
        </summary>
        {codeChecks(
          'two_step_required',
          PERMISSION_CATALOGUE.map((p) => p.code),
        )}
        {saveBtn('two_step_required')}
      </details>
    </section>
  );
}
