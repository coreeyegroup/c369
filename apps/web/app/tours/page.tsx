/**
 * Public tour list (Phase 2; search and styles 0.11.0, DEC-21): published tours with their lowest adult price, the
 * operator who runs them and the next departures. Filters, all optional and combinable, read from the address so a
 * search can be shared: category (domestic, international), q (words in the title, destination or summary), month
 * (an open departure that month), travellers (an open departure with that many seats left) and style (holiday style).
 * Anyone may browse and book; no account or programme is needed.
 * Must never: show drafts, internal notes or fields the API's public route leaves out.
 */
import Link from 'next/link';
import { TOUR_CATEGORIES } from '@c369/contracts';
import { publicTours, siteSettings } from '../../lib/session';
import { TourCard } from '../../components/TourCard';
import { isFiltered, matches, readFilter } from '../../lib/tour-filter';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tours · Connect369' };

const LABEL = { '': 'All tours', domestic: 'India', international: 'International' } as const;
type Params = { category?: string; q?: string; month?: string; travellers?: string; style?: string };

export default async function Tours({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams;
  const category = (TOUR_CATEGORIES as readonly string[]).includes(p.category ?? '') ? (p.category as keyof typeof LABEL) : '';
  const f = readFilter(p);
  const [all, site] = await Promise.all([publicTours(category || undefined), siteSettings()]);
  const tours = all?.filter((t) => matches(t, f)) ?? null;
  const filtered = isFiltered(f);
  const keep = (over: Partial<Params>) => {
    const u = new URLSearchParams();
    const merged = { category, q: f.q, month: f.month, travellers: f.travellers > 1 ? String(f.travellers) : '', style: f.style, ...over };
    for (const [k, v] of Object.entries(merged)) if (v) u.set(k, v);
    const s = u.toString();
    return s ? `/tours?${s}` : '/tours';
  };
  const said = [
    f.q && `matching “${f.q}”`,
    f.style && `in ${f.style}`,
    f.month && `departing in ${new Date(`${f.month}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })}`,
    f.travellers > 1 && `with seats for ${f.travellers}`,
  ].filter(Boolean);
  return (
    <main className="wide tours-page">
      <h1>{f.style || 'Tour packages'}</h1>
      <p>Book as a guest or with your account. Prices are per person; the full price with taxes is shown before you pay.</p>
      <form className="search compact" action="/tours" method="get" role="search" aria-label="Search tours">
        {category && <input type="hidden" name="category" value={category} />}
        {f.style && <input type="hidden" name="style" value={f.style} />}
        <label className="where">
          <span>Where to</span>
          <input name="q" type="search" defaultValue={f.q} placeholder="Destination or tour" autoComplete="off" />
        </label>
        {f.month && <input type="hidden" name="month" value={f.month} />}
        {f.travellers > 1 && <input type="hidden" name="travellers" value={f.travellers} />}
        <button type="submit">Search</button>
      </form>
      <nav className="tabs" aria-label="Tour type">
        {(Object.keys(LABEL) as (keyof typeof LABEL)[]).map((k) => (
          <Link key={k} href={keep({ category: k })} aria-current={k === category ? 'page' : undefined}>
            {LABEL[k]}
          </Link>
        ))}
      </nav>
      {site.holiday_styles.length > 0 && (
        <nav className="tabs styles" aria-label="Holiday style">
          {site.holiday_styles.map((s) => (
            <Link key={s} href={keep({ style: s === f.style ? '' : s })} aria-current={s === f.style ? 'page' : undefined}>
              {s}
            </Link>
          ))}
        </nav>
      )}
      {filtered && tours && (
        <p className="result-line" role="status">
          {tours.length} {tours.length === 1 ? 'tour' : 'tours'} {said.join(', ')}. <Link href={category ? `/tours?category=${category}` : '/tours'}>Clear search</Link>
        </p>
      )}
      {tours === null ? (
        <p className="error" role="alert">
          Tours could not be loaded. Please try again in a minute.
        </p>
      ) : tours.length === 0 ? (
        <div className="empty-state">
          <p>
            {filtered ? 'No tour on sale matches this search yet.' : `No ${category ? LABEL[category].toLowerCase() + ' ' : ''}tours are on sale right now. Please check back soon.`}
          </p>
          <p>
            Our tour desk can plan one for you. <Link href="/contact">Plan a custom trip</Link>
          </p>
        </div>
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
