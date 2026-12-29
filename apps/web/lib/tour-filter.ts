/**
 * Tour list search (0.11.0, DEC-21; budget, length and order 0.13.0, DEC-23): reads the filters from the page address,
 * tests a tour against them and orders the results, so the home page search box and the tour list agree and any
 * search can be shared as a link. Pure functions; no network.
 * Must never: trust the address (every value is checked and bounded), treat a sold-out or closed departure as a match,
 * or do price arithmetic beyond comparing the API's own "from" price with the budget asked.
 * 0.16.0 (DEC-26): world region (India, Asia, Europe…) read from the destination's country.
 * 0.26.0: accents and punctuation do not matter (lib/search-text).
 * Consumers: app/tours/page.tsx, components/earth/EarthHome; tested by tour-filter.test.mjs.
 */
import { regionOf, WORLD_REGIONS, type TourPublic, type TourSort, type WorldRegion } from '@c369/contracts';
import { fold } from './search-text.ts';

/** Trip lengths offered as a filter, by nights. */
export const LENGTHS = {
  short: { label: 'Up to 3 nights', min: 0, max: 3 },
  week: { label: '4 to 7 nights', min: 4, max: 7 },
  long: { label: '8 nights or more', min: 8, max: 999 },
} as const;
export type LengthKey = keyof typeof LENGTHS;

export type TourFilter = { q: string; month: string; travellers: number; style: string; budget: number; length: LengthKey | ''; sort: TourSort | ''; region: WorldRegion | '' };
type V = string | string[] | undefined;
type Raw = { q?: V; month?: V; travellers?: V; style?: V; budget?: V; length?: V; sort?: V; region?: V };

const one = (v: V) => (Array.isArray(v) ? v[0] : v) ?? '';

export function readFilter(p: Raw): TourFilter {
  const month = one(p.month);
  const budget = Number.parseInt(one(p.budget).replace(/\D/g, ''), 10);
  const length = one(p.length);
  const sort = one(p.sort);
  const region = one(p.region);
  return {
    q: one(p.q).trim().slice(0, 80),
    month: /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : '',
    // 0 = not asked; any number asked (1 included) needs an open departure with that many seats.
    travellers: one(p.travellers) === '' ? 0 : Math.min(Math.max(Number.parseInt(one(p.travellers), 10) || 1, 1), 100),
    style: one(p.style).trim().slice(0, 40),
    // Typed in whole rupees in the address; held in paise like every amount. 0 = any budget.
    budget: Number.isFinite(budget) && budget > 0 ? Math.min(budget, 1e9) * 100 : 0,
    length: length in LENGTHS ? (length as LengthKey) : '',
    sort: Object.hasOwn(ORDERS, sort) ? (sort as TourSort) : '',
    region: (WORLD_REGIONS as readonly string[]).includes(region) ? (region as WorldRegion) : '',
  };
}

/** True when any filter narrows the list (the order alone does not). */
export const isFiltered = (f: TourFilter) => !!(f.q || f.month || f.travellers > 0 || f.style || f.budget || f.length || f.region);

/** Every word of q in the title, destination or summary; the style ticked; budget and length; an open departure that month with the seats. */
export function matches(t: TourPublic, f: TourFilter): boolean {
  if (f.q) {
    const hay = fold(`${t.version.title} ${t.version.destination} ${t.version.summary}`);
    const asked = fold(f.q);
    // Only signs and no word: nothing can match.
    if (!asked || !asked.split(' ').every((w) => hay.includes(w))) return false;
  }
  if (f.style && !t.version.styles.includes(f.style)) return false;
  if (f.region && regionOf(t.version.destination, t.version.category) !== f.region) return false;
  if (f.budget && t.fromPrice > f.budget) return false;
  if (f.length) {
    const L = LENGTHS[f.length];
    if (t.version.nights < L.min || t.version.nights > L.max) return false;
  }
  if (f.month || f.travellers > 0) {
    return t.departures.some((d) => d.availability === 'available' && (!f.month || d.startDate.startsWith(f.month)) && d.seatsLeft >= f.travellers);
  }
  return true;
}

/** Tours the home page search finds as it opens (two travellers): "See trips" must never lead to an empty list. */
export const bookable = (tours: TourPublic[]) => tours.filter((t) => matches(t, readFilter({ travellers: '2' })));

const soonest = (t: TourPublic) => t.departures.find((d) => d.availability === 'available')?.startDate ?? '9999-12-31';

type Cmp = (a: TourPublic, b: TourPublic, rank: (t: TourPublic) => number) => number;
/** One comparison per order; typed against TourSort so a new order in the contracts must be added here. */
const ORDERS: Record<TourSort, Cmp> = {
  recommended: (a, b, rank) => rank(a) - rank(b) || soonest(a).localeCompare(soonest(b)),
  soonest: (a, b) => soonest(a).localeCompare(soonest(b)),
  price_low: (a, b) => a.fromPrice - b.fromPrice,
  price_high: (a, b) => b.fromPrice - a.fromPrice,
  shortest: (a, b) => a.version.nights - b.version.nights,
  longest: (a, b) => b.version.nights - a.version.nights,
};

/** Orders tours; "recommended" puts the featured tours first in staff order, then the soonest departures. Stable. */
export function sortTours(tours: TourPublic[], sort: TourSort, featured: string[] = []): TourPublic[] {
  const rank = (t: TourPublic) => {
    const i = featured.indexOf(t.code);
    return i < 0 ? featured.length : i;
  };
  return tours
    .map((t, i) => [t, i] as const)
    .sort(([a, i], [b, j]) => ORDERS[sort](a, b, rank) || i - j)
    .map(([t]) => t);
}

/** Months (YYYY-MM) with at least one open departure among these tours, in order, for the month picker. */
export function monthsOnSale(tours: TourPublic[]): string[] {
  const s = new Set<string>();
  for (const t of tours) for (const d of t.departures) if (d.availability === 'available') s.add(d.startDate.slice(0, 7));
  return [...s].sort();
}

export const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
