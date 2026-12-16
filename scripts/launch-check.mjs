#!/usr/bin/env node
/**
 * Launch check (0.17.0, DEC-27): before the public launch, lists what a traveller would still see unfinished:
 * placeholder company, officer and legal texts, missing ways to reach us, reviews or search engines still off,
 * and any public page that still shows "[Placeholder]", an example.com address or staff wording ("tour desk").
 * 0.18.0 (DEC-28): also counts stand-in photos still shown and journeys on sale that have no photograph.
 * Usage: npm run launch:check [-- https://your-site]   (default: PUBLIC_URL from .env, else http://127.0.0.1:3100)
 * Exit code 0 = ready; 1 = something to fix (each item printed with where to fix it).
 * Must never: change anything (read only), or print personal data.
 */
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { photoReport } from './lib/photo-check.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
if (existsSync(join(root, '.env'))) process.loadEnvFile(join(root, '.env'));
const base = (process.argv[2] || process.env.PUBLIC_URL || 'http://127.0.0.1:3100').replace(/\/+$/, '');

const PAGES = ['/', '/tours', '/destinations', '/contact', '/grievance', '/private', '/about', '/how-it-works', '/help', '/terms', '/booking-conditions', '/cancellation-refund', '/privacy', '/direct-selling', '/accessibility'];
const LEGAL = ['terms', 'booking-conditions', 'cancellation-refund', 'privacy', 'direct-selling'];
const BAD = [
  [/\[Placeholder\]/i, 'a [Placeholder] text'],
  [/placeholder@example\.com|@example\.(com|test)/i, 'an example.com address'],
  [/tour desk/i, 'the staff words "tour desk"'],
];

const problems = [];
const note = (what, where) => problems.push(`- ${what}\n    fix: ${where}`);

async function get(path, json = false) {
  const r = await fetch(`${base}${path}`, { redirect: 'follow', signal: AbortSignal.timeout(15000) });
  return { status: r.status, body: json ? await r.json().catch(() => null) : await r.text() };
}

try {
  const site = (await get('/api/site', true)).body;
  if (!site) throw new Error(`No answer from ${base}/api/site`);
  const ph = (v) => typeof v === 'string' && (v.includes('[Placeholder]') || /@example\.(com|test)$/i.test(v));
  for (const k of ['legal_name', 'registered_office', 'registration_numbers', 'grievance_officer_name', 'grievance_officer_designation', 'grievance_officer_email', 'grievance_officer_phone', 'nodal_officer_name', 'nodal_officer_designation', 'nodal_officer_email', 'nodal_officer_phone'])
    if (ph(site[k]) || !site[k]) note(`Website setting "${k}" is not filled in`, 'Staff sign-in → Website → company and officers');
  if (!site.contact_phone && !site.contact_whatsapp) note('No phone or WhatsApp number for travellers', 'Website → Contact phone / WhatsApp number');
  if (!site.contact_email) note('No contact email for travellers', 'Website → Contact email');
  if (!site.reply_promise) note('No reply time shown to travellers', 'Website → When we reply');
  if (!site.memberships?.length) note('No memberships or approvals shown (IATO, TAAI, Ministry of Tourism…)', 'Website → Memberships, licences and approvals');
  if (!site.team?.length) note('No team shown on About', 'Website → About page: the people who look after travellers');
  if (!site.reviews_enabled) note('Reviews are switched off', 'Website → Reviews');
  if (!site.search_indexing) note('Search engines are kept out (fine until launch day)', 'Website → Let search engines list the site');
  let photoForPlace = null;
  try {
    photoForPlace = createRequire(import.meta.url)(join(root, 'packages/contracts/dist/index.js')).photoForPlace;
  } catch {
    // contracts not built here: count stand-ins on the fixed slots only
  }
  const tours = (await get('/api/tours', true)).body ?? [];
  const photos = photoReport(site, Array.isArray(tours) ? tours : [], photoForPlace);
  if (photos.standIns) note(`${photos.standIns} stand-in photo${photos.standIns === 1 ? ' is' : 's are'} still shown (licensed, credited; replace with your own before launch)`, 'Website → Photo library: upload your own photo and pick it for each place');
  for (const t of photos.withoutPhoto) note(`Journey "${t}" has no photograph (shows a lettered tile)`, 'Tours → add a cover photo, or Website → Photo library: add a photo for that place');
  for (const slug of LEGAL) {
    const p = (await get(`/api/site/pages/${slug}`, true)).body;
    if (!p || p.versionNo === 0 || String(p.body ?? '').includes('[Placeholder]')) note(`Legal page "${slug}" still has the draft text (counsel to approve)`, 'Website pages → draft, then a second person publishes');
  }
  for (const path of PAGES) {
    const { status, body } = await get(path);
    if (status >= 400) {
      if (!(path === '/private' && status === 404)) note(`${path} answers ${status}`, 'check the server logs');
      continue;
    }
    const text = body.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ');
    for (const [re, what] of BAD) if (re.test(text)) note(`${path} shows ${what}`, 'the matching Website setting or page');
  }
} catch (e) {
  console.error(`launch:check could not read ${base}: ${e.message}`);
  process.exit(2);
}

if (problems.length) {
  console.log(`Launch check for ${base}: ${problems.length} thing${problems.length === 1 ? '' : 's'} to finish\n${problems.join('\n')}`);
  process.exit(1);
}
console.log(`Launch check for ${base}: OK, nothing unfinished found.`);
