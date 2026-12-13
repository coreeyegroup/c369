/**
 * The three dashboards: a Developer creates an office Admin and a Member from the website; each signs in on their own
 * sign-in page and lands on their dashboard; the Admin cannot touch the Developer; a Customer is refused staff pages.
 */
import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page, path: string, email: string, password: string) {
  await page.goto(path);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

async function createAccount(page: Page, name: string, email: string, roles: string[]): Promise<string> {
  await page.getByPlaceholder(/new booking operator/).fill('e2e test account');
  const form = page.locator('form.create');
  await form.getByLabel('Name').fill(name);
  await form.getByLabel('Email').fill(email);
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
  await signIn(dev, '/developer/sign-in', process.env.E2E_DEV_EMAIL!, process.env.E2E_DEV_PASSWORD!);
  await expect(dev).toHaveURL(/\/developer$/);
  await expect(dev.getByRole('heading', { name: 'Developer dashboard' })).toBeVisible();
  await expect(dev.getByRole('region', { name: 'System status' })).toContainText('connected');
  await expect(dev.getByRole('region', { name: 'Every dashboard' })).toContainText('/member/sign-in');

  const adminEmail = `e2e.admin.${tag}@example.test`;
  const memberEmail = `e2e.member.${tag}@example.test`;
  const adminPw = await createAccount(dev, 'E2E Office Admin', adminEmail, ['Administrator']);
  const memberPw = await createAccount(dev, 'E2E Member', memberEmail, ['Member']);
  await expect(dev.locator(`tr[data-email="${memberEmail}"]`)).toContainText('Member');
  await expect(dev.getByRole('region', { name: 'Audit log (latest 50)' })).toContainText(memberEmail);

  // Member on the member sign-in page → member dashboard with every planned panel.
  const member = await browser.newPage();
  await signIn(member, '/member/sign-in', memberEmail, memberPw);
  await expect(member).toHaveURL(/\/member$/);
  await expect(member.getByRole('heading', { name: 'Member dashboard' })).toBeVisible();
  await expect(member.getByTestId('member-status')).toContainText('Member role active');
  for (const panel of ['Enrolment and agreement', 'Your link and code', 'Attributed bookings', 'Earnings', 'Payout statements', 'Disputes']) {
    await expect(member.getByRole('region', { name: panel })).toBeVisible();
  }
  await expect(member.getByText('Joining, recruiting or placement earns nothing.')).toBeVisible();
  await member.goto('/admin');
  await expect(member.getByText('404')).toBeVisible();

  // Office admin on the staff sign-in page: manages accounts, but not the Developer, and cannot grant Admin.
  const admin = await browser.newPage();
  await signIn(admin, '/admin/sign-in', adminEmail, adminPw);
  await expect(admin).toHaveURL(/\/admin$/);
  await expect(admin.getByRole('heading', { name: 'Admin dashboard' })).toBeVisible();
  await expect(admin.locator(`tr[data-email="${process.env.E2E_DEV_EMAIL}"]`)).toContainText('only a Developer can change it');
  await expect(admin.locator('form.create').getByLabel('Administrator', { exact: true })).toHaveCount(0);
  await expect(admin.locator('form.create').getByLabel('Developer', { exact: true })).toHaveCount(0);
  // Search runs on the server across every account.
  await admin.getByLabel('Find').fill(memberEmail);
  await admin.getByRole('button', { name: 'Search' }).click();
  await expect(admin).toHaveURL(/\?q=/);
  await expect(admin.locator('table.accounts tbody tr')).toHaveCount(1);
  await expect(admin.locator(`tr[data-email="${memberEmail}"]`)).toBeVisible();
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
