/**
 * Public tour list (Phase 2): published tours with their lowest adult price and next departures, filterable by
 * domestic or international. Anyone may browse and book; no account or programme is needed.
 * Must never: show drafts, supplier names or internal notes (the API's public route leaves them out).
 */
import Link from 'next/link';
import { TOUR_CATEGORIES } from '@c369/contracts';
import { publicTours } from '../../lib/session';
import { TourCard } from '../../components/TourCard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tours · Connect369' };

const LABEL = { '': 'All tours', domestic: 'Domestic', international: 'International' } as const;

export default async function Tours({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const raw = (await searchParams).category ?? '';
  const category = (TOUR_CATEGORIES as readonly string[]).includes(raw) ? (raw as keyof typeof LABEL) : '';
  const tours = await publicTours(category || undefined);
  return (
    <main className="wide">
      <h1>Tour packages</h1>
      <p>Book as a guest or with your account. Prices are per person and include taxes shown at checkout.</p>
      <nav className="tabs" aria-label="Tour type">
        {(Object.keys(LABEL) as (keyof typeof LABEL)[]).map((k) => (
          <Link key={k} href={k ? `/tours?category=${k}` : '/tours'} aria-current={k === category ? 'page' : undefined}>
            {LABEL[k]}
          </Link>
        ))}
      </nav>
      {tours === null ? (
        <p className="error" role="alert">
          Tours could not be loaded. Please try again in a minute.
        </p>
      ) : tours.length === 0 ? (
        <p className="empty">No {category ? LABEL[category].toLowerCase() + ' ' : ''}tours are on sale right now. Please check back soon.</p>
      ) : (
        <ul className="cards tours">
          {tours.map((t) => (
            <li key={t.code}>
              <TourCard t={t} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
