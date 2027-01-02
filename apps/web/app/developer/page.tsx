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
import { ist } from '../../lib/format';
import { opsView } from '../../lib/session';
import { apiStatus, webRelease } from '../../lib/release';
import { WORKSPACES } from '../../lib/workspaces';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Developer dashboard · LinkUp369' };

export default async function DeveloperDashboard() {
  const { account, ws, preview } = await openWorkspace('developer');
  const web = webRelease();
  const { health, ready, error } = await apiStatus();
  const ops = await opsView();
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
        <LivePanel title="Background jobs and backups">
          {!ops ? (
            <p className="empty">Could not be loaded, or your roles do not include it.</p>
          ) : (
            <table>
              <tbody>
                <tr>
                  <th scope="row">Backup outside the server</th>
                  <td>{ops.backup?.offServer ? ist(ops.backup.at) : 'none yet; see docs/DEPLOY.md'}</td>
                </tr>
                <tr>
                  <th scope="row">Restore rehearsal</th>
                  <td>{ops.restoreTest ? `${ist(ops.restoreTest.at)} · ${ops.restoreTest.ok ? 'passed' : 'failed'}` : 'none yet'}</td>
                </tr>
                {ops.jobs.map((j) => (
                  <tr key={j.name}>
                    <th scope="row">Job: {j.name}</th>
                    <td>
                      {j.lastOk ? `last worked ${ist(j.lastOk)}` : 'has not worked yet'}
                      {j.errorAt && (!j.lastOk || j.errorAt > j.lastOk) && ` · failing: ${j.lastError}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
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
