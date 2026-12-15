/**
 * 0.15.0 "noir and gold redesign with Private Travel & Experiences" (DEC-25): the new Website settings with their
 * defaults, and the private consultation enquiry from the public form to the staff desk.
 * Runs against a real PostgreSQL database (TEST_DATABASE_URL).
 * Must never: send real email, or let the public read an enquiry back.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import { DEFAULT_SITE_SETTINGS, iconLine, regionOf } from '@c369/contracts';
import { createApp } from '../src/app';
import { migrate } from '../src/db/migrator';
import { IdentityService } from '../src/identity/identity.service';
import { MIGRATIONS, client, resetDb, skipNoDb, testConfig } from './helpers';

const PW = 'test-pass-1';
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a5d20000000049454e44ae426082', 'hex');
const draft = (title: string) => ({
  title, summary: '', category: 'domestic', destination: 'Coorg', nights: 1, itinerary: [], inclusions: [], exclusions: [],
  supplierName: 'Internal supplier', contractingModel: 'principal', priceSingle: null, priceDouble: 900_000, priceTriple: null,
  priceChildBed: null, priceChildNoBed: null, priceInfant: null, childMaxAge: 11, infantMaxAge: 1, addons: [], cancellation: [], policyText: '', images: [],
});
const good = {
  name: 'R. Menon', email: 'R.Menon@Example.com', phone: '+91 90000 00000', contactWay: 'whatsapp', interest: 'Private stays and retreats',
  destinations: 'Kabini, Coorg', timing: 'February', travellers: 4, message: 'A quiet family retreat with a private naturalist.', consent: true,
};

describe('0.15.0 private travel and theme (PostgreSQL)', { skip: skipNoDb }, () => {
  let app: INestApplication;
  let base: string;
  let pool: Pool;
  let ids: IdentityService;

  before(async () => {
    pool = await resetDb();
    await migrate(pool, MIGRATIONS);
    app = await createApp(testConfig());
    app.useLogger(false);
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
    ids = app.get(IdentityService);
  });
  after(async () => {
    await app.close();
    await pool.end();
  });

  async function person(username: string, roles: Parameters<IdentityService['createAccount']>[1]) {
    await ids.createAccount({ username, displayName: username, password: PW }, roles, null, {}, 'test');
    const c = client(base);
    assert.equal((await c.call('POST', '/api/auth/login', { login: username, password: PW })).status, 200);
    return c;
  }

  it('starts in the noir theme with the private travel texts, and staff can switch each part', async () => {
    const site = (await client(base).call('GET', '/api/site')).body;
    assert.equal(site.site_theme, 'noir');
    assert.equal(site.fx_arcs, true);
    assert.equal(site.private_enabled, true);
    // 0.17.0 (DEC-27): the texts speak to travellers (what we arrange, one planner) instead of a memorandum.
    assert.equal(site.private_capabilities.length, 8);
    assert.deepEqual(site.private_values.map((v: string) => iconLine(v).text), ['Discreet', 'Made for you', 'Every detail checked', 'One person, start to finish']);
    assert.match(site.private_disclaimer, /licensed partners/);
    assert.deepEqual(iconLine('plane | Private air and sea travel'), { icon: 'plane', text: 'Private air and sea travel' });
    assert.deepEqual(iconLine('Something | with a bar'), { icon: null, text: 'Something | with a bar' });
    const dev = await person('dev.private', ['developer']);
    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'site_theme', value: 'ivory', reason: 'light for a campaign' })).status, 200);
    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'site_theme', value: 'pink', reason: 'not a theme' })).status, 400);
    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'private_photo', value: 'not-an-id', reason: 'bad id' })).status, 400);
    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'private_enabled', value: false, reason: 'pause the service' })).status, 200);
    const after = (await client(base).call('GET', '/api/site')).body;
    assert.equal(after.site_theme, 'ivory');
    assert.equal(after.private_enabled, false);
    assert.equal(DEFAULT_SITE_SETTINGS.site_theme, 'noir');
  });

  it('0.16.0 (DEC-26): follows the device by default; colour mode and the older home sections are settings', async () => {
    const site = (await client(base).call('GET', '/api/site')).body;
    assert.equal(site.color_mode, 'system');
    assert.equal(site.mode_toggle, true);
    assert.equal(site.home_regions, true);
    assert.deepEqual([site.home_meaning, site.home_roles, site.home_how], [false, false, false]);
    assert.equal(site.hero_title, 'The world, connected.');
    const dev = await person('dev.modes', ['developer']);
    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'color_mode', value: 'dark', reason: 'evening campaign' })).status, 200);
    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'color_mode', value: 'noir', reason: 'not a mode' })).status, 400);
    assert.equal((await client(base).call('GET', '/api/site')).body.color_mode, 'dark');
    await dev.call('PUT', '/api/admin/site-settings', { key: 'color_mode', value: 'system', reason: 'back to the device' });
  });

  it('0.16.0: regions come from the destination country; a domestic tour is India', () => {
    assert.equal(regionOf('Bali, Indonesia', 'international'), 'Asia');
    assert.equal(regionOf('Dubai, UAE', 'international'), 'Middle East');
    assert.equal(regionOf('Zermatt, Switzerland'), 'Europe');
    assert.equal(regionOf('Alleppey, Kerala', 'domestic'), 'India');
    assert.equal(regionOf('Somewhere, Atlantis', 'international'), null);
  });

  it('takes a private consultation request, answers with a reference only, and the staff desk works it', async () => {
    const guest = client(base);
    assert.equal((await guest.call('POST', '/api/enquiries', { ...good, consent: false })).status, 400, 'consent is required');
    assert.equal((await guest.call('POST', '/api/enquiries', { ...good, message: 'short' })).status, 400);
    const sent = await guest.call('POST', '/api/enquiries', good);
    assert.equal(sent.status, 201);
    assert.deepEqual(Object.keys(sent.body), ['reference'], 'the public sees only its reference');
    assert.match(sent.body.reference, /^P-[A-HJ-NP-Z2-9]{7}$/);

    const robot = await guest.call('POST', '/api/enquiries', { ...good, website: 'http://spam.example' });
    assert.equal(robot.status, 201);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM enquiry')).rows[0].n, 1, 'robots are answered but not stored');

    assert.equal((await guest.call('GET', '/api/admin/enquiries')).status, 401);
    const cust = await person('cust.private', ['customer']);
    assert.equal((await cust.call('GET', '/api/admin/enquiries')).status, 403);
    const support = await person('support.private', ['support']);
    const q = await support.call('GET', '/api/admin/enquiries');
    assert.equal(q.status, 200);
    const row = q.body[0];
    assert.equal(row.reference, sent.body.reference);
    assert.equal(row.email, 'r.menon@example.com');
    assert.equal(row.status, 'new');
    assert.equal(row.travellers, 4);
    assert.equal(row.events.length, 1);

    assert.equal((await support.call('POST', `/api/admin/enquiries/${row.id}/status`, { status: 'in_progress', note: '' })).status, 400, 'a note is required');
    const picked = await support.call('POST', `/api/admin/enquiries/${row.id}/status`, { status: 'in_progress', note: 'Called on WhatsApp; sending options.' });
    assert.equal(picked.status, 201);
    assert.equal(picked.body.status, 'in_progress');
    assert.equal(picked.body.events.at(-1).by, 'support.private');
    assert.equal((await support.call('POST', `/api/admin/enquiries/${row.id}/status`, { status: 'new', note: 'back to new' })).status, 409);
    const closed = await support.call('POST', `/api/admin/enquiries/${row.id}/status`, { status: 'closed', note: 'Arranged; handed to the operator.' });
    assert.equal(closed.body.status, 'closed');
    assert.equal((await support.call('GET', '/api/admin/enquiries?status=new')).body.length, 0);
    const trail = await pool.query(`SELECT action FROM audit_event WHERE entity_type = 'enquiry' ORDER BY id`);
    assert.deepEqual(trail.rows.map((r) => r.action), ['enquiry.received', 'enquiry.in_progress', 'enquiry.closed']);
    const auditor = await person('auditor.private', ['auditor']);
    assert.equal((await auditor.call('GET', '/api/admin/enquiries')).body.length, 1, 'auditors can read');
    assert.equal((await auditor.call('POST', `/api/admin/enquiries/${row.id}/status`, { status: 'in_progress', note: 'reopen' })).status, 403);
  });

  it('a library photo chosen as the private banner becomes public; an unknown id is refused', async () => {
    const desk = await person('desk.private', ['booking_operator']);
    const dev = await person('dev.photo', ['developer']);
    const t = await desk.call('POST', '/api/admin/tours', { code: 'private-photo', draft: draft('Draft tour') });
    assert.equal(t.status, 201);
    const up = await fetch(`${base}/api/admin/tours/${t.body.id}/media`, { method: 'POST', headers: { 'content-type': 'image/png', 'x-file-name': 'lounge.png', cookie: desk.cookie }, body: PNG });
    assert.equal(up.status, 201);
    const id = ((await up.json()) as { id: string }).id;
    assert.equal((await fetch(`${base}/api/media/${id}`)).status, 404, 'not public before it is chosen');
    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'private_photo', value: '00000000-0000-4000-8000-000000000000', reason: 'no such photo' })).status, 400);
    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'private_photo', value: id, reason: 'lounge for private travel' })).status, 200);
    assert.equal((await fetch(`${base}/api/media/${id}`)).status, 200, 'public once chosen as the banner');
    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'private_photo', value: '', reason: 'back to the drawn backdrop' })).status, 200);
    assert.equal((await fetch(`${base}/api/media/${id}`)).status, 404, 'private again once unchosen');
  });

  it('a status change answers with the enquiry itself, however long the queue is', async () => {
    const support = await person('support.queue', ['support']);
    for (let i = 0; i < 3; i++) assert.equal((await client(base).call('POST', '/api/enquiries', { ...good, name: `Visitor ${i}` })).status, 201);
    const { rows } = await pool.query(`SELECT id FROM enquiry WHERE name = 'Visitor 0'`);
    // Push it far down the list: many newer open enquiries would sort ahead of a closed one.
    await pool.query(`INSERT INTO enquiry (reference, name, email, message, consent_at) SELECT 'P-Q' || lpad(g::text, 6, '0'), 'Bulk', 'b@example.com', 'bulk enquiry text', now() FROM generate_series(1, 520) g`);
    const moved = await support.call('POST', `/api/admin/enquiries/${rows[0].id}/status`, { status: 'closed', note: 'Declined politely.' });
    assert.equal(moved.status, 201);
    assert.equal(moved.body.id, rows[0].id);
    assert.equal(moved.body.status, 'closed');
  });
});
