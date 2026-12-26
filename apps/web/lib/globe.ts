/**
 * Which places stand on the home page globe (0.26.0, DEC-36): the famous places, joined with the tours on sale. A famous
 * place with a tour nearby or of its name gets the words that find that tour; a destination on sale that is not in the
 * famous list is added with its own photograph, so every place we sell with a known position is on the globe. The
 * automatic tour is the approved journey round the world, beginning at a place on sale.
 * Must never: say a trip is on sale where there is none, or place a destination without a known position or photograph.
 * Consumers: components/earth/EarthHome (server), components/earth/globe-scene (browser, types and movement helpers).
 */
import type { Place } from './places';
import type { FamousPlace, Kind } from './famous-places';
import { fold } from './search-text.ts';

export type GlobePlace = {
  key: string;
  name: string;
  area: string;
  lon: number;
  lat: number;
  kinds: Kind[];
  /** Photograph shown inside the open pin. */
  photo: string;
  /** Its square in public/earth/thumbs.webp, or -1 when the photograph itself is used small as well. */
  thumb: number;
  /** Words for the tour search that find a tour here, or '' when none is on sale. */
  find: string;
  /** Turn in the automatic tour, 0 = not in it. */
  turn: number;
};

const words = (s: string) => ` ${fold(s)} `;
/** True when the whole phrase stands in the text ("Goa" is not in "Goal"). */
const has = (text: string, phrase: string) => words(phrase).trim() !== '' && words(text).includes(words(phrase));

/** Longitude difference the short way round, in degrees (-180 to 180). */
export const wrapLon = (d: number) => ((((d + 540) % 360) + 360) % 360) - 180;

/** `sales` are the tours on sale as "title" and "destination"; `places` the destinations built from them (lib/places). */
export function globePlaces(famous: FamousPlace[], places: Pick<Place, 'name' | 'point'>[], sales: { title: string; destination: string }[], photoOf: (name: string) => string | null): GlobePlace[] {
  const COUNTRY_ONLY = new Set(['india', 'indonesia', 'thailand', 'japan', 'china', 'france', 'italy', 'usa', 'australia', 'brazil', 'turkey', 'egypt', 'south africa', 'united kingdom']);
  const covered = new Set<string>();
  const list: GlobePlace[] = famous.map((f, i) => {
    // The place's own name first, then the region it lies in ("Alleppey, Kerala, India"); a whole country is too loose.
    const tries = [f.name, ...f.area.split(',').map((x) => x.trim())].filter((w) => w && !COUNTRY_ONLY.has(fold(w)));
    let find = '';
    for (const w of tries) {
      // Every sale must answer the search on the tours page, which looks in the title and the destination.
      if (sales.some((s) => has(`${s.title} ${s.destination}`, w))) {
        find = w;
        break;
      }
    }
    // A destination on sale is already on the globe when a famous place that finds it stands within about 150 km of it.
    if (find) for (const p of places) if (p.point && degrees(f, { lon: p.point[1], lat: p.point[0] }) < 1.4 && sales.some((s) => s.destination.trim() === p.name && has(`${s.title} ${s.destination}`, find))) covered.add(p.name);
    return { key: f.key, name: f.name, area: f.area, lon: f.lon, lat: f.lat, kinds: f.kinds ?? [], photo: `/photos/world/${f.key}.webp`, thumb: i, find, turn: f.tour ?? 0 };
  });
  for (const p of places) {
    if (covered.has(p.name) || !p.point) continue;
    const photo = photoOf(p.name);
    if (!photo) continue;
    const [name, ...rest] = p.name.split(',').map((x) => x.trim());
    list.push({ key: `sale:${fold(name).replace(/ /g, '-')}`, name, area: rest.join(', '), lat: p.point[0], lon: p.point[1], kinds: [], photo, thumb: -1, find: name, turn: 0 });
  }
  // The approved journey round the world stays as it is. It begins at a place with a trip on sale, and a place
  // on sale by its own name, with no such stop beside it, adds one right after the nearest.
  const order = list.filter((p) => p.turn).sort((a, b) => a.turn - b.turn);
  for (const p of list) {
    if (p.turn || p.find !== p.name || order.some((q) => q.find && degrees(q, p) < 1.4)) continue;
    let near = 0;
    order.forEach((q, i) => {
      if (degrees(q, p) < degrees(order[near], p)) near = i;
    });
    order.splice(near + 1, 0, p);
  }
  const start = Math.max(0, order.findIndex((p) => p.find));
  [...order.slice(start), ...order.slice(0, start)].forEach((p, i) => {
    p.turn = i + 1;
  });
  return list;
}

/** Places of one kind in a short path: from the start, always on to the nearest one not yet visited. */
export function pathThrough<T extends { lon: number; lat: number }>(all: T[], start: { lon: number; lat: number }): T[] {
  const left = [...all];
  const out: T[] = [];
  let at = start;
  while (left.length) {
    let best = 0;
    left.forEach((p, i) => {
      if (degrees(p, at) < degrees(left[best], at)) best = i;
    });
    at = left.splice(best, 1)[0];
    out.push(at as T);
  }
  return out;
}

/** Angle between two points on the Earth, in degrees. */
export function degrees(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
  const r = Math.PI / 180;
  const c = Math.sin(a.lat * r) * Math.sin(b.lat * r) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.cos((a.lon - b.lon) * r);
  return Math.acos(Math.min(1, Math.max(-1, c))) / r;
}
