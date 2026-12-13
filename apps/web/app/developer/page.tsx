/**
 * Developer dashboard (super administrator). System status, every dashboard, every account and role (including
 * Admin and Developer), the audit log. Developers still cannot change their own roles.
 */
import Link from 'next/link';
import { AdminConsole } from '../../components/AdminConsole';
import { DashboardHeader, LivePanel, PlannedPanels } from '../../components/Panels';
import { openWorkspace } from '../../lib/guard';
import { searchQuery } from '../../lib/search';
import { apiStatus, webRelease } from '../../lib/release';
import { WORKSPACES } from '../../lib/workspaces';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Developer dashboard · Connect369' };

export default async function DeveloperDashboard({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const q = searchQuery((await searchParams).q);
  const { account, ws, preview } = await openWorkspace('developer');
  const web = webRelease();
  const { health, ready, error } = await apiStatus();
  const db = ready?.checks.database;
  const mig = ready?.checks.migrations;
  return (
    <main className="dash">
      <DashboardHeader ws={ws} preview={preview} />
      <div className="grid">
        <LivePanel title="System status">
          <table>
            <tbody>
              <tr>
                <th scope="row">Web</th>
                <td>
                  v{web.version} · {web.commit.slice(0, 7)}
                </td>
              </tr>
              <tr>
                <th scope="row">API</th>
                <td>{health ? `v${health.version} · ${health.commit.slice(0, 7)} · ${health.environment} · up ${Math.round(health.uptimeSeconds / 60)} min` : (error ?? 'unknown')}</td>
              </tr>
              <tr>
                <th scope="row">Database</th>
                <td>{db ? (db.ok ? `connected · ${db.latencyMs ?? '?'} ms` : (db.error ?? 'unreachable')) : 'unknown'}</td>
              </tr>
              <tr>
                <th scope="row">Schema</th>
                <td>{mig ? `${mig.applied} migrations · latest ${mig.latest ?? 'none'}${mig.pending.length ? ` · pending ${mig.pending.join(', ')}` : ''}` : 'unknown'}</td>
              </tr>
            </tbody>
          </table>
        </LivePanel>
        <LivePanel title="Every dashboard">
          <ul className="roles">
            {WORKSPACES.map((w) => (
              <li key={w.id}>
                <Link href={w.path}>{w.title}</Link> · sign-in page <Link href={w.signIn}>{w.signIn}</Link>
                <br />
                <small>{w.summary}</small>
              </li>
            ))}
          </ul>
        </LivePanel>
        <AdminConsole account={account} search={q} />
        <PlannedPanels panels={ws.planned} />
      </div>
    </main>
  );
}
