/**
 * 0.10.0 "trust and legal pages" (DEC-20): versioned website pages published by a second person, legal identity
 * settings with marked placeholders, complaints with ticket, timers and emails, and tours kept off the public site.
 * Runs against a real PostgreSQL database (TEST_DATABASE_URL).
 * Must never: send real email (sandbox sender), or weaken the two-person publish rule.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import { DEFAULT_SITE_SETTINGS, placeholderKeys } from '@c369/contracts';
import { createApp } from '../src/app';
import { migrate } from '../src/db/migrator';
import { IdentityService } from '../src/identity/identity.service';
import { GrievanceService } from '../src/site/grievance.service';
import { MIGRATIONS, client, resetDb, skipNoDb, testConfig } from './helpers';

const PW = 'test-pass-1';
const istDay = (n: number) => new Date(Date.now() + n * 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10);
const draft = (title: string) => ({
  title, summary: '', category: 'domestic', destination: 'Coorg', nights: 1, itinerary: [], inclusions: [], exclusions: [],
  supplierName: 'Internal supplier', contractingModel: 'principal', priceSingle: null, priceDouble: 900_000, priceTriple: null,
  priceChildBed: null, priceChildNoBed: null, priceInfant: null, childMaxAge: 11, infantMaxAge: 1, addons: [], cancellation: [], policyText: '', images: [],
});

describe('0.10.0 trust and legal pages (PostgreSQL)', { skip: skipNoDb }, () => {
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

  it('legal identity settings start as marked placeholders that staff replace', async () => {
    const guest = client(base);
    const site = (await guest.call('GET', '/api/site')).body;
    assert.match(site.legal_name, /^\[Placeholder\]/);
    assert.equal(site.grievance_ack_hours, 48);
    assert.equal(site.grievance_resolve_days, 30);
    assert.ok(placeholderKeys(site).includes('grievance_officer_email'));
    const dev = await person('dev.trust', ['developer']);
    const r = await dev.call('PUT', '/api/admin/site-settings', { key: 'legal_name', value: 'Core Eye Travels Private Limited', reason: 'owner gave the name' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.ok(!placeholderKeys(r.body).includes('legal_name'));
    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'grievance_ack_hours', value: 0, reason: 'too fast' })).status, 400);
    await dev.call('PUT', '/api/admin/site-settings', { key: 'legal_name', value: DEFAULT_SITE_SETTINGS.legal_name, reason: 'back to the placeholder' });
  });

  it('pages: standard text first; a draft is invisible; only a different person publishes; effective dates hold', async () => {
    const guest = client(base);
    const std = await guest.call('GET', '/api/site/pages/terms');
    assert.equal(std.status, 200);
    assert.equal(std.body.versionNo, 0);
    assert.match(std.body.body, /\[Placeholder\]/);
    assert.equal((await guest.call('GET', '/api/site/pages/not-a-page')).status, 404);

    const editor = await person('admin.pages', ['admin']);
    const owner = await person('owner.pages', ['owner']);
    const cust = await person('cust.pages', ['customer']);
    const body = { title: 'Terms of use', body: 'These are the agreed terms of use of this website.', effectiveDate: istDay(0) };
    assert.equal((await guest.call('PUT', '/api/admin/pages/terms/draft', body)).status, 401);
    assert.equal((await cust.call('PUT', '/api/admin/pages/terms/draft', body)).status, 403);
    assert.equal((await owner.call('PUT', '/api/admin/pages/terms/draft', body)).status, 403, 'the publisher does not draft');
    const d = await editor.call('PUT', '/api/admin/pages/terms/draft', body);
    assert.equal(d.status, 200, JSON.stringify(d.body));
    assert.equal((await guest.call('GET', '/api/site/pages/terms')).body.versionNo, 0, 'a draft is not public');

    // The editor may hold both permissions (a Developer) and still cannot publish their own version.
    const dev = await person('dev.pages', ['developer']);
    await dev.call('PUT', '/api/admin/pages/terms/draft', { ...body, body: 'These are the agreed terms of use of this website, version one.' });
    assert.equal((await dev.call('POST', '/api/admin/pages/terms/submit', { note: 'ready' })).status, 201);
    const vid = (await dev.call('GET', '/api/admin/pages')).body.find((p: { slug: string }) => p.slug === 'terms').versions[0].id;
    assert.equal((await dev.call('POST', `/api/admin/pages/terms/versions/${vid}/decision`, { approve: true })).status, 403);
    assert.equal((await editor.call('POST', `/api/admin/pages/terms/versions/${vid}/decision`, { approve: true })).status, 403, 'needs site.pages.publish');
    assert.equal((await editor.call('PUT', '/api/admin/pages/terms/draft', body)).status, 409, 'a submitted version is locked');
    const pub = await owner.call('POST', `/api/admin/pages/terms/versions/${vid}/decision`, { approve: true, note: 'checked with counsel' });
    assert.equal(pub.status, 201, JSON.stringify(pub.body));
    const live = (await guest.call('GET', '/api/site/pages/terms')).body;
    assert.equal(live.versionNo, 1);
    assert.match(live.body, /version one/);

    // A later version with a future effective date waits; a returned version never shows.
    await editor.call('PUT', '/api/admin/pages/terms/draft', { ...body, body: 'Terms that start next week.', effectiveDate: istDay(7) });
    await editor.call('POST', '/api/admin/pages/terms/submit', { note: '' });
    let page = (await owner.call('GET', '/api/admin/pages')).body.find((p: { slug: string }) => p.slug === 'terms');
    await owner.call('POST', `/api/admin/pages/terms/versions/${page.versions[0].id}/decision`, { approve: true });
    assert.equal((await guest.call('GET', '/api/site/pages/terms')).body.versionNo, 1, 'not effective yet');
    await editor.call('PUT', '/api/admin/pages/terms/draft', { ...body, body: 'A version the reviewer sends back.' });
    await editor.call('POST', '/api/admin/pages/terms/submit', { note: '' });
    page = (await owner.call('GET', '/api/admin/pages')).body.find((p: { slug: string }) => p.slug === 'terms');
    assert.equal((await owner.call('POST', `/api/admin/pages/terms/versions/${page.versions[0].id}/decision`, { approve: false, note: 'wrong wording' })).status, 201);
    page = (await owner.call('GET', '/api/admin/pages')).body.find((p: { slug: string }) => p.slug === 'terms');
    assert.deepEqual(page.versions.map((v: { status: string }) => v.status), ['returned', 'published', 'published']);
    assert.equal(page.live.versionNo, 1);
    const audit = await pool.query(`SELECT action FROM audit_event WHERE entity_type = 'site_page' ORDER BY id`);
    assert.ok(audit.rows.some((r) => r.action === 'site.page_published') && audit.rows.some((r) => r.action === 'site.page_returned'));
  });

  it('complaints: ticket at once, email, lookup needs the same email, staff acknowledge and resolve with timers', async () => {
    const guest = client(base);
    const bad = await guest.call('POST', '/api/grievances', { name: 'A', email: 'nope', category: 'booking', message: 'short' });
    assert.equal(bad.status, 400);
    const c = await guest.call('POST', '/api/grievances', { name: 'Asha Rao', email: 'Asha@Example.com', phone: '+91 90000 00000', category: 'booking', bookingReference: 'c369-abc', message: 'My booking was not confirmed for three days.' });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    const t = c.body.ticket as string;
    assert.match(t, /^G-[A-HJ-NP-Z2-9]{7}$/);
    assert.equal(c.body.status, 'received');
    const hours = (Date.parse(c.body.ackDueAt) - Date.parse(c.body.createdAt)) / 3_600_000;
    assert.ok(Math.abs(hours - 48) < 0.01, `ack due after 48 hours, got ${hours}`);
    const mail = await pool.query(`SELECT n.recipient, n.subject, n.body_text, n.booking_id FROM notification n JOIN grievance g ON g.id = n.grievance_id WHERE g.ticket = $1`, [t]);
    assert.equal(mail.rowCount, 1);
    assert.equal(mail.rows[0].recipient, 'asha@example.com');
    assert.equal(mail.rows[0].booking_id, null);
    assert.ok(mail.rows[0].subject.includes(t) && mail.rows[0].body_text.includes(`/grievance/track?ticket=${t}`));

    assert.equal((await guest.call('POST', '/api/grievances/lookup', { ticket: t, email: 'other@example.com' })).status, 404);
    assert.equal((await guest.call('POST', '/api/grievances/lookup', { ticket: 'G-XXXXXXX', email: 'asha@example.com' })).status, 404);
    const mine = await guest.call('POST', '/api/grievances/lookup', { ticket: t.toLowerCase(), email: 'asha@example.com' });
    assert.equal(mine.status, 200);
    assert.equal(mine.body.updates.length, 1);
    assert.equal(mine.body.message, undefined, 'the tracking page does not repeat the message or contact details');

    const support = await person('support.g', ['support']);
    const cust = await person('cust.g', ['customer']);
    assert.equal((await cust.call('GET', '/api/admin/grievances')).status, 403);
    const q = await support.call('GET', '/api/admin/grievances');
    const row = q.body.find((g: { ticket: string }) => g.ticket === t);
    assert.equal(row.ackOverdue, false);
    assert.equal(row.message, 'My booking was not confirmed for three days.');

    // A complaint filed 49 hours ago and not acknowledged is overdue.
    await pool.query(`UPDATE grievance SET created_at = now() - interval '49 hours', ack_due_at = now() - interval '1 hour' WHERE ticket = $1`, [t]);
    assert.equal((await support.call('GET', '/api/admin/grievances')).body.find((g: { ticket: string }) => g.ticket === t).ackOverdue, true);

    assert.equal((await support.call('POST', `/api/admin/grievances/${row.id}/acknowledge`, { note: '' })).status, 400, 'a note is required');
    const ack = await support.call('POST', `/api/admin/grievances/${row.id}/acknowledge`, { note: 'We are checking with the tour operator.' });
    assert.equal(ack.status, 201, JSON.stringify(ack.body));
    assert.equal(ack.body.status, 'acknowledged');
    assert.equal(ack.body.ackOverdue, false);
    assert.equal((await support.call('POST', `/api/admin/grievances/${row.id}/acknowledge`, { note: 'again' })).status, 409);
    const res = await support.call('POST', `/api/admin/grievances/${row.id}/resolve`, { note: 'Confirmed and apologised; the seats are yours.' });
    assert.equal(res.status, 201);
    assert.equal((await support.call('POST', `/api/admin/grievances/${row.id}/resolve`, { note: 'again' })).status, 409);
    const end = (await guest.call('POST', '/api/grievances/lookup', { ticket: t, email: 'asha@example.com' })).body;
    assert.equal(end.status, 'resolved');
    assert.deepEqual(end.updates.map((u: { status: string }) => u.status), ['received', 'acknowledged', 'resolved']);
    const sent = await pool.query(`SELECT template FROM notification n JOIN grievance g ON g.id = n.grievance_id WHERE g.ticket = $1 ORDER BY n.created_at`, [t]);
    assert.deepEqual(sent.rows.map((r) => r.template), ['grievance_received', 'grievance_acknowledged', 'grievance_resolved']);
  });

  it('complaints follow the cases.* scope: an own, region or branch grant sees and changes none (fails closed)', async () => {
    const g = app.get(GrievanceService);
    const id = (await pool.query('SELECT id FROM grievance LIMIT 1')).rows[0].id;
    const meta = { requestId: 'scope-test' } as never;
    for (const sc of ['own', 'region:South', 'branch:Mysuru']) {
      const narrow = { id: '00000000-0000-4000-8000-000000000003', scopes: { 'cases.read': [sc], 'cases.update': [sc], 'cases.close': [sc] } } as never;
      assert.equal((await g.list(narrow)).length, 0, `${sc} lists nothing`);
      await assert.rejects(g.acknowledge(narrow, id, 'out of scope', meta), /not found/i);
      await assert.rejects(g.resolve(narrow, id, 'out of scope', meta), /not found/i);
    }
    const readOnlyAll = { id: '00000000-0000-4000-8000-000000000004', scopes: { 'cases.read': ['all'], 'cases.close': ['own'] } } as never;
    assert.ok((await g.list(readOnlyAll)).length > 0, 'an all grant lists them');
    await assert.rejects(g.resolve(readOnlyAll, id, 'own close only', meta), /not found/i);
  });

  it('hidden tours leave the list, the tour page and booking; staff still see them', async () => {
    const desk = await person('desk.hide', ['booking_operator']);
    const appr = await person('appr.hide', ['independent_approver']);
    const dev = await person('dev.hide', ['developer']);
    const t = await desk.call('POST', '/api/admin/tours', { code: 'e2e-hidden', draft: draft('Test tour') });
    const dep = await desk.call('POST', `/api/admin/tours/${t.body.id}/departures`, { startDate: istDay(40), endDate: istDay(41), seatsTotal: 20, roomsTotal: 10 });
    assert.equal(dep.status, 201, JSON.stringify(dep.body));
    assert.equal(t.status, 201, JSON.stringify(t.body));
    await desk.call('POST', `/api/admin/tours/${t.body.id}/submit`, { note: '' });
    const vid = (await desk.call('GET', `/api/admin/tours/${t.body.id}`)).body.open.id;
    const pubd = await appr.call('POST', `/api/admin/tours/${t.body.id}/versions/${vid}/decision`, { approve: true, note: 'checked' });
    assert.equal(pubd.status, 201, JSON.stringify(pubd.body));
    const guest = client(base);
    const on = await guest.call('GET', '/api/tours/e2e-hidden');
    assert.equal(on.status, 200);
    const departureId = on.body.departures[0].id;
    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'hidden_tours', value: ['e2e-hidden'], reason: 'test tour' })).status, 200);
    assert.equal((await guest.call('GET', '/api/tours/e2e-hidden')).status, 404);
    assert.ok(!(await guest.call('GET', '/api/tours')).body.some((x: { code: string }) => x.code === 'e2e-hidden'));
    assert.equal((await guest.call('POST', '/api/quotes', { departureId, adults: 2, childrenBed: 0, childrenNoBed: 0, infants: 0, rooms: { single: 0, double: 1, triple: 0 }, addons: [] })).status, 410);
    assert.equal((await desk.call('GET', `/api/admin/tours/${t.body.id}`)).status, 200);
  });
});
