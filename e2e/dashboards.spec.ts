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
  await expect(member.getByRole('heading', { name: 'Member dashboard' })).toBeVisible();
  await expect(member.getByTestId('member-status')).toContainText('Active');
  await expect(member.getByTestId('member-status')).toContainText(memberId);
  // 0.24.0 (DEC-34): the Phase 4 panels are live; amounts and payouts stay planned (Phase 5 and 6).
  for (const panel of ['Membership and agreement', 'Your link and Member ID', 'Earnings', 'Credited bookings', 'Statements and payouts', 'Questions and disputes', 'Earning amounts', 'Payouts']) {
    await expect(member.getByRole('region', { name: panel, exact: true })).toBeVisible();
  }
  await expect(member.getByText('Joining, recruiting or placement earns nothing.')).toBeVisible();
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
