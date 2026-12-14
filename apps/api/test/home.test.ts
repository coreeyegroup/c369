/**
 * 0.11.0 "home page redesign" (DEC-21): holiday styles on tour versions, the operator named to the public while the
 * Website shows operators, the three selling models (principal, agent, marketplace) and the new home page settings.
 * Runs against a real PostgreSQL database (TEST_DATABASE_URL).
 * Must never: expose internal tour fields beyond the operator name, or weaken the two-person publish rule.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import { DEFAULT_SITE_SETTINGS } from '@c369/contracts';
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

describe('0.11.0 home page redesign (PostgreSQL)', { skip: skipNoDb }, () => {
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

  it('tours carry holiday styles and a selling model; the public sees the operator only while the Website shows it', async () => {
    const desk = await person('desk.home', ['booking_operator']);
    const appr = await person('appr.home', ['independent_approver']);
    const dev = await person('dev.home', ['developer']);
    const guest = client(base);
    const site = (await guest.call('GET', '/api/site')).body;
    assert.equal(site.show_operator, true);
    assert.equal(site.default_selling_model, 'agent');
    assert.deepEqual(site.holiday_styles, DEFAULT_SITE_SETTINGS.holiday_styles);
    assert.equal(site.hero_title, DEFAULT_SITE_SETTINGS.hero_title);

    // 0.13.0 (DEC-23): booking-journey settings have defaults, are checked and audited like every other setting.
    assert.equal(site.tour_sort_default, 'recommended');
    assert.deepEqual(site.budget_steps, [1500000, 2500000, 5000000, 10000000]);
    assert.equal(site.low_seats_alert, 5);
    assert.ok(site.next_steps.length > 0);
    const put = (key: string, value: unknown) => dev.call('PUT', '/api/admin/site-settings', { key, value, reason: 'journey settings' });
    assert.equal((await put('tour_sort_default', 'cheapest')).status, 400, 'only the listed orders');
    assert.equal((await put('budget_steps', [2500000.5])).status, 400, 'money is whole paise');
    assert.equal((await put('low_seats_alert', 51)).status, 400);
    assert.equal((await put('tour_sort_default', 'price_low')).status, 200);
    assert.equal((await put('low_seats_alert', 0)).status, 200);
    const after = (await guest.call('GET', '/api/site')).body;
    assert.equal(after.tour_sort_default, 'price_low');
    assert.equal(after.low_seats_alert, 0);
    // 0.14.0 (DEC-24): effects are on by default, each can be switched off, and speed takes only the listed values.
    assert.deepEqual([site.fx_globe, site.fx_field, site.fx_reveal, site.fx_motif, site.fx_speed], [true, true, true, true, 'calm']);
    assert.equal(site.brand_meaning.length, 3);
    assert.equal((await put('fx_speed', 'fast')).status, 400);
    assert.equal((await put('fx_globe', 'yes')).status, 400, 'a switch is a true or false value');
    assert.equal((await put('brand_meaning', ['a | b', 'c | d', 'e | f', 'g | h'])).status, 400, 'three rings, three lines at most');
    assert.equal((await put('fx_globe', false)).status, 200);
    assert.equal((await guest.call('GET', '/api/site')).body.fx_globe, false);
    await put('fx_globe', true);
    await put('tour_sort_default', 'recommended');
    await put('low_seats_alert', 5);

    // Marketplace is read from 0.11.0 but saved only from the next release (rollback to 0.10.x stays safe).
    const early = await desk.call('POST', '/api/admin/tours', { code: 'home-early', draft: { ...draft('Early'), contractingModel: 'marketplace' } });
    assert.equal(early.status, 400, 'marketplace is not saved yet');
    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'default_selling_model', value: 'marketplace', reason: 'too early' })).status, 400);
    const d = { ...draft('Kerala backwaters'), supplierName: 'Backwater Trails LLP', contractingModel: 'agent', styles: ['Family holidays', 'Honeymoon', 'Family holidays'] };
    const t = await desk.call('POST', '/api/admin/tours', { code: 'home-kerala', draft: d });
    assert.equal(t.status, 201, JSON.stringify(t.body));
    await desk.call('POST', `/api/admin/tours/${t.body.id}/departures`, { startDate: istDay(40), endDate: istDay(41), seatsTotal: 20, roomsTotal: 10 });
    await desk.call('POST', `/api/admin/tours/${t.body.id}/submit`, { note: '' });
    const open = (await desk.call('GET', `/api/admin/tours/${t.body.id}`)).body.open;
    assert.deepEqual(open.styles, ['Family holidays', 'Honeymoon'], 'a style is stored once');
    assert.equal(open.contractingModel, 'agent');
    assert.equal((await appr.call('POST', `/api/admin/tours/${t.body.id}/versions/${open.id}/decision`, { approve: true, note: 'checked' })).status, 201);

    const pub = (await guest.call('GET', '/api/tours/home-kerala')).body;
    assert.equal(pub.operator, 'Backwater Trails LLP');
    assert.equal(pub.sellingModel, 'agent');
    // A marketplace row (as the next release will write) is read and shown as such.
    await pool.query(`UPDATE tour_version SET contracting_model = 'marketplace' WHERE id = $1`, [open.id]);
    assert.equal((await guest.call('GET', '/api/tours/home-kerala')).body.sellingModel, 'marketplace');
    assert.equal((await desk.call('GET', `/api/admin/tours/${t.body.id}`)).body.published.contractingModel, 'marketplace');
    assert.deepEqual(pub.version.styles, ['Family holidays', 'Honeymoon']);
    assert.equal(pub.version.supplierName, undefined, 'internal fields stay out');
    assert.equal(pub.version.contractingModel, undefined);

    const bad = await desk.call('POST', '/api/admin/tours', { code: 'home-bad', draft: { ...d, contractingModel: 'franchise' } });
    assert.equal(bad.status, 400, 'only the known selling models');
    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'default_selling_model', value: 'franchise', reason: 'not a model' })).status, 400);

    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'show_operator', value: false, reason: 'operators not ready to be named' })).status, 200);
    assert.equal((await guest.call('GET', '/api/tours/home-kerala')).body.operator, null);
    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'show_operator', value: 'yes', reason: 'wrong kind' })).status, 400);
    await dev.call('PUT', '/api/admin/site-settings', { key: 'show_operator', value: true, reason: 'back on' });

    const pts = await dev.call('PUT', '/api/admin/site-settings', { key: 'trust_points', value: [], reason: 'hide the section' });
    assert.equal(pts.status, 200);
    assert.deepEqual(pts.body.trust_points, []);
    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'hero_tour', value: 'Not A Code!', reason: 'bad' })).status, 400);
    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'hero_tour', value: 'home-kerala', reason: 'banner photo' })).status, 200);
  });
});
