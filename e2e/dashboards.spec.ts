/**
 * The three dashboards: a Developer (user ID login) creates an office Admin (user ID) and a Member (mobile number) from
 * the website; each signs in on their own sign-in page with a temporary password, must set their own first, and lands
 * on their dashboard; the Member then signs in with the Member ID; the Admin cannot touch the Developer; a Customer is
 * refused staff pages.
 */
import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page, path: string, login: string, password: string) {
  await page.goto(path);
  await page.getByLabel('Member ID, mobile, email or user ID').fill(login);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/** Developer sign-in: password, then one recovery code (each spec and project uses its own, as codes work once). */
async function devSignIn(page: Page, slot: number) {
  await signIn(page, '/developer/sign-in', process.env.E2E_DEV_LOGIN!, process.env.E2E_DEV_PASSWORD!);
  await page.getByLabel('Code from your authenticator app').fill(process.env.E2E_DEV_RECOVERY!.split(',')[slot]);
  await page.getByRole('button', { name: 'Confirm code' }).click();
}

/** First sign-in with a temporary password: the change-password page comes first, then the original destination. */
async function setOwnPassword(page: Page, temporary: string, own: string) {
  await expect(page).toHaveURL(/\/account\/password\?next=/);
  await expect(page.getByTestId('temporary-password')).toBeVisible();
  await page.getByLabel('Current password').fill(temporary);
  await page.locator('input[name="newPassword"]').fill(own);
  await page.getByLabel('New password again').fill(own);
  await page.getByRole('button', { name: 'Change password' }).click();
}

async function createAccount(page: Page, name: string, field: 'User ID' | 'Mobile number', login: string, roles: string[]): Promise<string> {
  await page.getByPlaceholder(/new booking operator/).fill('e2e test account');
  const form = page.locator('form.create');
  await form.getByLabel('Name').fill(name);
  await form.getByLabel(field).fill(login);
  for (const r of roles) await form.getByLabel(r, { exact: true }).check();
  await form.getByRole('button', { name: 'Create account' }).click();
  const banner = page.getByTestId('one-time-password');
  await expect(banner).toBeVisible();
  const password = (await banner.locator('code').textContent())!.trim();
  await banner.getByRole('button', { name: 'I have handed it over' }).click();
  return password;
}

test('developer → admin and member accounts → each on their own sign-in page and dashboard', async ({ browser }, info) => {
  const tag = `${info.project.name}.${Date.now()}`;
  const dev = await browser.newPage();
  await devSignIn(dev, 0 + (info.project.name === 'mobile' ? 1 : 0));
  await expect(dev).toHaveURL(/\/developer$/);
  await expect(dev.getByRole('heading', { name: 'Developer dashboard' })).toBeVisible();
  await expect(dev.getByRole('region', { name: 'System status' })).toContainText('connected');
  await expect(dev.getByRole('region', { name: 'Every dashboard' })).toContainText('/member/sign-in');

  await expect(dev.getByRole('navigation', { name: 'Staff menu' })).toContainText('Tours'); // DEC-18: every control
  await expect(dev.getByRole('navigation', { name: 'Staff menu' })).toContainText('Members'); // 0.24.0 (DEC-34)
  await expect(dev.getByRole('navigation', { name: 'Staff menu' })).toContainText('Freelancers');
  await dev.getByRole('navigation', { name: 'Staff menu' }).getByRole('link', { name: 'Accounts' }).click();
  await expect(dev).toHaveURL(/\/admin\/accounts$/);
  const adminLogin = `e2e.admin.${tag}`.toLowerCase();
  const memberMobile = `+9179${String(Date.now()).slice(-7)}${info.project.name === 'mobile' ? 1 : 0}`;
  const adminPw = await createAccount(dev, 'E2E Office Admin', 'User ID', adminLogin, ['Administrator']);
  const memberPw = await createAccount(dev, 'E2E Member', 'Mobile number', memberMobile, ['Member']);
  await expect(dev.locator(`tr[data-email="${memberMobile}"]`)).toContainText('Member');
  const memberId = (await dev.locator(`tr[data-email="${memberMobile}"] .member-id`).textContent())!.replace(/[·\s]/g, '');
  expect(memberId).toMatch(/^M\d{6}$/);
  await dev.goto('/admin/audit');
  await expect(dev.getByRole('region', { name: 'Audit log (latest 100)' })).toContainText(memberMobile);

  // Member on the member sign-in page with the mobile number → sets own password → member dashboard.
  const member = await browser.newPage();
  await signIn(member, '/member/sign-in', memberMobile.replace('+91', ''), memberPw);
  await setOwnPassword(member, memberPw, 'mine123');
  await expect(member).toHaveURL(/\/member$/);
  await expect(member.getByRole('heading', { name: 'Hello, E2E' })).toBeVisible();
  // 0.27.0 (DEC-38): one page per task, all reached from the menu; 0.28.0 (DEC-39): earnings are live, payouts stay planned (Phase 6).
  await expect(member.getByTestId('attention')).toContainText('Read and accept the Member agreement');
  await expect(member.getByRole('region', { name: 'Your next trip' })).toContainText('No trip is planned yet');
  await expect(member.getByRole('region', { name: 'Business', exact: true })).toContainText('You have not earned a commission yet');
  const menu = member.getByRole('navigation', { name: 'Your area' });
  const open = async (name: string, heading: string) => {
    await menu.getByRole('link', { name, exact: true }).click();
    await expect(member.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible();
    await expect(menu.locator('[aria-current="page"]')).toHaveText(name);
    // Nothing is wider than the screen, on a phone too.
    expect(await member.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  };
  await open('Trips', 'My trips');
  await open('Payments', 'Payments and documents');
  await menu.getByRole('link', { name: 'Business', exact: true }).click();
  await open('Sales', 'Credited sales');
  await expect(member.getByText('No bookings are credited to you yet')).toBeVisible();
  await open('Share', 'Share');
  await expect(member.getByTestId('share-link')).toHaveValue(/\/s\/[a-z0-9]{8}$/);
  await expect(member.getByText('Nothing is paid for signing anyone up.')).toBeVisible();
  await open('Statements', 'Statements');
  await expect(member.getByRole('region', { name: 'Still to come' })).toContainText('Payouts');
  await expect(member.getByRole('region', { name: 'Earnings', exact: true })).toContainText('Nothing earned yet');
  await expect(member.getByRole('region', { name: 'Payouts', exact: true })).toContainText('not open yet');
  await open('Questions', 'Questions and disputes');
  await member.getByLabel('About').selectOption('other');
  await member.getByLabel('Your question').fill('When does the first plan start?');
  await member.getByRole('button', { name: 'Send' }).click();
  await expect(member.getByRole('region', { name: 'Your questions' })).toContainText('Waiting for an answer');
  await expect(member.getByRole('textbox', { name: 'Your question' })).toHaveValue('');
  await open('Membership', 'Membership');
  await expect(member.getByTestId('member-status')).toContainText('Active');
  await expect(member.getByTestId('member-status')).toContainText(memberId);
  await member.getByRole('checkbox', { name: /I have read the Member agreement/ }).check();
  await member.getByRole('button', { name: 'Accept' }).click();
  await expect(member.getByText(/Accepted on/)).toBeVisible();
  await menu.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(member.getByRole('heading', { name: 'Hello, E2E' })).toBeVisible();
  await expect(member.getByTestId('attention')).toHaveCount(0);
  await member.goto('/admin');
  await expect(member.getByText('404')).toBeVisible();
  // …and later with the Member ID and the new 6-character password.
  await member.request.post('/api/auth/logout');
  await signIn(member, '/member/sign-in', memberId.toLowerCase(), 'mine123');
  await expect(member).toHaveURL(/\/member$/);

  // Office admin on the staff sign-in page: manages accounts, but not the Developer, and cannot grant Admin.
  const admin = await browser.newPage();
  await signIn(admin, '/admin/sign-in', adminLogin, adminPw);
  await setOwnPassword(admin, adminPw, 'office-pass');
  await expect(admin).toHaveURL(/\/admin$/);
  await expect(admin.getByRole('heading', { name: 'Admin dashboard' })).toBeVisible();
  await expect(admin.getByRole('navigation', { name: 'Staff menu' }).getByRole('link', { name: 'Tours' })).toHaveCount(0); // office admin: no tours
  await admin.getByRole('list', { name: 'Staff areas' }).getByRole('link', { name: /Accounts/ }).click();
  await expect(admin).toHaveURL(/\/admin\/accounts$/);
  await expect(admin.locator(`tr[data-email="${process.env.E2E_DEV_LOGIN}"]`)).toContainText('only a Developer can change it');
  await expect(admin.locator('form.create').getByLabel('Administrator', { exact: true })).toHaveCount(0);
  await expect(admin.locator('form.create').getByLabel('Developer', { exact: true })).toHaveCount(0);
  // Search runs on the server across every account.
  await admin.getByRole('searchbox', { name: 'Find' }).fill(memberMobile);
  await admin.getByRole('button', { name: 'Search' }).click();
  await expect(admin).toHaveURL(/\?q=/);
  await expect(admin.locator('table.accounts tbody tr')).toHaveCount(1);
  await expect(admin.locator(`tr[data-email="${memberMobile}"]`)).toBeVisible();
  // Correct someone's details, with a reason (0.27.0).
  await admin.getByLabel('Reason for changes (saved in the audit log)').fill('name corrected on request');
  await admin.getByRole('button', { name: 'Change details' }).click();
  const details = admin.getByRole('form', { name: `Details of ${memberMobile}` });
  await details.getByLabel('Name').fill('Corrected Member');
  await details.getByRole('button', { name: 'Save details' }).click();
  await expect(details).toHaveCount(0);
  await expect(admin.locator(`tr[data-email="${memberMobile}"]`)).toContainText('Corrected Member');
  await admin.goto('/developer');
  await expect(admin.getByText('404')).toBeVisible();
});

test('a Customer is refused on the member sign-in page and cannot open staff dashboards', async ({ page }, info) => {
  const email = `e2e.cust.${info.project.name}.${Date.now()}@example.test`;
  const password = 'a long enough passphrase';
  await page.request.post('/api/auth/register', { data: { email, displayName: 'Customer Only', password } });
  await page.request.post('/api/auth/logout');
  await signIn(page, '/member/sign-in', email, password);
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText('no Member access');
  await expect(page).toHaveURL(/\/member\/sign-in/);
  await page.goto('/member');
  await expect(page).toHaveURL(/\/member\/sign-in\?next=/); // the refusal signed the account out again
});

test('a Customer lands on their own area, with nothing about the Member Program', async ({ page }, info) => {
  const email = `e2e.area.${info.project.name}.${Date.now()}@example.test`;
  await page.request.post('/api/auth/register', { data: { email, displayName: 'Area Customer', password: 'a long enough passphrase' } });
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/customer$/); // only one dashboard: no choosing
  await expect(page.getByRole('heading', { name: 'Hello, Area' })).toBeVisible();
  const menu = page.getByRole('navigation', { name: 'Your area' });
  await expect(menu.getByRole('link')).toHaveText(['Home', 'Trips', 'Payments', 'Profile']);
  await expect(page.locator('main')).not.toContainText(/member|commission|phase/i);
  await menu.getByRole('link', { name: 'Trips' }).click();
  await expect(page.getByText('No trips booked with this account yet.')).toBeVisible();
  await menu.getByRole('link', { name: 'Profile' }).click();
  await expect(page.getByRole('heading', { name: 'Your account' })).toBeVisible();
  for (const p of ['/member', '/member/sales', '/member/share', '/member/statements', '/member/statements/2026-12', '/member/earnings/2026-12', '/member/membership', '/member/questions']) {
    expect((await page.goto(p))!.status(), p).toBe(404);
  }
  await page.request.post('/api/auth/logout');
  for (const p of ['/customer/trips', '/customer/payments']) {
    await page.goto(p);
    await expect(page).toHaveURL(new RegExp(`/sign-in\\?next=${encodeURIComponent(p)}$`));
  }
});
