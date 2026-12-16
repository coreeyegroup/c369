/**
 * Makes apps/web/public/globe/land-dots.json (0.19.0, DEC-29): the dots that draw the continents on the home globe.
 * Source: Natural Earth land (public domain) via the world-atlas package (ISC). Output: flat [lat*10, lon*10, ...].
 * Run once in a scratch folder (the libraries are not project dependencies):
 *   npm i world-atlas@2 topojson-client@3 d3-geo@3 && node globe-land.mjs 20000 land-dots.json
 * Must never: run in the build or on the server; the JSON is committed.
 */
import fs from 'node:fs';
import { feature } from 'topojson-client';
import { geoContains } from 'd3-geo';
const topo = JSON.parse(fs.readFileSync('node_modules/world-atlas/land-50m.json', 'utf8'));
const land = feature(topo, topo.objects.land);
const N = Number(process.argv[2] || 16000);
const out = [];
for (let i = 0; i < N; i++) {
  const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = i * Math.PI * (3 - Math.sqrt(5));
  const x = Math.cos(th) * r, z = Math.sin(th) * r;
  const lat = Math.asin(y) * 180 / Math.PI, lon = Math.atan2(x, z) * 180 / Math.PI;
  if (lat < -60) continue; // no Antarctica: keeps the globe about places people travel to
  if (geoContains(land, [lon, lat])) out.push(Math.round(lat * 10), Math.round(lon * 10));
}
fs.writeFileSync(process.argv[3], JSON.stringify(out));
console.log(out.length / 2, 'dots', fs.statSync(process.argv[3]).size, 'bytes');
