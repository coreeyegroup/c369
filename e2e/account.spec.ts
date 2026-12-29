/**
 * The website is open without signing in. A visitor registers (optional account), lands on their account as a
 * Customer, signs out, is refused the account page, signs in again; a wrong password shows an error; the forms work
 * with the keyboard alone; optional two-step sign-in can be turned on and is then asked for at sign-in.
 */
import { createHmac } from 'node:crypto';
import { expect, test } from '@playwright/test';

const LOGIN = 'Member ID, mobile, email or user ID';

/** RFC 6238 TOTP for the test (SHA-1, 30 s, 6 digits) from a base32 secret. */
function totp(secret: string, offset = 0): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of secret) bits += alphabet.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + offset));
  const h = createHmac('sha1', key).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1_000_000).padStart(6, '0');
}

test('the website opens without signing in; sign-in links are optional', async ({ page }, info) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // 0.18.0: on phones the banner search opens from a "Where to?" button.
  // 0.22.0 (DEC-32): the Quiet Trust layout keeps the search inline on phones too.
  if (info.project.name === 'mobile' && (await page.locator('details.search-sheet > summary').count())) await expect(page.locator('details.search-sheet > summary')).toBeVisible();
  else await expect(page.getByRole('search', { name: 'Search tours' })).toBeVisible();
  const main = page.getByRole('navigation', { name: 'Main' });
  // 0.16.0: on phones the sign-in link sits in the menu, beside the browse links.
  if (info.project.name === 'mobile') await main.locator('details.menu summary').click();
  await expect(main.getByRole('link', { name: 'Sign in' }).locator('visible=true').first()).toBeVisible();
  // 0.18.0: the phone menu is a full-screen sheet; close it before reaching the footer.
  if (info.project.name === 'mobile') await main.locator('details.menu summary').click();
  // 0.17.0 (DEC-27): one quiet account link in the footer; Member and staff sign-in live on the sign-in page.
  await page.getByRole('contentinfo').getByRole('link', { name: 'Sign in to your account' }).click();
  await expect(page.getByRole('link', { name: 'Member sign-in' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Staff sign-in' })).toBeVisible();
});

const password = 'a long enough passphrase';

test('register, see account, sign out, sign in again', async ({ page }, info) => {
  const email = `e2e.${info.project.name}.${Date.now()}@example.test`;
  await page.goto('/register');
  await page.getByLabel('Your name').fill('E2E Visitor');
  await page.getByLabel('Email').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page).toHaveURL(/\/customer$/);
  await expect(page.getByRole('heading', { name: 'Hello, E2E' })).toBeVisible();
  await page.goto('/account');
  await expect(page.getByRole('heading', { name: 'Your account' })).toBeVisible();
  await expect(page.getByTestId('roles')).toHaveText('Customer');

  await page.getByRole('main').getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/account');
  await expect(page).toHaveURL(/\/sign-in\?next=(%2F|\/)account$/);

  await page.getByLabel(LOGIN).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('not the password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText('The sign-in details are wrong');

  // Keyboard only: type the password and press Enter.
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Password', { exact: true }).press('Enter');
  await expect(page).toHaveURL(/\/account$/); // back to where the sign-in page was opened from
  await expect(page.getByRole('navigation', { name: 'Main' })).toContainText('E2E Visitor');
});

test('change your own name, mobile and email, confirmed with the password', async ({ page }, info) => {
  const stamp = Date.now();
  const email = `e2e.details.${info.project.name}.${stamp}@example.test`;
  const mobile = `9${info.project.name === 'mobile' ? 1 : 2}${String(stamp).slice(-8)}`;
  await page.request.post('/api/auth/register', { data: { email, displayName: 'Old Name', password } });
  await page.goto('/account');
  await page.getByRole('button', { name: 'Change my details' }).click();
  const form = page.getByRole('form', { name: 'Change my details' });
  await form.getByLabel('Name').fill('New Name');
  await form.getByLabel('Mobile number').fill(mobile);
  await form.getByLabel('Your password').fill('not my password');
  await form.getByRole('button', { name: 'Save my details' }).click();
  await expect(form.getByRole('alert')).toContainText('Your password is not right');
  await expect(form.getByLabel('Name')).toHaveValue('New Name'); // what was typed stays, except the password
  await expect(form.getByLabel('Your password')).toHaveValue('');
  await form.getByLabel('Your password').fill(password);
  await form.getByRole('button', { name: 'Save my details' }).click();
  await expect(page.getByText('Your details are saved.')).toBeVisible();
  await expect(page.locator('.my-details')).toContainText(`+91${mobile}`);
  await expect(page.locator('.my-details')).toContainText('New Name');
  await page.request.post('/api/auth/logout');
  expect((await page.request.post('/api/auth/login', { data: { login: mobile, password } })).status()).toBe(200);
});

test('a sign-in link cannot send you to another site afterwards', async ({ page }, info) => {
  const email = `e2e.redirect.${info.project.name}.${Date.now()}@example.test`;
  await page.request.post('/api/auth/register', { data: { email, displayName: 'Redirect Check', password } });
  await page.request.post('/api/auth/logout');
  await page.goto('/sign-in?next=%2F%5Cevil.example');
  await page.getByLabel(LOGIN).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/customer$/);
});

test('optional two-step sign-in: turn on with an authenticator app, then sign-in asks for the code', async ({ page }, info) => {
  const email = `e2e.2fa.${info.project.name}.${Date.now()}@example.test`;
  await page.request.post('/api/auth/register', { data: { email, displayName: 'Two Step', password: '123456' } });
  await page.goto('/account');
  await page.getByRole('button', { name: 'Set up two-step sign-in' }).click();
  await expect(page.getByRole('img', { name: 'QR code for your authenticator app' })).toBeVisible();
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
  await page.getByLabel('Enter the 6-digit code').fill(totp(secret));
  await page.getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByTestId('recovery-codes').locator('code')).toHaveCount(10);
  await page.getByRole('button', { name: 'I have saved them' }).click();
  await expect(page.getByText('On. Sign-in asks for a code')).toBeVisible();

  await page.getByRole('main').getByRole('button', { name: 'Sign out' }).click();
  await page.goto('/sign-in');
  await page.getByLabel(LOGIN).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('123456');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByLabel('Code from your authenticator app').fill('000000' === totp(secret, 1) ? '111111' : '000000');
  await page.getByRole('button', { name: 'Confirm code' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText('The code is wrong');
  await page.getByLabel('Code from your authenticator app').fill(totp(secret, 1)); // next step: not used yet, within the window
  await page.getByRole('button', { name: 'Confirm code' }).click();
  await expect(page).toHaveURL(/\/customer$/);
});
