/**
 * Public tour list (Phase 2; search and styles 0.11.0, DEC-21; full search 0.13.0, DEC-23): published tours with
 * their lowest adult price, the operator who runs them and the next departures. Filters, all optional and combinable,
 * read from the address so a search can be shared: category, q (words), month (an open departure that month),
 * travellers (seats left), budget (top "from" price per person, rupees), length (nights), style, sort (order) and
 * region (0.16.0, DEC-26: India, Asia, Europe… from the destination's country).
 * The visitor always sees how many tours match, each active filter with a way to remove it, and a way out when
 * nothing matches. The forms are keyed on the filters, so after a chip or link changes the address they show exactly
 * what is applied (an uncontrolled select keeps its old choice otherwise). Anyone may browse and book; no account or programme is needed.
 * Must never: show drafts, internal notes or fields the API's public route leaves out.
 */
import Link from 'next/link';
import { TOUR_CATEGORIES, TOUR_SORT_LABELS, TOUR_SORTS, WORLD_REGIONS, photoForPlace, photoForStyle, rupees } from '@c369/contracts';
import { Photo } from '../../components/Photo';
import { publicTours, siteSettings } from '../../lib/session';
import { TourCard } from '../../components/TourCard';
import { AutoSubmitSelect } from '../../components/AutoSubmit';
import { LENGTHS, isFiltered, matches, monthName, monthsOnSale, readFilter, sortTours, type LengthKey } from '../../lib/tour-filter';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Journeys · Connect369' };

const LABEL = { '': 'All tours', domestic: 'India', international: 'International' } as const;
type Params = { category?: string; q?: string; month?: string; travellers?: string; style?: string; budget?: string; length?: string; sort?: string; region?: string };

