/**
 * 0.10.0 trust and legal pages in a real browser (DEC-20): the footer on every page with the legal links and the
 * company details, a legal page with its standard text, a complaint from the Grievance page to its ticket, tracking,
 * the support desk acknowledging it, and a website page drafted by one person and published by another.
 * Must never: send real email (the API under test runs with EMAIL_PROVIDER=sandbox, the default).
 */
import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';

const base = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3100';

async function staff(login: string, role: string) {
  const out = execFileSync(process.execPath, ['apps/api/dist/cli/users.js', 'create', login, login, role], { encoding: 'utf8' });
  const temporary = out.match(/Temporary password \(shown once\): (\S{20})\s*$/m)![1];
  const res = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login, password: temporary }) });
  const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const password = `pw-${Date.now()}-tr`;
  const changed = await fetch(`${base}/api/auth/password`, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ currentPassword: temporary, newPassword: password }) });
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

test('footer and legal pages; complaint to ticket, tracking and acknowledgement', async ({ browser }, info) => {
  const tag = `${info.project.name}${Date.now()}`.toLowerCase();
  const guest = await (await browser.newContext()).newPage();
  await guest.goto('/');
  const footer = guest.getByRole('contentinfo');
  // 0.17.0 (DEC-27): a company detail still marked [Placeholder] stays off public pages until the owner sets it.
  await expect(footer.getByTestId('legal-identity')).toBeVisible();
  await expect(guest.locator('body')).not.toContainText('[Placeholder]');
  for (const name of ['Terms of use', 'Privacy notice', 'Direct selling disclosures', 'Complaints (Grievance Officer)']) await expect(footer.getByRole('link', { name })).toBeVisible();
  await footer.getByRole('link', { name: 'Cancellation and refund' }).click();
  await expect(guest.getByRole('heading', { level: 1 })).toHaveText('Cancellation and refund policy');
  // 0.16.0: the built-in text carries no version label for visitors.
  await expect(guest.getByTestId('page-version')).toHaveCount(0);
  await expect(guest.getByRole('main')).toContainText('Each tour shows its own cancellation terms');
  await expect(guest.getByRole('main')).not.toContainText('[Placeholder]');

  await guest.goto('/grievance');
  await expect(guest.getByTestId('officers')).toContainText('Grievance Officer');
  const email = `asha.${tag}@example.com`;
  await guest.getByLabel('Your name').fill('Asha Rao');
  await guest.getByLabel('Email').fill(email);
  await guest.getByLabel('What is it about?').selectOption({ label: 'A booking' });
  await guest.getByLabel('What happened, and what would you like us to do?').fill(`My booking was not confirmed for three days (${tag}).`);
  await guest.getByRole('button', { name: 'Send complaint' }).click();
  const ticket = (await guest.getByTestId('ticket').innerText()).trim();
  expect(ticket).toMatch(/^G-[A-Z0-9]{7}$/);

  const support = await staff(`tr.support.${tag}`, 'support');
  const desk = await (await browser.newContext()).newPage();
  await signIn(desk, support);
  await desk.getByRole('navigation', { name: 'Staff menu' }).getByRole('link', { name: 'Complaints' }).click();
  const row = desk.getByTestId(`grievance-${ticket}`);
  await expect(row).toContainText(email);
  await row.getByLabel(`Note to the customer about ${ticket}`).fill('We are checking with the tour operator today.');
  await row.getByRole('button', { name: 'Acknowledge' }).click();
  await expect(desk.getByRole('status')).toContainText('acknowledged');

  await guest.goto(`/grievance/track?ticket=${ticket}`);
  await guest.getByLabel('Email you wrote from').fill(email);
  await guest.getByRole('button', { name: 'Show my complaint' }).click();
  await expect(guest.getByTestId('grievance-status')).toContainText('Being looked into');
  await expect(guest.getByTestId('grievance-status')).toContainText('We are checking with the tour operator today.');
});

test('a website page: one person drafts and submits, another publishes, the public sees it', async ({ browser }, info) => {
  test.skip(info.project.name === 'mobile', 'one run is enough: pages share one database row per page');
  const tag = `${info.project.name}${Date.now()}`.toLowerCase();
  const admin = await staff(`tr.admin.${tag}`, 'admin');
  const owner = await staff(`tr.owner.${tag}`, 'owner');
  const a = await (await browser.newContext()).newPage();
  await signIn(a, admin);
  await a.goto('/admin/pages');
  const about = a.getByTestId('page-about');
  await about.getByText(/Write a new version|Edit draft/).click();
  await about.getByLabel(/^Text/).fill(`We are a tour company in Bengaluru.\n\n## Our team\n\n- Tour desk\n- Operations (${tag})`);
  await about.getByRole('button', { name: 'Save draft' }).click();
  await expect(a.getByRole('status')).toContainText('draft: done');
  await about.getByRole('button', { name: 'Submit for review' }).click();
  await expect(about).toContainText('waiting for review');

  const o = await (await browser.newContext()).newPage();
  await signIn(o, owner);
  await o.goto('/admin/pages');
  const review = o.getByTestId('page-about');
  await review.getByLabel('Review note for About us').fill('Checked');
  await review.getByRole('button', { name: 'Publish' }).click();
  await expect(o.getByRole('status')).toContainText('publish: done');

  const guest = await (await browser.newContext()).newPage();
  await guest.goto('/about');
  await expect(guest.getByRole('heading', { name: 'Our team' })).toBeVisible();
  await expect(guest.getByRole('listitem').filter({ hasText: `Operations (${tag})` })).toBeVisible();
  await expect(guest.getByTestId('page-version')).toContainText('Version');
});
