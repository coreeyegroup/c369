/**
 * Phase 2 exit evidence in the browser: a Booking desk operator drafts a tour and a departure and submits it; an
 * Independent approver publishes it; a guest Customer (no account) prices, holds and checks out through the website;
 * the desk confirms and the Customer sees it. Runs on desktop and on a phone-sized screen.
 */
import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';

const base = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3100';

/** A staff account made through the server command line, with its own password already set. */
async function staff(login: string, role: string): Promise<{ login: string; password: string }> {
  const out = execFileSync(process.execPath, ['apps/api/dist/cli/users.js', 'create', login, login, role], { encoding: 'utf8' });
  const temporary = out.match(/Temporary password \(shown once\): (\S{20})\s*$/m)![1];
  const res = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login, password: temporary }) });
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  const password = `pw-${Date.now()}`;
  const changed = await fetch(`${base}/api/auth/password`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ currentPassword: temporary, newPassword: password }),
  });
  expect(changed.ok).toBeTruthy();
  return { login, password };
}

async function signIn(page: Page, who: { login: string; password: string }) {
  await page.goto('/admin/sign-in');
  await page.getByLabel('Member ID, mobile, email or user ID').fill(who.login);
  await page.getByLabel('Password', { exact: true }).fill(who.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10);

test('desk drafts → approver publishes → guest books → desk confirms', async ({ browser }, info) => {
  test.setTimeout(90_000); // the whole journey, now with an online payment, takes longer than one page check
  const tag = `${info.project.name}${Date.now()}`.toLowerCase();
  const code = `e2e-${tag}`;
  const title = `E2E Hampi ${tag}`;
  const deskWho = await staff(`e2e.desk.${tag}`, 'booking_operator');
  const apprWho = await staff(`e2e.appr.${tag}`, 'independent_approver');

  // 1. The desk creates the tour, adds a departure and submits it.
  const desk = await browser.newPage();
  await signIn(desk, deskWho);
  await desk.getByRole('navigation', { name: 'Staff menu' }).getByRole('link', { name: 'Tours' }).click();
  await desk.getByText('New tour').click();
  const form = desk.locator('details.new form');
  await form.getByLabel(/Web address/).fill(code);
  await form.getByLabel('Title', { exact: true }).fill(title);
  await form.getByLabel('Destination').fill('Hampi, Karnataka');
  await form.getByLabel('Nights (0 = day tour)').fill('2');
  await form.getByLabel(/Itinerary/).fill('Arrive Hampi | Virupaksha temple\nVittala temple | Stone chariot');
  await form.getByLabel('Adult, double room').fill('9,500');
  await form.getByLabel('Adult, single room').fill('14000');
  await form.getByLabel(/Optional extras/).fill('guide | Private guide | 1200 | booking');
  await form.getByLabel(/Cancellation refunds/).fill('15 | 80');
  await form.getByRole('button', { name: 'Create draft' }).click();
  await expect(desk.getByRole('status')).toContainText('Tour created');
  const tour = desk.locator('details.tour', { hasText: title });
  await tour.locator('summary').click();
  await tour.getByLabel('Start', { exact: true }).fill(inDays(30));
  await tour.getByLabel('End', { exact: true }).fill(inDays(32));
  await tour.getByLabel('Seats', { exact: true }).fill('4');
  await tour.getByLabel('Rooms', { exact: true }).fill('2');
  await tour.getByRole('button', { name: 'Add departure' }).click();
  await expect(desk.getByRole('status')).toContainText('Departure added');
  await tour.getByLabel('Note for the reviewer').fill('First Hampi trip');
  await tour.getByRole('button', { name: /Submit v1 for review/ }).click();
  await expect(tour).toContainText('You submitted it, so someone else must publish it');

  // 2. Not on sale until a second person publishes it.
  const guest = await browser.newPage();
  expect((await guest.goto(`/tours/${code}`))!.status()).toBe(404);
  const appr = await browser.newPage();
  await signIn(appr, apprWho);
  await appr.goto('/admin/tours');
  const t2 = appr.locator('details.tour', { hasText: title });
  await t2.locator('summary').click();
  await expect(t2.getByLabel('Version 1 content')).toContainText('Double ₹9,500');
  await expect(t2.getByLabel('Version 1 content')).toContainText('Day 2: Vittala temple');
  await t2.getByLabel('Review note').fill('Prices checked');
  await t2.getByRole('button', { name: 'Publish v1' }).click();
  await expect(appr.getByRole('status')).toContainText('Published v1');

  // 3. A guest finds it, prices it, holds seats and checks out, all from the keyboard-friendly form.
  await guest.goto('/tours');
  await guest.getByRole('link', { name: new RegExp(title) }).click();
  await expect(guest.getByRole('heading', { name: title })).toBeVisible();
  await expect(guest.getByText('Only 4 left').first()).toBeVisible();
  await guest.getByLabel(/Private guide/).check();
  const price = guest.getByRole('region', { name: 'Your price' });
  await expect(price).toContainText('₹19,000');
  await expect(price).toContainText('₹20,200');
  await guest.getByRole('button', { name: 'Hold 2 seats and continue' }).click();
  await expect(guest).toHaveURL(/\/booking\/C369-\d{6}\?t=/);
  await expect(guest.getByRole('status').first()).toContainText('Your seats are held');
  // 0.13.0: sending an empty form lists what to fix, with links to the fields; the lead traveller is the contact.
  await guest.getByRole('button', { name: 'Send booking request' }).click();
  const fix = guest.locator('.error-summary');
  await expect(fix).toContainText('Please fix these 3 things');
  await expect(fix.getByRole('link', { name: /full name of traveller 1/ })).toBeVisible();
  await guest.getByLabel('Full name (as on ID)').nth(0).fill('Asha Rao');
  await guest.getByLabel('Full name (as on ID)').nth(1).fill('Kiran Rao');
  await expect(guest.getByLabel('The lead traveller is the contact')).toBeChecked();
  await guest.getByLabel('Email').fill(`asha.${tag}@example.com`);
  await guest.getByRole('button', { name: 'Send booking request' }).click();
  await expect(guest.getByRole('status').first()).toContainText('Request received');
  await expect(guest.getByRole('region', { name: 'Your cancellation terms' })).toContainText('15 or more days before departure: 80% refund');
  await expect(guest.getByRole('heading', { level: 1 })).toHaveText('Request received');
  await expect(guest.getByRole('list', { name: 'Booking progress' })).toContainText('Request sent');
  const reference = new URL(guest.url()).pathname.split('/').pop()!;

  // 4. The desk confirms; the guest sees it, and can find it again with reference + email.
  await desk.goto('/admin/bookings?status=pending_confirmation');
  const row = desk.locator('ul.queue li', { hasText: reference });
  await row.getByLabel(`Reason for ${reference}`).fill('Hotel confirmed');
  await row.getByRole('button', { name: 'Confirm' }).click();
  await expect(desk.getByRole('status')).toContainText(`${reference}: confirmed`);
  await guest.reload();
  await expect(guest.getByRole('status').first()).toHaveText('Confirmed');
  const other = await browser.newPage();
  await other.goto('/booking/lookup');
  await other.getByLabel('Booking reference').fill(reference);
  await other.getByLabel('Email').fill(`asha.${tag}@example.com`);
  await other.getByRole('button', { name: 'Find booking' }).click();
  await expect(other.getByText(`Booking ${reference}`)).toBeVisible();
  await expect(other.getByRole('button', { name: 'Cancel booking' })).toHaveCount(0); // lookup is read-only
  // Without the link's token, the booking stays private.
  await other.goto(`/booking/${reference}`);
  await expect(other.getByText('We could not find this booking')).toBeVisible();

  // 5. 0.23.0: the guest pays online in the sandbox (no real money), gets a receipt, invoice and voucher, and the
  // desk sees the payment. The departure is 30 days away, so the balance is already due: only "Pay in full" is offered.
  const money = guest.getByRole('region', { name: 'Payment and documents' });
  await expect(money).toContainText('No real money moves');
  const [payTab] = await Promise.all([guest.waitForEvent('popup'), money.getByRole('button', { name: /Pay in full: ₹20,200/ }).click()]);
  await payTab.waitForURL(/\/pay\/sandbox\//);
  await expect(payTab.getByText('no real money moves')).toBeVisible();
  await payTab.getByRole('button', { name: 'Pay successfully' }).click();
  // The test page closes itself after a moment; the booking page learns the result from the server.
  await expect(money.getByRole('button', { name: /Payment receipt RCT\// })).toBeVisible({ timeout: 15_000 });
  await expect(money.getByRole('button', { name: /Travel voucher and itinerary VCH\// })).toBeVisible();
  await money.getByRole('button', { name: /Payment receipt RCT\// }).click();
  await expect(guest.getByRole('dialog')).toContainText('TEST');
  await desk.goto('/admin/payments');
  await expect(desk.getByText(reference).first()).toBeVisible();

  // 6. 0.27.0 (DEC-38): a signed-in customer takes the last two seats, pays, and finds it all in their own area.
  const own = await browser.newPage();
  await own.request.post('/api/auth/register', { data: { email: `own.${tag}@example.test`, displayName: 'Nila Own', password: 'a long enough passphrase' } });
  const tourNow = await (await own.request.get(`/api/tours/${code}`)).json();
  const quote = await (await own.request.post('/api/quotes', { data: { departureId: tourNow.departures[0].id, adults: 2, rooms: { double: 1 } } })).json();
  const held = (await (await own.request.post('/api/holds', { data: { quoteId: quote.id } })).json()).booking;
  await own.goto('/customer');
  const todo = own.getByTestId('attention');
  await expect(todo).toContainText(`Finish booking ${title}`);
  await todo.getByRole('link', { name: /Add travellers/ }).click();
  await expect(own).toHaveURL(new RegExp(`/booking/${held.reference}$`));
  await expect(own.getByRole('link', { name: 'Back to my trips' })).toBeVisible();
  const travellers = ['Nila Own', 'Dev Own'].map((fullName) => ({ fullName, kind: 'adult', age: null }));
  expect((await own.request.post(`/api/bookings/${held.reference}/checkout`, { data: { contactName: 'Nila Own', contactEmail: `own.${tag}@example.test`, travellers } })).ok()).toBeTruthy();
  await desk.goto('/admin/bookings?status=pending_confirmation');
  const row2 = desk.locator('ul.queue li', { hasText: held.reference });
  await row2.getByLabel(`Reason for ${held.reference}`).fill('Hotel confirmed');
  await row2.getByRole('button', { name: 'Confirm' }).click();
  await expect(desk.getByRole('status')).toContainText(`${held.reference}: confirmed`);
  await own.goto('/customer');
  await expect(own.getByTestId('attention')).toContainText('₹19,000 left to pay');
  await expect(own.getByTestId('next-trip')).toContainText('In 30 days');
  const pay = await (await own.request.post(`/api/bookings/${held.reference}/payments`, { data: { option: 'full' } })).json();
  await own.request.post(`/api/payments/sandbox/${pay.checkoutUrl.split('/').pop()}`, { data: { outcome: 'success' } });
  await own.goto('/customer/payments');
  await expect(own.getByRole('region', { name: 'To pay' })).toContainText('Nothing is due.');
  await own.getByTestId('my-documents').getByRole('button', { name: /Open Payment receipt RCT\// }).click();
  await expect(own.getByRole('dialog')).toContainText('₹19,000');
  await expect(own.locator('.my-table .doc-sheet')).toHaveCount(0); // the list's phone layout must not reach the document's own tables
  await own.goto('/customer');
  await expect(own.getByTestId('attention')).toHaveCount(0);
});
