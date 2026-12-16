/**
 * Places for the globe banner (0.19.0, DEC-29): coordinates read like a map, and a place's price is the lowest
 * published "from" price of its journeys (never computed from anything else). Must never: need a server.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coordsOf, placesOf } from './places.ts';

test('coordinates read like a map, north/south and east/west', () => {
  assert.equal(coordsOf([9.49, 76.33]), '9.5° N · 76.3° E');
  assert.equal(coordsOf([-8.5, 115.26]), '8.5° S · 115.3° E');
  assert.equal(coordsOf([64.1, -21.9]), '64.1° N · 21.9° W');
  assert.equal(coordsOf(null), '');
});

test('each place counts its journeys and keeps the lowest published price', () => {
  const tour = (dest, fromPrice) => ({ code: dest + fromPrice, fromPrice, version: { destination: dest, category: 'domestic', images: [] } });
  const site = { site_photos: [] };
  const [kerala, goa] = placesOf([tour('Alleppey, Kerala', 3850000), tour('Alleppey, Kerala', 2450000), tour('Goa', 0)], site);
  assert.equal(kerala.count, 2);
  assert.equal(kerala.from, 2450000);
  assert.deepEqual(kerala.point.map(Math.round), [10, 76]); // 9.5° N, 76.3° E
  assert.equal(goa.from, null); // no published price: none shown
});
