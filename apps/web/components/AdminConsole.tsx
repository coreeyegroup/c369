/**
 * Accounts, audit log and role catalogue, shared by the Admin and Developer dashboards.
 * What each person may do is decided by the API (by permission, DEC-15); the console only hides controls they cannot use.
 */
import type { Account } from '@c369/contracts';
import { AccessManager } from './AccessManager';
import { AccessStatus } from './AccessStatus';
import { AccountsManager } from './AccountsManager';
import { LivePanel } from './Panels';
import { ACCOUNT_PAGE, accessAssignments, accessSettings, accountSummary, adminAccounts, auditLog, permissionSets, roleCatalog } from '../lib/session';

const ist = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

export async function AdminConsole({ account, search = '' }: { account: Account; search?: string }) {
  const [accounts, summary, roles, events, sets, assignments, settings] = await Promise.all([adminAccounts(search), accountSummary(), roleCatalog(), auditLog(50), permissionSets(), accessAssignments(), accessSettings()]);
  const isDeveloper = account.roles.includes('developer');
  const can = account.permissions ?? [];
  return (
    <>
      <AccessStatus account={account} />
      {summary && (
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
      )}
      <LivePanel title="Accounts and roles" wide>
        {accounts ? (
          <AccountsManager accounts={accounts} search={search} truncated={accounts.length >= ACCOUNT_PAGE} roles={roles} me={account.id} can={can} isDeveloper={isDeveloper} />
        ) : (
          <p className="empty">Your role does not include the account list.</p>
        )}
      </LivePanel>
      {sets && (
        <LivePanel title="Permission sets and access" wide>
          <AccessManager sets={sets} assignments={assignments} accounts={accounts ?? []} me={account.id} can={can} settings={settings} />
        </LivePanel>
      )}
      <LivePanel title="Audit log (latest 50)" wide>
        {events === null ? (
          <p className="empty">The audit log could not be loaded, or your role does not include it.</p>
        ) : events.length === 0 ? (
          <p className="empty">No events yet.</p>
        ) : (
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
        )}
      </LivePanel>
      <LivePanel title="Roles">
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
    </>
  );
}
