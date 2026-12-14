/**
 * 0.9.0 storefront in a real browser (DEC-19): staff upload and describe a tour photo, a second person publishes it,
 * the home page and the tour page show it with its alt text, the Owner changes a website text, and the booking desk
 * lists the email sent to the customer (sandbox: written, not sent).
 * Must never: send real email (the API under test runs with EMAIL_PROVIDER=sandbox, the default).
 */
import { execFileSync } from 'node:child_process';
import { deflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';

const base = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3100';
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10);

async function staff(login: string, role: string) {
  const out = execFileSync(process.execPath, ['apps/api/dist/cli/users.js', 'create', login, login, role], { encoding: 'utf8' });
  const temporary = out.match(/Temporary password \(shown once\): (\S{20})\s*$/m)![1];
  const res = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login, password: temporary }) });
  const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const password = `pw-${Date.now()}-sf`;
  const changed = await fetch(`${base}/api/auth/password`, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ currentPassword: temporary, newPassword: password }) });
  expect(changed.ok).toBeTruthy();
  return { login, password, cookie: changed.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') || cookie };
}
async function call(who: { cookie: string }, method: string, path: string, body?: unknown) {
  const r = await fetch(`${base}${path}`, { method, headers: { 'content-type': 'application/json', cookie: who.cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
}
async function signIn(page: Page, who: { login: string; password: string }) {
  await page.goto('/admin/sign-in');
  await page.getByLabel('Member ID, mobile, email or user ID').fill(who.login);
  await page.getByLabel('Password', { exact: true }).fill(who.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}
/** A small valid PNG (solid colour), enough for the server's type check and the browser to draw it. */
function png(w = 32, h = 20): Buffer {
  const raw = Buffer.alloc((w * 3 + 1) * h, 0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([30, 120 + y, 200], y * (w * 3 + 1) + 1 + x * 3);
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const chunk = (type: string, data: Buffer) => {
    const td = Buffer.concat([Buffer.from(type), data]);
    let crc = 0xffffffff;
    for (const b of td) crc = crcTable[(crc ^ b) & 255] ^ (crc >>> 8);
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const c = Buffer.alloc(4); c.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

test('photo → review → home and tour page; website text; desk sees the customer email', async ({ browser }, info) => {
  const tag = `${info.project.name}${Date.now()}`.toLowerCase();
  const code = `sf-${tag}`;
  const title = `Coorg ${tag}`;
  const desk = await staff(`sf.desk.${tag}`, 'booking_operator');
  const appr = await staff(`sf.appr.${tag}`, 'independent_approver');
  const owner = await staff(`sf.owner.${tag}`, 'owner');
  const t = await call(desk, 'POST', '/api/admin/tours', { code, draft: { title, category: 'domestic', destination: 'Coorg', nights: 2, priceDouble: 1_250_000 } });
  expect(t.status).toBe(201);
  await call(desk, 'POST', `/api/admin/tours/${t.body.id}/departures`, { startDate: inDays(45), endDate: inDays(47), seatsTotal: 10, roomsTotal: 5 });

  // 1. The desk uploads a photo in the draft, describes it and submits.
  const page = await browser.newPage();
  await signIn(page, desk);
  await page.goto('/admin/tours');
  const tour = page.locator('details.tour', { hasText: title });
  await tour.locator('summary').click();
  await tour.getByLabel(/Upload photos/).setInputFiles({ name: 'coorg.png', mimeType: 'image/png', buffer: png() });
  await expect(tour.getByText('1 photo uploaded')).toBeVisible();
  await tour.getByLabel('Describe photo 1').fill('Coffee estate in the hills');
  await tour.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Draft saved' })).toBeVisible();
  await tour.getByRole('button', { name: /Submit v1 for review/ }).click();
  await expect(tour).toContainText('someone else must publish it');
  await page.close();

  // 2. A draft photo is not public; the reviewer sees it and publishes.
  const id = (await call(desk, 'GET', `/api/admin/tours/${t.body.id}`)).body.open.images[0].id as string;
  expect((await fetch(`${base}/api/media/${id}`)).status).toBe(404);
  const review = await browser.newPage();
  await signIn(review, appr);
  await review.goto('/admin/tours');
  const rt = review.locator('details.tour', { hasText: title });
  await rt.locator('summary').click();
  await expect(rt.getByRole('img', { name: 'Coffee estate in the hills' })).toBeVisible();
  await rt.getByLabel('Review note').fill('Photo and prices checked');
  await rt.getByRole('button', { name: 'Publish v1' }).click();
  await expect(review.getByRole('status')).toContainText('Published v1');
  await review.close();

  // 3. The Owner features the tour and changes the tagline on the Website page.
  const own = await browser.newPage();
  await signIn(own, owner);
  await own.getByRole('navigation', { name: 'Staff menu' }).getByRole('link', { name: 'Website' }).click();
  const tagline = own.getByRole('form', { name: /Tagline/ });
  await tagline.getByLabel(/^Tagline/).fill(`Tours we know well ${tag}`);
  await tagline.getByLabel(/Reason/).fill('Owner wording');
  await tagline.getByRole('button', { name: 'Save' }).click();
  await expect(own.getByRole('status')).toContainText('saved');
  const feat = own.getByRole('form', { name: /Featured tours/ });
  await feat.getByLabel(/^Featured tours/).fill(code);
  await feat.getByLabel(/Reason/).fill('Feature the new tour');
  await feat.getByRole('button', { name: 'Save' }).click();
  await expect(own.getByRole('status')).toContainText('saved');
  await own.close();

  // 4. A guest sees it on the home page, opens the tour and books.
  const guest = await browser.newPage();
  await guest.goto('/');
  // Both browser projects run at once and change the same settings, so the home page shows one of their texts.
  await expect(guest.getByRole('main').getByText(/^Tours we know well/)).toBeVisible();
  await expect(guest.getByRole('heading', { name: 'Departing soon' })).toBeVisible();
  await guest.goto('/tours');
  const card = guest.getByRole('link', { name: new RegExp(title) }).first();
  await expect(card.getByRole('img', { name: 'Coffee estate in the hills' })).toBeVisible();
  await card.click();
  await expect(guest.getByRole('list', { name: 'Photos' }).getByRole('img', { name: 'Coffee estate in the hills' })).toBeVisible();
  const g = { cookie: '' };
  const dep = (await call(g, 'GET', `/api/tours/${code}`)).body.departures[0].id;
  const q = await call(g, 'POST', '/api/quotes', { departureId: dep, adults: 2, rooms: { double: 1 } });
  const h = await call(g, 'POST', '/api/holds', { quoteId: q.body.id });
  const co = await call(g, 'POST', `/api/bookings/${h.body.booking.reference}/checkout`, { token: h.body.guestToken, contactName: 'Asha Rao', contactEmail: 'asha@example.com', travellers: [{ fullName: 'Asha Rao', kind: 'adult' }, { fullName: 'Ravi Rao', kind: 'adult' }] });
  expect(co.status).toBe(200);
  await guest.close();

  // 5. The desk sees the email the customer was sent (sandbox: written, not sent) and its text.
  const d2 = await browser.newPage();
  await signIn(d2, desk);
  await d2.goto('/admin/bookings?status=pending_confirmation');
  const item = d2.locator('li.panel', { hasText: h.body.booking.reference });
  await expect(item.getByText('To confirm')).toBeVisible();
  await item.getByText(/Emails to the customer \(1\)/).click();
  await expect(item).toContainText('We have received your booking');
  await expect(item).toContainText(/Waiting to send|Not sent \(sandbox/); // the outbox worker runs every EMAIL_POLL_SECONDS
  await d2.close();
});
