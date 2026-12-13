/**
 * Home page for the foundation release: shows what is running so the owner can confirm a deploy at a glance.
 * Replaced by the public storefront in Phase 2. Must never: imply that buying a tour is linked to joining or earning.
 */
import { apiStatus, webRelease } from '../lib/release';

export const dynamic = 'force-dynamic';

function Row({ label, value, ok }: { label: string; value: string; ok?: boolean }) {
  return (
    <tr>
      <th scope="row">{label}</th>
      <td>
        {ok !== undefined && <span className={ok ? 'dot ok' : 'dot bad'} aria-label={ok ? 'ok' : 'problem'} />}
        {value}
      </td>
    </tr>
  );
}

export default async function Home() {
  const web = webRelease();
  const { health, ready, error } = await apiStatus();
  const db = ready?.checks.database;
  const mig = ready?.checks.migrations;
  return (
    <main>
      <header>
        <h1>Connect369</h1>
        <p>Domestic and international tour packages. The platform is being built; bookings are not open yet.</p>
      </header>
      <section aria-labelledby="status">
        <h2 id="status">System status</h2>
        <table>
          <tbody>
            <Row label="Web" value={`v${web.version} · ${web.commit.slice(0, 7)}`} ok />
            <Row label="API" value={health ? `v${health.version} · ${health.commit.slice(0, 7)} · ${health.environment}` : (error ?? 'unknown')} ok={!!health} />
            <Row label="Database" value={db ? (db.ok ? `connected · ${db.latencyMs ?? '?'} ms` : (db.error ?? 'unreachable')) : 'unknown'} ok={!!db?.ok} />
            <Row
              label="Schema"
              value={mig ? (mig.ok ? `up to date · ${mig.latest ?? 'none'}` : `pending: ${mig.pending.join(', ') || 'check failed'}`) : 'unknown'}
              ok={!!mig?.ok}
            />
          </tbody>
        </table>
      </section>
      <p className="links">
        <a href="/sign-in">Sign in</a> · <a href="/register">Create an account</a> · <a href="/member/sign-in">Member sign-in</a>
      </p>
      <footer>Times are stored in UTC and shown in Asia/Kolkata.</footer>
    </main>
  );
}
