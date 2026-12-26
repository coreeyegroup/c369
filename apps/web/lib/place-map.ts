/**
 * Where the destinations on sale stand on the packaged map picture (0.26.0, DEC-36). public/earth/map.webp shows longitude
 * 22 to 146 east and latitude 57 north to 25 south, plain (equirectangular). A place beyond it, or without a known position,
 * gets no pin and stays in the list. Where places crowd, the first keeps the large pin and its neighbours get small ones.
 * Must never: guess a position. Consumers: components/earth/EarthHome.
 */
import type { Place } from './places';

export const MAP_AREA = { west: 22, east: 146, north: 57, south: -25 };
export type MapPin<T> = { place: T; left: number; top: number; size: 'large' | 'small'; side: 'left' | 'right' };

export function mapPins<T extends Pick<Place, 'point'>>(places: T[]): MapPin<T>[] {
  const { west, east, north, south } = MAP_AREA;
  const inside = places.filter((p): p is T & { point: [number, number] } => !!p.point && p.point[1] > west && p.point[1] < east && p.point[0] < north - 8 && p.point[0] > south);
  const large: (T & { point: [number, number] })[] = [];
  // A large pin is about 9 degrees wide and high.
  for (const p of inside) if (!large.some((q) => Math.abs(q.point[1] - p.point[1]) < 9 && Math.abs(q.point[0] - p.point[0]) < 7)) large.push(p);
  return inside
    .map((p): MapPin<T> => {
      const [lat, lon] = p.point;
      // The label stands to the right unless the map ends there or another large pin does.
      const blocked = lon > 128 || large.some((q) => q !== p && q.point[1] > lon && q.point[1] - lon < 22 && Math.abs(q.point[0] - lat) < 7);
      return { place: p, left: ((lon - west) / (east - west)) * 100, top: ((north - lat) / (north - south)) * 100, size: large.includes(p) ? 'large' : 'small', side: blocked ? 'left' : 'right' };
    })
    .sort((a, b) => a.top - b.top);
}
