/**
 * Accounts, audit log and role catalogue, shared by the Admin and Developer dashboards.
 * What each person may do is decided by the API; the console only hides controls they cannot use.
 */
import type { Account } from '@c369/contracts';
import { AccountsManager } from './AccountsManager';
import { LivePanel } from './Panels';
import { adminAccounts, auditLog, roleCatalog } from '../lib/session';

const ist = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

export async function AdminConsole({ account }: { account: Account }) {
  const [accounts, roles, events] = await Promise.all([adminAccounts(), roleCatalog(), auditLog(50)]);
  const isDeveloper = account.roles.includes('developer');
  const canManage = isDeveloper || account.roles.includes('admin');
  const privileged = new Set(roles.filter((r) => r.privileged).map((r) => r.code));
  return (
    <>
      {accounts && (
        <ul className="stats wide-row" aria-label="Summary">
          <li>
            <strong>{accounts.length}</strong> accounts
          </li>
          <li>
            <strong>{accounts.filter((a) => a.status === 'active').length}</strong> active
          </li>
          <li>
            <strong>{accounts.filter((a) => a.roles.includes('member')).length}</strong> Members
          </li>
          <li>
            <strong>{accounts.filter((a) => a.roles.some((r) => privileged.has(r))).length}</strong> with staff roles
          </li>
        </ul>
      )}
      <LivePanel title="Accounts and roles" wide>
        {accounts ? (
          <AccountsManager accounts={accounts} roles={roles} me={account.id} canManage={canManage} isDeveloper={isDeveloper} />
        ) : (
          <p className="empty">Your role does not include the account list.</p>
        )}
      </LivePanel>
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
