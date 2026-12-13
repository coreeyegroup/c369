/**
 * Home page for the foundation release: shows what is running so the owner can confirm a deploy at a glance.
 * Links to the tour catalogue (Phase 2). Must never: imply that buying a tour is linked to joining or earning.
 */
import Link from 'next/link';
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
        <p>Domestic and international tour packages.</p>
        <p>You never need an account to look around. Book as a guest, or keep an optional account.</p>
        <p className="actions">
          <Link href="/tours" className="button">
            Browse tours
          </Link>{' '}
          <Link href="/booking/lookup">Find your booking</Link>
        </p>
      </header>
      <section aria-labelledby="status">
        <h2 id="status">System status</h2>
        <table>
          <tbody>
            <Row label="Web" value={`v${web.version} · ${web.commit.slice(0, 7)}`} ok />
            <Row label="API" value={health ? `v${health.version} · ${health.commit.slice(0, 7)} · ${health.environment}` : (error ?? 'unknown')} ok={!!health} />
            <Row label="Database" value={db ? (db.ok ? `connected · ${db.latencyMs ?? '?'} ms` : (db.error ?? 'unreachable')) : 'unknown'} ok={!!db?.ok} />
            <Row label="Schema" value={mig ? (mig.ok ? `up to date · ${mig.latest ?? 'none'}` : `pending: ${mig.pending.join(', ') || 'check failed'}`) : 'unknown'} ok={!!mig?.ok} />
          </tbody>
        </table>
      </section>
      <footer>Times are stored in UTC and shown in Asia/Kolkata.</footer>
    </main>
  );
}
