/**
 * Staff console sections, each on its own page from 0.8.0 (gap review item 2): accounts with their summary
 * (/admin/accounts), permission sets and access (/admin/access), the audit log and role catalogue (/admin/audit).
 * What each person may do is decided by the API (by permission, DEC-15); these only hide controls they cannot use.
 * Must never: be the only check on who may read or change accounts.
 */
import type { Account } from '@c369/contracts';
import { AccessManager } from './AccessManager';
import { AccountsManager } from './AccountsManager';
import { LivePanel } from './Panels';
import { ACCOUNT_PAGE, accessAssignments, accessSettings, accountSummary, adminAccounts, auditLog, permissionSets, roleCatalog } from '../lib/session';

const ist = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

export async function AccountSummaryStats() {
  const summary = await accountSummary();
  if (!summary) return null;
  return (
    <ul className="stats wide-row" aria-label="Summary">
      <li>
        <strong>{summary.total}</strong> accounts
      </li>
      <li>
        <strong>{summary.active}</strong> active
      </li>
      <li>
        <strong>{summary.members}</strong> Members
      </li>
      <li>
        <strong>{summary.staff}</strong> with staff roles
      </li>
    </ul>
  );
}

export async function AccountsSection({ account, search = '' }: { account: Account; search?: string }) {
  const [accounts, roles] = await Promise.all([adminAccounts(search), roleCatalog()]);
  return (
    <>
      <AccountSummaryStats />
      <LivePanel title="Accounts and roles" wide>
        {accounts ? (
          <AccountsManager
            accounts={accounts}
            search={search}
            truncated={accounts.length >= ACCOUNT_PAGE}
            roles={roles}
            me={account.id}
            can={account.permissions ?? []}
            isDeveloper={account.roles.includes('developer')}
          />
        ) : (
          <p className="error" role="alert">
            The account list could not be loaded. Try again.
          </p>
        )}
      </LivePanel>
    </>
  );
}

export async function AccessSection({ account }: { account: Account }) {
  const [sets, assignments, settings, accounts] = await Promise.all([permissionSets(), accessAssignments(), accessSettings(), adminAccounts('')]);
  return (
    <LivePanel title="Permission sets and access" wide>
      {sets ? (
        <AccessManager sets={sets} assignments={assignments} accounts={accounts ?? []} me={account.id} can={account.permissions ?? []} settings={settings} />
      ) : (
        <p className="error" role="alert">
          Permission sets could not be loaded. Try again.
        </p>
      )}
    </LivePanel>
  );
}

export async function AuditSection({ limit = 50 }: { limit?: number }) {
  const events = await auditLog(limit);
  return (
    <LivePanel title={`Audit log (latest ${limit})`} wide>
      {events === null ? (
        <p className="error" role="alert">
          The audit log could not be loaded. Try again.
        </p>
      ) : events.length === 0 ? (
        <p className="empty">No events yet.</p>
      ) : (
        <div className="table-scroll">
          <table className="audit">
            <thead>
              <tr>
                <th scope="col">When (IST)</th>
                <th scope="col">Who</th>
                <th scope="col">What</th>
                <th scope="col">Whom</th>
                <th scope="col">Reason</th>
              </tr>
            </thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.id}>
                  <td>{ist(e.occurredAt)}</td>
                  <td>{e.actorEmail ?? e.actorType}</td>
                  <td>
                    {e.action}
                    {typeof e.details.role === 'string' ? ` · ${e.details.role}` : ''}
                  </td>
                  <td>{e.entityLabel ?? e.entityType}</td>
                  <td>{e.reason ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </LivePanel>
  );
}

export async function RolesSection() {
  const roles = await roleCatalog();
  return (
    <LivePanel title="Roles" wide>
      <ul className="roles">
        {roles.map((r) => (
          <li key={r.code}>
            <strong>{r.name}</strong>
            {r.privileged ? ' · staff' : ''}
            <br />
            <small>{r.description}</small>
          </li>
        ))}
      </ul>
    </LivePanel>
  );
}
