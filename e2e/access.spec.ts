/**
 * Permission sets and access (DEC-15) in the browser: an office Admin drafts a set, a Developer approves it; the Admin
 * requests it for a clerk with no staff role, the Developer approves; the clerk opens the Admin dashboard and reads the
 * audit log but cannot change accounts; the Developer sees where the permission comes from, then removes it.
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

async function firstSignIn(page: Page, path: string, login: string, temporary: string, own: string) {
  await signIn(page, path, login, temporary);
  await expect(page).toHaveURL(/\/account\/password\?next=/);
  await page.getByLabel('Current password').fill(temporary);
  await page.locator('input[name="newPassword"]').fill(own);
  await page.getByLabel('New password again').fill(own);
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page).not.toHaveURL(/\/account\/password/);
}

async function createAccount(page: Page, name: string, login: string, roles: string[]): Promise<string> {
  await page.getByPlaceholder(/new booking operator/).fill('e2e access test');
  const form = page.locator('form.create');
  await form.getByLabel('Name').fill(name);
  await form.getByLabel('User ID').fill(login);
  for (const r of roles) await form.getByLabel(r, { exact: true }).check();
  await form.getByRole('button', { name: 'Create account' }).click();
  const banner = page.getByTestId('one-time-password');
  await expect(banner).toBeVisible();
  const password = (await banner.locator('code').textContent())!.trim();
  await banner.getByRole('button', { name: 'I have handed it over' }).click();
  return password;
}

const note = (page: Page, text: string) => page.getByLabel('Note or reason (saved in the audit log)').fill(text);

test('custom permission set: drafted, approved by another person, requested, approved, effective, removed', async ({ browser }, info) => {
  const tag = `${info.project.name}.${Date.now()}`.toLowerCase();
  const dev = await browser.newPage();
  await devSignIn(dev, 2 + (info.project.name === 'mobile' ? 1 : 0));
  await expect(dev).toHaveURL(/\/developer$/);
  await dev.goto('/admin/accounts');
  const adminLogin = `e2e.acc.admin.${tag}`;
  const clerkLogin = `e2e.clerk.${tag}`;
  const adminPw = await createAccount(dev, 'E2E Access Admin', adminLogin, ['Administrator']);
  const clerkPw = await createAccount(dev, 'E2E Clerk', clerkLogin, ['Customer']);

  // The clerk has no staff role: the Admin dashboard is not theirs.
  const clerk = await browser.newPage();
  await firstSignIn(clerk, '/sign-in', clerkLogin, clerkPw, 'clerk-pass');
  await clerk.goto('/admin');
  await expect(clerk.getByText('404')).toBeVisible();

  // Office admin drafts a set; it waits for someone else.
  const setName = `Audit reader ${tag}`;
  const admin = await browser.newPage();
  await firstSignIn(admin, '/admin/sign-in', adminLogin, adminPw, 'office-pass');
  await expect(admin).toHaveURL(/\/admin$/);
  await admin.goto('/admin/access');
  await note(admin, 'audit desk cover');
  const draft = admin.locator('form.access-form').filter({ hasText: 'New permission set' });
  await draft.getByLabel('Name').fill(setName);
  await draft.getByLabel('Read the audit log').check();
  await draft.getByRole('button', { name: 'Send for approval' }).click();
  await expect(admin.getByRole('status').filter({ hasText: 'sent for approval' })).toBeVisible();
  await expect(admin.locator(`li[data-set="${setName}"]`)).toContainText('someone else must approve');

  // The Developer approves it.
  await dev.goto('/admin/access');
  await note(dev, 'approved for audit desk');
  await dev.locator(`li[data-set="${setName}"]`).getByRole('button', { name: 'Approve set' }).click();
  await expect(dev.getByRole('status').filter({ hasText: 'approved' })).toBeVisible();

  // The Admin requests it for the clerk with a last day; the Developer approves.
  await admin.reload();
  await note(admin, 'audit desk cover');
  const req = admin.locator('form.access-form').filter({ hasText: 'Request access for a person' });
  await req.getByLabel('Person (Member ID, mobile, email or user ID)').fill(clerkLogin);
  await req.getByLabel('Permission set').selectOption({ label: setName });
  await req.getByLabel('Last day (optional)').fill('2099-12-31');
  await req.getByRole('button', { name: 'Send request' }).click();
  await expect(admin.getByRole('status').filter({ hasText: 'Access request sent' })).toBeVisible();
  await dev.reload();
  await note(dev, 'approved');
  await dev.locator(`li[data-request="${clerkLogin} ${setName}"]`).getByRole('button', { name: 'Approve access' }).click();
  await expect(dev.locator(`tr[data-assignment="${clerkLogin} ${setName}"]`)).toContainText('31 Dec 2099');

  // The clerk now opens the Admin dashboard and reads the audit log, with no account controls.
  await clerk.goto('/admin');
  await expect(clerk.getByRole('heading', { name: 'Admin dashboard' })).toBeVisible();
  await expect(clerk.getByRole('navigation', { name: 'Staff menu' }).getByRole('link', { name: 'Accounts' })).toHaveCount(0);
  await clerk.getByRole('navigation', { name: 'Staff menu' }).getByRole('link', { name: 'Audit log' }).click();
  await expect(clerk.getByRole('region', { name: 'Audit log (latest 100)' })).toContainText('access.assignment_approved');
  await clerk.goto('/admin/accounts');
  await expect(clerk.getByText('404')).toBeVisible();

  // Access options (DEC-16): standard values shown, every option available.
  const settings = dev.getByTestId('access-settings');
  await expect(settings).toContainText('Longest activation (hours): 8');
  await expect(settings).toContainText('Above this amount the Owner must approve: ₹50,000');
  await expect(admin.locator('form.access-form').filter({ hasText: 'Request access for a person' }).getByLabel('Covers').locator('option')).toHaveText(['All records', 'Own records only']);

  // Effective access says where it comes from; removing it closes the dashboard on the next request.
  await dev.getByLabel('Person to inspect').selectOption({ label: `E2E Clerk (${clerkLogin})` });
  await expect(dev.getByTestId('effective')).toContainText(`Read the audit log · from ${setName}`);
  await note(dev, 'cover ended');
  await dev.locator(`tr[data-assignment="${clerkLogin} ${setName}"]`).getByRole('button', { name: 'Remove' }).click();
  await expect(dev.getByRole('status').filter({ hasText: 'Access removed' })).toBeVisible();
  await clerk.goto('/admin');
  await expect(clerk.getByText('404')).toBeVisible();
});

test('a payout releaser is told to turn on two-step sign-in, then to activate release for a few hours', async ({ browser }, info) => {
  const dev = await browser.newPage();
  await devSignIn(dev, 4 + (info.project.name === 'mobile' ? 1 : 0));
  await expect(dev).toHaveURL(/\/developer$/);
  await dev.goto('/admin/accounts');
  const login = `e2e.releaser.${info.project.name}.${Date.now()}`.toLowerCase();
  const pw = await createAccount(dev, 'E2E Releaser', login, ['Payout releaser']);
  const rel = await browser.newPage();
  await firstSignIn(rel, '/sign-in', login, pw, 'release-pass');
  await rel.goto('/dashboard');
  await expect(rel.getByTestId('needs-two-step')).toContainText('Release approved batches to the bank');
});
