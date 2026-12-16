/**
 * 0.18.0 photographic redesign (DEC-28): the site photo library. Stand-in photos ship with the release and are listed
 * with their licence and credit; staff with system.settings.configure upload site photos held without a tour; a site
 * photo is public only once the library shows it; the library refuses an unknown photo; the "Partner with us" page
 * and the shared-by line stay off by default. Runs against a real PostgreSQL database (TEST_DATABASE_URL).
 * Must never: make an uploaded photo public before the library shows it, or accept a stand-in that does not exist.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import { DEFAULT_SITE_PHOTOS, STOCK_PHOTOS, photoForPlace, photoForStyle } from '@c369/contracts';
import { createApp } from '../src/app';
import { migrate } from '../src/db/migrator';
import { IdentityService } from '../src/identity/identity.service';
import { MIGRATIONS, client, resetDb, skipNoDb, testConfig } from './helpers';

const PW = 'test-pass-1';
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a5d20000000049454e44ae426082', 'hex');

describe('0.18.0 stand-in photos and matching (no database)', () => {
  it('every stand-in in the default library exists and carries a credit and licence', () => {
    for (const p of DEFAULT_SITE_PHOTOS) {
      assert.match(p.src, /^stock:/);
      assert.ok(STOCK_PHOTOS.some((s) => `stock:${s.slug}` === p.src), p.src);
      assert.match(p.credit, /Stand-in photo: .+ on Flickr/);
      assert.match(p.licence, /^CC BY 2\.0 · https:\/\/www\.flickr\.com\//);
    }
  });
  it('a destination finds its most specific photo, and an unknown place finds none (typographic tile)', () => {
    assert.equal(photoForPlace(DEFAULT_SITE_PHOTOS, 'Munnar, Kerala')?.src, 'stock:munnar-tea');
    assert.equal(photoForPlace(DEFAULT_SITE_PHOTOS, 'Alleppey, Kerala')?.src, 'stock:kerala-sunset');
    assert.equal(photoForPlace(DEFAULT_SITE_PHOTOS, 'Ubud, Bali, Indonesia')?.src, 'stock:bali-rice');
    assert.equal(photoForPlace(DEFAULT_SITE_PHOTOS, 'Kerala backwaters and hills')?.src, 'stock:kerala-sunset');
    assert.equal(photoForPlace(DEFAULT_SITE_PHOTOS, 'Reykjavik, Iceland')?.src, 'stock:iceland-highlands');
    assert.equal(photoForPlace(DEFAULT_SITE_PHOTOS, 'Lima, Peru'), null);
    assert.equal(photoForStyle(DEFAULT_SITE_PHOTOS, 'honeymoon')?.src, 'stock:greece-caldera');
    assert.equal(photoForStyle(DEFAULT_SITE_PHOTOS, 'Cruises'), null);
  });
});

describe('0.18.0 site photo library (PostgreSQL)', { skip: skipNoDb }, () => {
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
  const upload = (cookie: string, body: Buffer, type = 'image/png') =>
    fetch(`${base}/api/admin/site-media`, { method: 'POST', headers: { 'content-type': type, 'x-file-name': encodeURIComponent('Kerala dawn.png'), ...(cookie ? { cookie } : {}) }, body });

  it('defaults: the stand-in library, the new home sections, shared-by line and partner page off', async () => {
    const site = (await client(base).call('GET', '/api/site')).body;
    assert.equal(site.site_photos.length, DEFAULT_SITE_PHOTOS.length);
    assert.deepEqual(site.home_order.slice(0, 3), ['promises', 'feelings', 'story']);
    assert.ok(!site.home_order.includes('inspiration'), 'inspiration is off by default');
    assert.equal(site.shared_by_line, false);
    assert.equal(site.partner_page, false);
    assert.equal(site.hero_film, '');
  });

  it('staff upload a site photo; it stays private until the library shows it; unknown photos are refused', async () => {
    const dev = await person('dev.photos', ['developer']);
    const desk = await person('desk.photos', ['booking_operator']);
    assert.equal((await upload('', PNG)).status, 401);
    assert.equal((await upload(desk.cookie, PNG)).status, 403, 'tour staff cannot change the site library');
    assert.equal((await upload(dev.cookie, Buffer.from('<svg/>'))).status, 415);
    const res = await upload(dev.cookie, PNG);
    assert.equal(res.status, 201);
    const photo = (await res.json()) as { id: string };
    assert.equal((await fetch(`${base}/api/media/${photo.id}`)).status, 404, 'not public before the library shows it');
    const lib = await dev.call('GET', '/api/admin/site-media');
    assert.deepEqual(lib.body.map((x: { id: string }) => x.id), [photo.id]);
    const row = await pool.query('SELECT purpose, package_id FROM media_asset WHERE id = $1', [photo.id]);
    assert.deepEqual(row.rows[0], { purpose: 'site_photo', package_id: null });

    const mine = { slot: 'hero', src: photo.id, alt: 'Dawn over the backwaters', credit: 'Photo: Connect369', licence: 'Owned', focal: '40% 60%' };
    const bad = await dev.call('PUT', '/api/admin/site-settings', { key: 'site_photos', value: [{ ...mine, src: '00000000-0000-4000-8000-000000000000' }], reason: 'test' });
    assert.equal(bad.status, 400);
    const badStock = await dev.call('PUT', '/api/admin/site-settings', { key: 'site_photos', value: [{ ...mine, src: 'stock:nowhere' }], reason: 'test' });
    assert.equal(badStock.status, 400);
    const badSlot = await dev.call('PUT', '/api/admin/site-settings', { key: 'site_photos', value: [{ ...mine, slot: 'banner' }], reason: 'test' });
    assert.equal(badSlot.status, 400);
    const ok = await dev.call('PUT', '/api/admin/site-settings', { key: 'site_photos', value: [mine, ...DEFAULT_SITE_PHOTOS], reason: 'Our own banner photo' });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const pub = await fetch(`${base}/api/media/${photo.id}`);
    assert.equal(pub.status, 200);
    assert.match(pub.headers.get('cache-control') ?? '', /public/);
    const audit = await pool.query("SELECT details FROM audit_event WHERE action = 'site.setting_changed' ORDER BY occurred_at DESC LIMIT 1");
    assert.equal(audit.rows[0].details.key, 'site_photos');
  });
});
