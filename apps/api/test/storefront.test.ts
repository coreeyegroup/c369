/**
 * 0.9.0 "customer-ready storefront" (DEC-19): tour photos through the storage adapter, website texts as settings,
 * and booking emails through the outbox. Runs against a real PostgreSQL database (TEST_DATABASE_URL).
 * Must never: send real email (the sender here is the sandbox or a stub), or weaken the two-person publish rule.
 */
import { SandboxSms } from '../src/notify/sms.adapter';
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import { createApp } from '../src/app';
import { DatabaseService } from '../src/db/database.service';
import { migrate } from '../src/db/migrator';
import { IdentityService } from '../src/identity/identity.service';
import type { EmailSender, OutgoingEmail } from '../src/notify/email.adapter';
import { MAX_ATTEMPTS, NotifyService } from '../src/notify/notify.service';
import { MIGRATIONS, client, resetDb, skipNoDb, testConfig } from './helpers';

const PW = 'test-pass-1';
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10);
const draft = (title: string, images: { id: string; alt: string }[] = []) => ({
  title, summary: '', category: 'domestic', destination: 'Coorg', nights: 1, itinerary: [], inclusions: [], exclusions: [],
  supplierName: 'Internal supplier', contractingModel: 'principal', priceSingle: null, priceDouble: 900_000, priceTriple: null,
  priceChildBed: null, priceChildNoBed: null, priceInfant: null, childMaxAge: 11, infantMaxAge: 1, addons: [], cancellation: [], policyText: '', images,
});
// Smallest valid files of each kind (the server reads the type from these bytes).
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a5d20000000049454e44ae426082', 'hex');
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 1), Buffer.from([0xff, 0xd9])]);

