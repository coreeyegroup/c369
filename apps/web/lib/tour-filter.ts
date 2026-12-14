/**
 * Tour list search (0.11.0, DEC-21): reads the filters from the page address and tests a tour against them, so the
 * home page search box and the tour list agree. Pure functions; no network.
 * Must never: trust the address (every value is checked and bounded), or treat a sold-out or closed departure as a match.
 * Consumers: app/tours/page.tsx; tested by tour-filter.test.mjs.
 */
import type { TourPublic } from '@c369/contracts';

export type TourFilter = { q: string; month: string; travellers: number; style: string };
type Raw = { q?: string | string[]; month?: string | string[]; travellers?: string | string[]; style?: string | string[] };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export function readFilter(p: Raw): TourFilter {
  const month = one(p.month);
  return {
    q: one(p.q).trim().slice(0, 80),
    month: /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : '',
    // 0 = not asked; any number asked (1 included) needs an open departure with that many seats.
    travellers: one(p.travellers) === '' ? 0 : Math.min(Math.max(Number.parseInt(one(p.travellers), 10) || 1, 1), 100),
    style: one(p.style).trim().slice(0, 40),
  };
}

export const isFiltered = (f: TourFilter) => !!(f.q || f.month || f.travellers > 0 || f.style);

/** Every word of q in the title, destination or summary; the style ticked; an open departure that month with the seats. */
export function matches(t: TourPublic, f: TourFilter): boolean {
  if (f.q) {
    const hay = `${t.version.title} ${t.version.destination} ${t.version.summary}`.toLowerCase();
    if (!f.q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w))) return false;
  }
  if (f.style && !t.version.styles.includes(f.style)) return false;
  if (f.month || f.travellers > 0) {
    return t.departures.some((d) => d.availability === 'available' && (!f.month || d.startDate.startsWith(f.month)) && d.seatsLeft >= f.travellers);
  }
  return true;
}
