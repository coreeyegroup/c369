/**
 * Developer dashboard (super administrator). System status and every dashboard; from 0.8.0 accounts, access, the
 * audit log, tours and bookings are on their own staff pages, reached through the staff menu (DEC-18: the Developer
 * holds every control except approving money it could prepare). Developers still cannot change their own roles.
 */
import Link from 'next/link';
import { AccessStatus } from '../../components/AccessStatus';
import { StaffNav } from '../../components/StaffNav';
import { DashboardHeader, LivePanel, PlannedPanels } from '../../components/Panels';
import { openWorkspace } from '../../lib/guard';
import { apiStatus, webRelease } from '../../lib/release';
import { WORKSPACES } from '../../lib/workspaces';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Developer dashboard · Connect369' };

export default async function DeveloperDashboard() {
  const { account, ws, preview } = await openWorkspace('developer');
  const web = webRelease();
  const { health, ready, error } = await apiStatus();
  const db = ready?.checks.database;
  const mig = ready?.checks.migrations;
  return (
    <main className="dash">
      <DashboardHeader ws={ws} preview={preview} />
      <StaffNav account={account} current="system" />
      <div className="grid">
        <AccessStatus account={account} />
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
        <PlannedPanels panels={ws.planned} />
      </div>
    </main>
  );
}