describe('0.9.0 storefront (PostgreSQL)', { skip: skipNoDb }, () => {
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

  async function person(username: string, roles: Parameters<IdentityService['createAccount']>[1], email?: string) {
    await ids.createAccount({ username, displayName: username, password: PW, ...(email ? { email } : {}) }, roles, null, {}, 'test');
    const c = client(base);
    assert.equal((await c.call('POST', '/api/auth/login', { login: username, password: PW })).status, 200);
    return c;
  }
  const upload = (cookie: string, tourId: string, body: Buffer, type = 'image/png', name = 'Coorg hills.png') =>
    fetch(`${base}/api/admin/tours/${tourId}/media`, { method: 'POST', headers: { 'content-type': type, 'x-file-name': encodeURIComponent(name), ...(cookie ? { cookie } : {}) }, body });

  async function publishedTour(code: string, desk: Awaited<ReturnType<typeof person>>, appr: Awaited<ReturnType<typeof person>>) {
    const t = await desk.call('POST', '/api/admin/tours', { code, draft: draft(`Tour ${code}`) });
    assert.equal(t.status, 201, JSON.stringify(t.body));
    await desk.call('POST', `/api/admin/tours/${t.body.id}/departures`, { startDate: inDays(40), endDate: inDays(41), seatsTotal: 20, roomsTotal: 10 });
    await desk.call('POST', `/api/admin/tours/${t.body.id}/submit`, { note: '' });
    const vid = (await desk.call('GET', `/api/admin/tours/${t.body.id}`)).body.open.id;
    assert.equal((await appr.call('POST', `/api/admin/tours/${t.body.id}/versions/${vid}/decision`, { approve: true, note: 'checked' })).status, 201);
    return t.body.id as string;
  }

  it('photos: type is read from the bytes, size is limited, and only catalogue staff upload', async () => {
    const desk = await person('desk.ph', ['booking_operator']);
    const cust = await person('cust.ph', ['customer']);
    const t = await desk.call('POST', '/api/admin/tours', { code: 'photo-tour', draft: draft('Photo tour') });
    assert.equal((await upload('', t.body.id, PNG)).status, 401);
    assert.equal((await upload(cust.cookie, t.body.id, PNG)).status, 403);
    assert.equal((await upload(desk.cookie, t.body.id, Buffer.from('<svg onload=alert(1)>'), 'image/png')).status, 415, 'not really a PNG');
    assert.equal((await upload(desk.cookie, t.body.id, Buffer.alloc(1024 * 1024 + 10, 0xff), 'image/jpeg')).status, 413);
    const ok = await upload(desk.cookie, t.body.id, PNG);
    assert.equal(ok.status, 201);
    const asset = (await ok.json()) as { id: string; contentType: string; originalName: string };
    assert.equal(asset.contentType, 'image/png');
    assert.equal(asset.originalName, 'Coorg hills.png');
    const again = (await (await upload(desk.cookie, t.body.id, PNG)).json()) as { id: string; contentType: string; originalName: string };
    assert.equal(again.id, asset.id, 'the same file is stored once');
    const asJpeg = (await (await upload(desk.cookie, t.body.id, JPEG, 'image/png')).json()) as { id: string; contentType: string; originalName: string };
    assert.equal(asJpeg.contentType, 'image/jpeg', 'the declared type is not trusted');
    const lib = await desk.call('GET', `/api/admin/tours/${t.body.id}/media`);
    assert.equal(lib.body.length, 2);
  });

  it('a photo is public only once a second person publishes a version that shows it', async () => {
    const desk = await person('desk.pub', ['booking_operator']);
    const appr = await person('appr.pub', ['independent_approver']);
    const a = await desk.call('POST', '/api/admin/tours', { code: 'photo-a', draft: draft('Photo A') });
    const b = await desk.call('POST', '/api/admin/tours', { code: 'photo-b', draft: draft('Photo B') });
    const other = (await (await upload(desk.cookie, b.body.id, JPEG)).json()) as { id: string; contentType: string; originalName: string };
    const mine = (await (await upload(desk.cookie, a.body.id, PNG)).json()) as { id: string; contentType: string; originalName: string };
    const foreign = await desk.call('PUT', `/api/admin/tours/${a.body.id}/draft`, draft('Photo A', [{ id: other.id, alt: 'Another tour' }]));
    assert.equal(foreign.status, 400, 'a version cannot show another tour’s photo');
    assert.equal((await desk.call('PUT', `/api/admin/tours/${a.body.id}/draft`, draft('Photo A', [{ id: mine.id, alt: 'x' }]))).status, 400, 'alt text required');
    const saved = await desk.call('PUT', `/api/admin/tours/${a.body.id}/draft`, draft('Photo A', [{ id: mine.id, alt: 'Coffee estate at sunrise' }]));
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.open.images, [{ id: mine.id, alt: 'Coffee estate at sunrise' }]);
    const anon = client(base);
    assert.equal((await fetch(`${base}/api/media/${mine.id}`)).status, 404, 'draft photo hidden from the public');
    const staffView = await fetch(`${base}/api/media/${mine.id}`, { headers: { cookie: appr.cookie } });
    assert.equal(staffView.status, 200, 'the reviewer sees it before publishing');
    assert.equal(staffView.headers.get('cache-control'), 'private, no-store');
    await desk.call('POST', `/api/admin/tours/${a.body.id}/submit`, { note: '' });
    const vid = (await desk.call('GET', `/api/admin/tours/${a.body.id}`)).body.open.id;
    await appr.call('POST', `/api/admin/tours/${a.body.id}/versions/${vid}/decision`, { approve: true, note: 'photos checked' });
    const pub = await fetch(`${base}/api/media/${mine.id}`);
    assert.equal(pub.status, 200);
    assert.equal(pub.headers.get('content-type'), 'image/png');
    assert.equal(pub.headers.get('x-content-type-options'), 'nosniff');
    assert.match(pub.headers.get('cache-control') ?? '', /^public/);
    assert.ok(Buffer.from(await pub.arrayBuffer()).equals(PNG));
    const etag = pub.headers.get('etag')!;
    assert.equal((await fetch(`${base}/api/media/${mine.id}`, { headers: { 'if-none-match': etag } })).status, 304);
    const tour = (await anon.call('GET', '/api/tours/photo-a')).body;
    assert.deepEqual(tour.version.images, [{ id: mine.id, alt: 'Coffee estate at sunrise' }]);
    assert.equal((await fetch(`${base}/api/media/${other.id}`)).status, 404, 'library photos that no published version shows stay hidden');
  });

  it('website texts: public to read, changed only with the settings permission and a reason, audited', async () => {
    const anon = client(base);
    const s = (await anon.call('GET', '/api/site')).body;
    assert.equal(s.brand_name, 'Connect369');
    assert.equal(s.featured_count, 6);
    const desk = await person('desk.site', ['booking_operator']);
    const dev = await person('dev.site', ['developer']);
    assert.equal((await desk.call('PUT', '/api/admin/site-settings', { key: 'tagline', value: 'x', reason: 'try' })).status, 403);
    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'contact_email', value: 'not-an-email', reason: 'contact' })).status, 400);
    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'contact_email', value: 'Desk@Example.com' })).status, 400, 'reason required');
    const ok = await dev.call('PUT', '/api/admin/site-settings', { key: 'contact_email', value: 'Desk@Example.com', reason: 'support inbox' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.contact_email, 'desk@example.com');
    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'featured_tours', value: ['photo-a', 'Bad Code!'], reason: 'feature' })).status, 400);
    assert.equal((await dev.call('PUT', '/api/admin/site-settings', { key: 'featured_tours', value: ['photo-a'], reason: 'feature' })).status, 200);
    const a = await pool.query(`SELECT reason, details FROM audit_event WHERE action = 'site.setting_changed' ORDER BY id DESC LIMIT 1`);
    assert.equal(a.rows[0].reason, 'feature');
    assert.deepEqual(a.rows[0].details.after, ['photo-a']);
  });

  it('booking emails: written with the booking change, once, sent through the sandbox, and shown to staff only', async () => {
    const desk = await person('desk.mail', ['booking_operator']);
    const appr = await person('appr.mail', ['independent_approver']);
    const notify = app.get(NotifyService);
    const tourId = await publishedTour('mail-tour', desk, appr);
    const depId = (await desk.call('GET', `/api/admin/tours/${tourId}`)).body.departures[0].id;
    const g = client(base);
    const q = await g.call('POST', '/api/quotes', { departureId: depId, adults: 2, rooms: { double: 1 } });
    const h = await g.call('POST', '/api/holds', { quoteId: q.body.id });
    const ref = h.body.booking.reference;
    const travellers = [{ fullName: 'Asha Rao', kind: 'adult' }, { fullName: 'Vikram Rao', kind: 'adult' }];
    const co = await g.call('POST', `/api/bookings/${ref}/checkout`, { token: h.body.guestToken, contactName: 'Asha Rao', contactEmail: 'asha@example.com', travellers });
    assert.equal(co.status, 200, JSON.stringify(co.body));
    assert.deepEqual(co.body.notices, [], 'the customer view never carries the message list');
    const n1 = await pool.query(`SELECT * FROM notification WHERE booking_id = $1`, [co.body.id]);
    assert.equal(n1.rows.length, 1);
    assert.equal(n1.rows[0].template, 'received');
    assert.equal(n1.rows[0].recipient, 'asha@example.com');
    assert.equal(n1.rows[0].status, 'pending');
    assert.match(n1.rows[0].body_text, new RegExp(`${ref}`));
    assert.match(n1.rows[0].body_text, /booking\/lookup\?reference=/);
    assert.equal(n1.rows[0].body_text.includes(h.body.guestToken), false, 'the guest token never goes into an email');
    assert.equal(n1.rows[0].body_text.includes('Internal supplier'), false, 'no supplier name');
    assert.equal(await notify.dispatch(), 1);
    assert.equal((await pool.query(`SELECT status FROM notification WHERE booking_id = $1`, [co.body.id])).rows[0].status, 'sandboxed');
    assert.equal(await notify.dispatch(), 0, 'nothing left to send');
    // The desk confirms: one more message; repeating the trigger never duplicates it.
    assert.equal((await desk.call('POST', `/api/admin/bookings/${co.body.id}/decision`, { action: 'confirm', reason: 'Supplier confirmed' })).status, 200);
    await app.get(DatabaseService).tx((c) => notify.enqueue(c, co.body.id, 'confirmed'));
    const staff = await desk.call('GET', `/api/admin/bookings/${co.body.id}`);
    assert.deepEqual(staff.body.notices.map((n: { template: string }) => n.template), ['received', 'confirmed']);
    assert.equal((await g.call('GET', `/api/bookings/${ref}?token=${encodeURIComponent(h.body.guestToken)}`)).body?.notices?.length ?? 0, 0);
    // Send again: only a failed or sandboxed message, only by someone who works the desk.
    const sandboxed = staff.body.notices[0];
    assert.equal((await appr.call('POST', `/api/admin/notices/${sandboxed.id}/retry`)).status, 403);
    const pending = staff.body.notices[1];
    assert.equal((await desk.call('POST', `/api/admin/notices/${pending.id}/retry`)).status, 409);
    const again = await desk.call('POST', `/api/admin/notices/${sandboxed.id}/retry`);
    assert.equal(again.status, 200);
    assert.equal(again.body.status, 'pending');
  });

  it('switching the booking option off stops booking emails; a hold that ends emails a signed-in customer', async () => {
    const desk = await person('desk.off', ['booking_operator']);
    const appr = await person('appr.off', ['independent_approver']);
    const dev = await person('dev.off', ['developer']);
    const tourId = await publishedTour('off-tour', desk, appr);
    const depId = (await desk.call('GET', `/api/admin/tours/${tourId}`)).body.departures[0].id;
    const cust = await person('cust.hold', ['customer'], 'meera@example.com');
    const q = await cust.call('POST', '/api/quotes', { departureId: depId, adults: 1, rooms: { single: 0, double: 0, triple: 0 } });
    assert.equal(q.status, 400, 'rooms must fit');
    const q2 = await cust.call('POST', '/api/quotes', { departureId: depId, adults: 2, rooms: { double: 1 } });
    const h = await cust.call('POST', '/api/holds', { quoteId: q2.body.id });
    await pool.query(`UPDATE booking SET hold_expires_at = now() - interval '1 minute' WHERE id = $1`, [h.body.booking.id]);
    await cust.call('GET', `/api/bookings/${h.body.booking.reference}`);
    const n = await pool.query(`SELECT template, recipient FROM notification WHERE booking_id = $1`, [h.body.booking.id]);
    assert.deepEqual(n.rows, [{ template: 'hold_expired', recipient: 'meera@example.com' }]);

    assert.equal((await dev.call('PUT', '/api/admin/booking-settings', { key: 'customer_emails', value: false, reason: 'pilot without email' })).status, 200);
    const g = client(base);
    const gq = await g.call('POST', '/api/quotes', { departureId: depId, adults: 2, rooms: { double: 1 } });
    const gh = await g.call('POST', '/api/holds', { quoteId: gq.body.id });
    const co = await g.call('POST', `/api/bookings/${gh.body.booking.reference}/checkout`, { token: gh.body.guestToken, contactName: 'Off Guest', contactEmail: 'off@example.com', travellers: [{ fullName: 'Off Guest', kind: 'adult' }, { fullName: 'Off Two', kind: 'adult' }] });
    assert.equal(co.status, 200);
    assert.equal((await pool.query(`SELECT count(*)::int AS n FROM notification WHERE booking_id = $1`, [co.body.id])).rows[0].n, 0);
    await dev.call('PUT', '/api/admin/booking-settings', { key: 'customer_emails', value: true, reason: 'back on' });
  });

  it('a provider failure retries with growing waits, then stays failed without the address in the error', async () => {
    const calls: OutgoingEmail[] = [];
    const failing: EmailSender = {
      name: 'smtp',
      async send(m) {
        calls.push(m);
        throw new Error(`550 mailbox ${m.to} unavailable`);
      },
    };
    const cfg = testConfig({ email: { provider: 'smtp', from: 'Connect369 <bookings@example.com>', replyTo: '', smtpUrl: 'smtp://x', pollSeconds: 3600 } });
    const svc = new NotifyService(app.get(DatabaseService), cfg, failing, new SandboxSms());
    await pool.query(`UPDATE notification SET status = 'sent' WHERE status = 'pending'`);
    const { rows } = await pool.query(
      `INSERT INTO notification (dedupe_key, channel, template, recipient, subject, body_text) VALUES ('test:fail', 'email', 'received', 'nobody@example.com', 'Hi', 'Body') RETURNING id`,
    );
    for (let i = 1; i <= MAX_ATTEMPTS; i++) {
      assert.equal(await svc.dispatch(), 1);
      const r = (await pool.query(`SELECT status, attempts, last_error, next_attempt_at > now() AS later FROM notification WHERE id = $1`, [rows[0].id])).rows[0];
      assert.equal(r.attempts, i);
      assert.equal(r.last_error.includes('nobody@example.com'), false);
      assert.equal(r.status, i < MAX_ATTEMPTS ? 'pending' : 'failed');
      assert.equal(r.later, true);
      await pool.query(`UPDATE notification SET next_attempt_at = now() WHERE id = $1`, [rows[0].id]);
    }
    assert.equal(await svc.dispatch(), 0, 'a failed message waits for a person');
    assert.equal(calls.length, MAX_ATTEMPTS);
    assert.match(calls[0].html, /<p>Body<\/p>/);
  });
});

describe('LocalDiskStore', () => {
  it('concurrent writes in the same millisecond never mix their bytes', async () => {
    const { mkdtempSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { createHash } = await import('node:crypto');
    const { LocalDiskStore, keyFor } = await import('../src/media/media.store');
    const store = new LocalDiskStore(mkdtempSync(join(tmpdir(), 'c369-store-')));
    const now = Date.now;
    Date.now = () => 1_700_000_000_000; // the same "millisecond" for every write
    try {
      // Two different files whose keys share the same two-character folder.
      const files: Buffer[] = [];
      const keys: string[] = [];
      for (let i = 0; files.length < 2; i++) {
        const b = Buffer.from(`photo-${i}`);
        const h = createHash('sha256').update(b).digest('hex');
        if (!keys.length || h.slice(0, 2) === keys[0].slice(0, 2)) {
          files.push(b);
          keys.push(keyFor(h, 'png'));
        }
      }
      await Promise.all(files.map((b, i) => store.put(keys[i], b)));
      for (let i = 0; i < 2; i++) assert.ok((await store.get(keys[i]))!.equals(files[i]));
    } finally {
      Date.now = now;
    }
  });
});
