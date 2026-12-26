/**
 * The home page globe's places (0.26.0, DEC-36): "See trips" only where a trip is on sale, every sold place with a known
 * position and photograph on the globe once, data that points at real files, and the map pins of the places section.
 * Must never: need a server or a browser.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { stockPhoto } from '@c369/contracts';
import { FAMOUS_PLACES, KINDS } from './famous-places.ts';
import { degrees, globePlaces, pathThrough, wrapLon } from './globe.ts';
import { mapPins } from './place-map.ts';
import { matches, readFilter } from './tour-filter.ts';

const file = (p) => new URL(`../public/${p}`, import.meta.url);
const photo = () => '/photos/stock/x-1024.webp';

test('every famous place has its photograph, a credit, a valid position and known kinds', () => {
  const keys = new Set();
  for (const p of FAMOUS_PLACES) {
    assert.ok(!keys.has(p.key), p.key);
    keys.add(p.key);
    assert.ok(existsSync(file(`photos/world/${p.key}.webp`)), p.key);
    assert.ok(p.credit ?? stockPhoto(p.key), `credit of ${p.key}`);
    assert.ok(Math.abs(p.lat) < 74 && Math.abs(p.lon) <= 180, p.key);
    for (const k of p.kinds ?? []) assert.ok(KINDS.includes(k));
  }
  for (const k of KINDS) assert.ok(FAMOUS_PLACES.some((p) => p.kinds?.includes(k)), k);
});

test('only a place with a trip on sale gets search words, and the tour begins at one of them', () => {
  const sales = [{ title: 'Kyoto in the quiet months', destination: 'Kyoto, Japan' }];
  const list = globePlaces(FAMOUS_PLACES, [{ name: 'Kyoto, Japan', point: [35, 135.8] }], sales, photo);
  assert.equal(list.length, FAMOUS_PLACES.length); // Kyoto is not added a second time
  assert.ok(list.filter((p) => p.find).every((p) => p.find === 'Kyoto'));
  assert.equal(list.find((p) => p.turn === 1).find, 'Kyoto');
  assert.ok(globePlaces(FAMOUS_PLACES, [], [], photo).every((p) => p.find === ''));
});

test('a whole country or part of a word never counts as the place', () => {
  const list = globePlaces(FAMOUS_PLACES, [], [{ title: 'Goalpara weekend', destination: 'Assam, India' }], photo);
  assert.equal(list.find((p) => p.name === 'Goa').find, '');
  assert.equal(list.find((p) => p.name === 'Taj Mahal').find, '');
});

test('a sold place that is not famous is added with its own photograph, but never without a position or photograph', () => {
  const places = [{ name: 'Coorg', point: [12.4, 75.7] }, { name: 'Nowhere', point: null }];
  const sales = places.map((p) => ({ title: 'Trip', destination: p.name }));
  const added = globePlaces(FAMOUS_PLACES, places, sales, photo).slice(FAMOUS_PLACES.length);
  assert.deepEqual(added.map((p) => [p.name, p.find, p.lon, p.lat]), [['Coorg', 'Coorg', 75.7, 12.4]]);
  assert.equal(globePlaces(FAMOUS_PLACES, places, sales, () => null).length, FAMOUS_PLACES.length);
});

test('distances, the date line and the path through a kind of place', () => {
  assert.equal(wrapLon(190), -170);
  assert.equal(wrapLon(-190), 170);
  assert.ok(Math.abs(degrees({ lon: 179, lat: 0 }, { lon: -179, lat: 0 }) - 2) < 1e-6);
  const p = [{ lon: 50, lat: 0 }, { lon: 10, lat: 0 }, { lon: 30, lat: 0 }];
  assert.deepEqual(pathThrough(p, { lon: 0, lat: 0 }).map((x) => x.lon), [10, 30, 50]);
  assert.equal(p.length, 3); // the caller's list is left alone
});

test('map pins: right spot, crowded ones small, places beyond the map left to the list', () => {
  const pins = mapPins([{ n: 'a', point: [16, 84] }, { n: 'b', point: [17, 85] }, { n: 'far', point: [40, -74] }, { n: 'none', point: null }, { n: 'east', point: [35, 135] }]);
  assert.deepEqual(pins.map((p) => [p.place.n, p.size, p.side]), [['east', 'large', 'left'], ['b', 'small', 'right'], ['a', 'large', 'right']]);
  const a = pins.find((p) => p.place.n === 'a');
  assert.equal(a.left, 50);
  assert.equal(a.top, 50);
});

test('the words behind "See trips" find that trip in the tour search, whatever accents or hyphens the names carry', () => {
  for (const [destination, name] of [['Chichen Itza, Mexico', 'Chichén Itzá'], ['Mont Saint Michel, Normandy', 'Mont-Saint-Michel']]) {
    const version = { title: 'A week away', destination, summary: '', styles: [] };
    const famous = [{ ...FAMOUS_PLACES[0], key: 'x', name, area: '' }];
    const [place] = globePlaces(famous, [], [version], photo);
    assert.equal(place.find, name);
    assert.ok(matches({ version, departures: [] }, readFilter({ q: place.find })), name);
  }
});

test('the tour is the approved journey round the world; a sold place outside it joins after its nearest stop', () => {
  const approved = FAMOUS_PLACES.filter((p) => p.tour).sort((a, b) => a.tour - b.tour).map((p) => p.key);
  const tourOf = (list) => list.filter((p) => p.turn).sort((a, b) => a.turn - b.turn).map((p) => p.key);
  assert.deepEqual(tourOf(globePlaces(FAMOUS_PLACES, [], [], photo)), approved);
  const places = [{ name: 'Coorg', point: [12.4, 75.7] }];
  const got = tourOf(globePlaces(FAMOUS_PLACES, places, [{ title: 'Trip', destination: 'Coorg' }], photo));
  assert.equal(got[0], 'sale:coorg');
  assert.equal(got.at(-1), 'kerala-palms');
  const k = approved.indexOf('kerala-palms') + 1;
  assert.deepEqual(got.slice(1), [...approved.slice(k), ...approved.slice(0, k)]);
});
