'use client';
/**
 * Administration: create accounts, grant and revoke roles, disable and enable accounts, correct someone's details.
 * Every change needs a reason (it goes into the audit log). The API refuses changes to your own account; the screen
 * hides those controls too, and hides Admin/Developer controls from office admins (only Developers may use them). A new account's one-time password is shown once, to hand over.
 * Must never: keep the one-time password after it is dismissed, or allow a change without a reason.
 */
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { TOP_ROLES, loginLabel, type Account, type Role } from '@c369/contracts';

const isTop = (code: string) => (TOP_ROLES as readonly string[]).includes(code);

async function send(method: string, url: string, body: unknown): Promise<{ ok: boolean; data: any }> {
  try {
    const res = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, data };
  } catch {
    return { ok: false, data: { message: 'Cannot reach the server. Try again.' } };
  }
}

export function AccountsManager({
  accounts,
  search,
  truncated,
  roles,
  me,
  can,
  isDeveloper,
}: {
  accounts: Account[];
  search: string;
  truncated: boolean;
  roles: Role[];
  me: string;
  can: string[];
  isDeveloper: boolean;
}) {
  // Each control follows its own permission (DEC-15); the API checks the same permissions.
  const canCreate = can.includes('access.users.create');
  const canUpdate = can.includes('access.users.update');
  const canGrant = can.includes('access.roles.grant');
  const canManage = canCreate || canUpdate || canGrant;
  const router = useRouter();
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [created, setCreated] = useState<{ login: string; password: string; what: string } | null>(null);
  const name = (code: string) => roles.find((r) => r.code === code)?.name ?? code;

  async function act(method: string, url: string, body: Record<string, unknown> = {}): Promise<boolean> {
    if (reason.trim().length < 3) {
      setError('Write a reason first (at least 3 characters). It is saved in the audit log.');
      return false;
    }
    setBusy(true);
    setError('');
    const r = await send(method, url, { ...body, reason: reason.trim() });
    setBusy(false);
    if (!r.ok) setError(r.data?.message ?? 'The change was refused.');
    else {
      if (r.data?.oneTimePassword) setCreated({ login: loginLabel(r.data.account), password: r.data.oneTimePassword, what: 'Password reset for' });
      router.refresh();
    }
    return r.ok;
  }

  async function saveDetails(e: FormEvent<HTMLFormElement>, id: string) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (await act('POST', `/api/admin/accounts/${id}/details`, Object.fromEntries(f))) setEditing(null);
  }

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (reason.trim().length < 3) {
      setError('Write a reason first (at least 3 characters). It is saved in the audit log.');
      return;
    }
    setBusy(true);
    setError('');
    const r = await send('POST', '/api/admin/accounts', {
      email: f.get('email'),
      username: f.get('username'),
      mobile: f.get('mobile'),
      displayName: f.get('displayName'),
      roles: f.getAll('roles'),
      reason: reason.trim(),
    });
    setBusy(false);
    if (!r.ok) return setError(r.data?.message ?? 'The account was not created.');
    setCreated({ login: `${loginLabel(r.data.account)}${r.data.account.memberId ? ` (Member ID ${r.data.account.memberId})` : ''}`, password: r.data.oneTimePassword, what: 'Account created:' });
    (e.target as HTMLFormElement).reset();
    router.refresh();
  }

  const shown = accounts;

  return (
    <div className="manager">
      {canManage && (
        <label className="reason">
          Reason for changes (saved in the audit log)
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. new booking operator, approved by owner" maxLength={500} />
        </label>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {created && (
        <div className="banner" role="status" data-testid="one-time-password">
          {created.what} {created.login}. Temporary password, shown only now (it must be changed at the first sign-in): <code>{created.password}</code>
          <button type="button" className="secondary small" onClick={() => setCreated(null)}>
            I have handed it over
          </button>
        </div>
      )}
      {/* Searches every account on the server, not just the rows shown. */}
      <form className="filter" method="get" role="search">
        <label>
          Find
          <input name="q" type="search" defaultValue={search} placeholder="part of an email or name, or a role such as member" maxLength={254} />
        </label>
        <button type="submit" className="secondary small">
          Search
        </button>
        {search && (
          <a href="?" className="small">
            Show all
          </a>
        )}
      </form>
      {truncated && <p className="hint">Showing the newest {accounts.length}. Search to find older accounts.</p>}
      <table className="accounts">
        <thead>
          <tr>
            <th scope="col">Account</th>
            <th scope="col">Roles</th>
            <th scope="col">Status</th>
            {canManage && <th scope="col">Change</th>}
          </tr>
        </thead>
        <tbody>
          {shown.length === 0 && (
            <tr>
              <td colSpan={4}>No accounts match.</td>
            </tr>
          )}
          {shown.map((a) => {
            const self = a.id === me;
            const locked = self || (!isDeveloper && a.roles.some(isTop)); // the API refuses these too
            const grantable = roles.filter((r) => isDeveloper || !isTop(r.code));
            const missing = grantable.filter((r) => !a.roles.includes(r.code));
            return (
              <tr key={a.id} data-email={loginLabel(a)}>
                <td>
                  {a.displayName}
                  {a.memberId && <small className="member-id"> · {a.memberId}</small>}
                  <br />
                  <small>{[a.email, a.username, a.mobile].filter(Boolean).join(' · ')}</small>
                  {(a.mfaEnabled || a.mustChangePassword) && (
                    <>
                      <br />
                      <small>{[a.mfaEnabled && 'two-step on', a.mustChangePassword && 'temporary password'].filter(Boolean).join(' · ')}</small>
                    </>
                  )}
                </td>
                <td>
                  {a.roles.length === 0 && <small>none</small>}
                  {a.roles.map((r) => (
                    <span key={r} className="chip">
                      {name(r)}
                      {canGrant && !locked && (
                        <button type="button" aria-label={`Remove ${name(r)} from ${loginLabel(a)}`} disabled={busy} onClick={() => act('DELETE', `/api/admin/accounts/${a.id}/roles/${r}`)}>
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                </td>
                <td>{a.status}</td>
                {canManage && (
                  <td>
                    {locked ? (
                      <small>{self ? 'Your own account: another administrator must change it.' : 'Admin, Developer or Owner account: only a Developer can change it.'}</small>
                    ) : (
                      <div className="row-actions">
                        {canGrant && (
                          <>
                            <select aria-label={`Role to give ${loginLabel(a)}`} defaultValue="" id={`grant-${a.id}`} disabled={busy || missing.length === 0}>
                              <option value="" disabled>
                                Give role…
                              </option>
                              {missing.map((r) => (
                                <option key={r.code} value={r.code}>
                                  {r.name}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="small"
                              disabled={busy || missing.length === 0}
                              onClick={() => {
                                const el = document.getElementById(`grant-${a.id}`) as HTMLSelectElement;
                                if (!el.value) return setError('Choose a role to give.');
                                act('POST', `/api/admin/accounts/${a.id}/roles`, { role: el.value });
                              }}
                            >
                              Give
                            </button>
                          </>
                        )}
                        {canUpdate && (
                          <>
                            <button
                              type="button"
                              className="secondary small"
                              disabled={busy}
                              onClick={() => act('POST', `/api/admin/accounts/${a.id}/status`, { status: a.status === 'active' ? 'disabled' : 'active' })}
                            >
                              {a.status === 'active' ? 'Disable' : 'Enable'}
                            </button>
                            <button type="button" className="secondary small" disabled={busy} aria-expanded={editing === a.id} onClick={() => setEditing(editing === a.id ? null : a.id)}>
                              Change details
                            </button>
                            <button type="button" className="secondary small" disabled={busy} onClick={() => act('POST', `/api/admin/accounts/${a.id}/password-reset`)}>
                              Reset password
                            </button>
                            {a.mfaEnabled && (
                              <button type="button" className="secondary small" disabled={busy} onClick={() => act('POST', `/api/admin/accounts/${a.id}/mfa-reset`)}>
                                Turn off two-step
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}
                    {editing === a.id && !locked && canUpdate && (
                      <form className="form" aria-label={`Details of ${loginLabel(a)}`} onSubmit={(e) => saveDetails(e, a.id)}>
                        <label>
                          Name
                          <input name="displayName" required maxLength={120} defaultValue={a.displayName} />
                        </label>
                        <label>
                          Email
                          <input name="email" type="email" maxLength={254} defaultValue={a.email ?? ''} />
                        </label>
                        <label>
                          Mobile number
                          <input name="mobile" type="tel" maxLength={22} defaultValue={a.mobile ?? ''} />
                        </label>
                        <label>
                          User ID
                          <input name="username" maxLength={40} autoCapitalize="none" spellCheck={false} defaultValue={a.username ?? ''} />
                          <small>Check who is asking first: these are what they sign in with. An empty box removes it; one must stay.</small>
                        </label>
                        <button type="submit" className="small" disabled={busy}>
                          Save details
                        </button>
                      </form>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      {canCreate && (
        <form onSubmit={create} className="form create">
          <h3>Create an account</h3>
          <label>
            Name
            <input name="displayName" required maxLength={120} />
          </label>
          <label>
            Email
            <input name="email" type="email" maxLength={254} />
          </label>
          <label>
            Mobile number
            <input name="mobile" type="tel" maxLength={22} placeholder="98765 43210" />
          </label>
          <label>
            User ID
            <input name="username" maxLength={40} autoCapitalize="none" spellCheck={false} placeholder="e.g. ravi.ops" />
            <small>Give at least one of email, mobile or user ID. Members also get a Member ID (M000123) automatically.</small>
          </label>
          <fieldset>
            <legend>Roles</legend>
            {roles
              .filter((r) => isDeveloper || !isTop(r.code))
              .map((r) => (
                <label key={r.code} className="check">
                  <input type="checkbox" name="roles" value={r.code} /> {r.name}
                </label>
              ))}
          </fieldset>
          <button type="submit" disabled={busy}>
            Create account
          </button>
        </form>
      )}
    </div>
  );
}
