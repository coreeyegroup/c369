/**
 * Your shortlist (0.17.0, DEC-27): the journeys saved with the heart on tour pages, kept in this browser only.
 * Must never: need an account, or send the list anywhere.
 */
import type { Metadata } from 'next';
import { ShortlistView } from '../../components/ShortlistView';
import { siteSettings } from '../../lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const site = await siteSettings();
  return { title: `Your shortlist · ${site.brand_name}`, robots: { index: false } };
}

export default function Shortlist() {
  return (
    <main className="wide">
      <header className="page-head">
        <p className="label">Saved on this device</p>
        <h1>Your shortlist</h1>
        <p className="lead">Journeys you saved with the heart. They stay on this device; no account needed.</p>
      </header>
      <ShortlistView />
    </main>
  );
}