export default async function Tours({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams;
  const category = (TOUR_CATEGORIES as readonly string[]).includes(p.category ?? '') ? (p.category as keyof typeof LABEL) : '';
  const f = readFilter(p);
  const [all, site] = await Promise.all([publicTours(category || undefined), siteSettings()]);
  const sort = f.sort || site.tour_sort_default;
  const tours = all ? sortTours(all.filter((t) => matches(t, f)), sort, site.featured_tours) : null;
  const months = all ? monthsOnSale(all) : [];
  const filtered = isFiltered(f);
  const state = { category, q: f.q, month: f.month, travellers: f.travellers > 0 ? String(f.travellers) : '', style: f.style, budget: f.budget ? String(f.budget / 100) : '', length: f.length, sort: f.sort, region: f.region as string };
  const keep = (over: Partial<typeof state>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...state, ...over })) if (v) u.set(k, v);
    const s = u.toString();
    return s ? `/tours?${s}` : '/tours';
  };
  type Chip = [string, Partial<typeof state>];
  const chips: Chip[] = [];
  if (f.q) chips.push([`“${f.q}”`, { q: '' }]);
  if (f.style) chips.push([f.style, { style: '' }]);
  if (f.region) chips.push([f.region, { region: '' }]);
  if (f.month) chips.push([monthName(f.month), { month: '' }]);
  if (f.travellers > 0) chips.push([`${f.travellers} ${f.travellers === 1 ? 'traveller' : 'travellers'}`, { travellers: '' }]);
  if (f.budget) chips.push([`Up to ${rupees(f.budget)}`, { budget: '' }]);
  if (f.length) chips.push([LENGTHS[f.length].label, { length: '' }]);
  // 0.18.0 (DEC-28): a photo banner for the place or style asked for, from the site photo library.
  const banner = f.style ? photoForStyle(site.site_photos, f.style) : f.region ? photoForPlace(site.site_photos, f.region) : f.q ? photoForPlace(site.site_photos, f.q) : category === 'domestic' ? photoForPlace(site.site_photos, 'India') : null;
  const budgets = site.budget_steps.includes(f.budget) || !f.budget ? site.budget_steps : [...site.budget_steps, f.budget].sort((a, b) => a - b);
  return (
    <main className="wide tours-page">
      {banner && (
        <div className="list-banner">
          <Photo photo={banner} decorative priority sizes="(max-width: 1240px) 100vw, 1200px" />
        </div>
      )}
      <nav aria-label="Breadcrumb" className="crumbs">
        <Link href="/">Home</Link> <span aria-hidden="true">/</span> {category ? <Link href="/tours">Tours</Link> : <span aria-current="page">Tours</span>}
        {category && (
          <>
            {' '}
            <span aria-hidden="true">/</span> <span aria-current="page">{LABEL[category]}</span>
          </>
        )}
      </nav>
      <h1>{f.style || f.region || (category ? `${LABEL[category]} journeys` : 'Journeys')}</h1>
      <p className="lead">Every price is per person and includes taxes.</p>
      <nav className="tabs" aria-label="Tour type">
        {(Object.keys(LABEL) as (keyof typeof LABEL)[]).map((k) => (
          <Link key={k} href={keep({ category: k })} aria-current={k === category ? 'page' : undefined}>
            {LABEL[k]}
          </Link>
        ))}
      </nav>
      <form key={JSON.stringify(state)} id="finder" className="finder" action="/tours" method="get" role="search" aria-label="Search tours">
        {category && <input type="hidden" name="category" value={category} />}
        {f.region && <input type="hidden" name="region" value={f.region} />}
        {f.style && <input type="hidden" name="style" value={f.style} />}
        <label className="where">
          <span>Where to</span>
          <input name="q" type="search" defaultValue={f.q} placeholder="Destination or tour" autoComplete="off" />
        </label>
        <label>
          <span>When</span>
          <select name="month" defaultValue={f.month}>
            <option value="">Any month</option>
            {(f.month && !months.includes(f.month) ? [...months, f.month].sort() : months).map((m) => (
              <option key={m} value={m}>
                {monthName(m)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Travellers</span>
          <select name="travellers" defaultValue={state.travellers}>
            <option value="">Any</option>
            {Array.from({ length: Math.max(10, f.travellers) }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? 'traveller' : 'travellers'}
              </option>
            ))}
          </select>
        </label>
        {budgets.length > 0 && (
          <label>
            <span>Budget per person</span>
            <select name="budget" defaultValue={state.budget}>
              <option value="">Any budget</option>
              {budgets.map((b) => (
                <option key={b} value={b / 100}>
                  Up to {rupees(b)}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          <span>Length</span>
          <select name="length" defaultValue={f.length}>
            <option value="">Any length</option>
            {(Object.keys(LENGTHS) as LengthKey[]).map((k) => (
              <option key={k} value={k}>
                {LENGTHS[k].label}
              </option>
            ))}
          </select>
        </label>
        {f.sort && <input type="hidden" name="sort" value={f.sort} />}
        <button type="submit">Search</button>
      </form>
      <nav className="tabs regions" aria-label="Region">
        {WORLD_REGIONS.map((r) => (
          <Link key={r} href={keep({ region: r === f.region ? '' : r })} aria-current={r === f.region ? 'page' : undefined}>
            {r}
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
      {tours && (
        <div className="results-bar">
          <p className="result-line" role="status">
            <strong>
              {tours.length} {tours.length === 1 ? 'tour' : 'tours'}
            </strong>
            {filtered ? ' match your search' : ' on sale'}
          </p>
          {chips.length > 0 && (
            <ul className="chips" aria-label="Active filters">
              {chips.map(([label, over]) => (
                <li key={label}>
                  <Link href={keep(over)} aria-label={`Remove filter: ${label}`}>
                    {label} <span aria-hidden="true">×</span>
                  </Link>
                </li>
              ))}
              <li>
                <Link href={category ? `/tours?category=${category}` : '/tours'} className="clear">
                  Clear search
                </Link>
              </li>
            </ul>
          )}
          <form key={`order-${JSON.stringify(state)}`} action="/tours" method="get" className="order">
            {Object.entries(state).map(([k, v]) => (k !== 'sort' && v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
            <label>
              Sort by{' '}
              <AutoSubmitSelect name="sort" defaultValue={sort}>
                {TOUR_SORTS.map((s) => (
                  <option key={s} value={s}>
                    {TOUR_SORT_LABELS[s]}
                  </option>
                ))}
              </AutoSubmitSelect>
            </label>
            <noscript>
              <button type="submit" className="small">
                Apply
              </button>
            </noscript>
          </form>
        </div>
      )}
      {tours === null ? (
        <div className="empty-state" role="alert">
          <p>Tours could not be loaded. Please try again in a minute.</p>
          <p>
            <Link href={keep({})}>Try again</Link>
            {site.contact_phone && <> · or call us on {site.contact_phone}</>}
          </p>
        </div>
      ) : tours.length === 0 ? (
        <div className="empty-state">
          <p>
            {filtered ? 'No tour on sale matches this search yet.' : `No ${category ? LABEL[category].toLowerCase() + ' ' : ''}tours are on sale right now. Please check back soon.`}
          </p>
          {chips.length > 1 && <p>Try removing a filter above, or widen the month or budget.</p>}
          <p>
            We can plan one around you. <Link href="/contact#plan">Plan a custom trip</Link>
          </p>
        </div>
      ) : (
        <ul className="cards tours">
          {tours.map((t) => (
            <li key={t.code}>
              <TourCard t={t} lowSeats={site.low_seats_alert} photos={site.site_photos} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
