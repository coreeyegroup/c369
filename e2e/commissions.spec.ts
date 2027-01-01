/**
 * 0.28.0 (DEC-39), build plan Phase 5 in the browser: a plan author writes a Sunflower plan, sees the build plan's ₹30,000
 * example pay ₹1,400 and, with depth 2 off, ₹1,300, and submits it; another person approves it, records counsel's review and
 * approves its costs and its use on one tour. Runs on desktop and on a phone-sized screen.
 * Each run uses its own tour, so it never changes the plan of a tour another test books.
 * Awards, refunds and month closing are proven in apps/api/test/commission.test.ts.
 */
import { execFileSync } from 'node:child_process';
import { expect, test, type Browser, type Page } from '@playwright/test';

/** A signed-in staff page: account from the server command line, own password, two-step sign-in on (approvals need it). */
async function staff(browser: Browser, login: string, role: string): Promise<Page> {
  const out = execFileSync(process.execPath, ['apps/api/dist/cli/users.js', 'create', login, login, role], { encoding: 'utf8' });
  const temporary = out.match(/Temporary password \(shown once\): (\S{20})\s*$/m)![1];
  const page = await browser.newPage();
  const password = `pw-${Date.now()}`;
  expect((await page.request.post('/api/auth/login', { data: { login, password: temporary } })).ok()).toBeTruthy();
  expect((await page.request.post('/api/auth/password', { data: { currentPassword: temporary, newPassword: password } })).ok()).toBeTruthy();
  const { secret } = await (await page.request.post('/api/auth/mfa/setup')).json();
  const { currentStep, totpAt } = require(`${process.cwd()}/apps/api/dist/identity/mfa.js`) as { currentStep: () => number; totpAt: (s: string, step: number) => string };
  expect((await page.request.post('/api/auth/mfa/confirm', { data: { code: totpAt(secret, currentStep()) } })).ok()).toBeTruthy();
  return page;
}

test.use({ actionTimeout: 10_000 }); // a missing control fails at once, not at the end of the journey

const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test('a plan is written, previewed, approved with counsel’s review, and put on one tour by two people', async ({ browser }, info) => {
  test.setTimeout(90_000);
  const tag = `${info.project.name}${Date.now()}`.toLowerCase();
  const [desk, author, approver] = [await staff(browser, `e2e.cdesk.${tag}`, 'booking_operator'), await staff(browser, `e2e.plan.${tag}`, 'plan_author'), await staff(browser, `e2e.ok.${tag}`, 'independent_approver')];
  const title = `E2E Coorg ${tag}`;
  const made = await desk.request.post('/api/admin/tours', {
    data: {
      code: `e2e-c-${tag}`,
      draft: {
        title, summary: 'Two nights', category: 'domestic', destination: 'Coorg, Karnataka', nights: 2, itinerary: [], inclusions: [], exclusions: [], supplierName: '', contractingModel: 'principal',
        priceSingle: null, priceDouble: 1_500_000, priceTriple: null, priceChildBed: null, priceChildNoBed: null, priceInfant: null, childMaxAge: 11, infantMaxAge: 1, addons: [], cancellation: [{ daysBefore: 7, refundPercent: 80 }], policyText: '', note: '',
      },
    },
  });
  expect(made.ok(), await made.text()).toBeTruthy();

  // The author writes the plan. The preview of the build plan's example pays 1,000 + 250 + 100 + 50.
  await author.goto('/admin');
  await author.getByRole('navigation', { name: 'Staff menu' }).getByRole('link', { name: 'Commissions' }).click();
  await expect(author.getByRole('heading', { name: 'Commissions', exact: true })).toBeVisible();
  const write = author.getByRole('region', { name: 'Write a plan' });
  await write.getByText('New plan').click();
  await write.getByLabel('Name').fill(`Plan ${tag}`);
  await expect(write).toContainText('They are not approved rates.');
  await write.getByRole('button', { name: 'Run the preview' }).click();
  await expect(write.getByRole('table', { name: 'This sale' })).toContainText('₹1,400');
  await write.getByLabel('Pay depth 2').uncheck();
  await expect(write).toContainText('The settings changed since this preview');
  await write.getByRole('button', { name: 'Run the preview' }).click();
  await expect(write.getByRole('table', { name: 'This sale' })).toContainText('₹1,300');
  await fits(author);
  await write.getByLabel('Depth 1 rate in %').fill('five');
  await expect(write.getByRole('alert')).toContainText('Depth 1: enter a number');
  await expect(write.getByRole('button', { name: 'Save as draft' })).toBeDisabled();
  await write.getByLabel('Depth 1 rate in %').fill('5');
  await write.getByRole('button', { name: 'Save as draft' }).click();
  await expect(author.getByText('Draft saved.')).toBeVisible();
  const plan = (p: Page) => p.getByTestId('plan').filter({ hasText: `Plan ${tag}` });
  await plan(author).getByRole('button', { name: 'Submit for approval' }).click();
  await expect(plan(author)).toContainText('Waiting for another person');

  // The approver decides, and records counsel's review because the plan pays beyond the seller.
  await approver.goto('/admin/commissions');
  await plan(approver).getByRole('textbox', { name: 'Approve: What you checked' }).fill('Figures checked');
  await plan(approver).getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(approver.getByText('It pays nobody until it is assigned.')).toBeVisible();
  await expect(plan(approver)).toContainText('cannot be used until it is');

  // The author asks for its use on one tour and enters the costs.
  await author.goto('/admin/commissions?tab=assign');
  const ask = author.getByRole('region', { name: 'Ask for an assignment' });
  await ask.getByRole('combobox', { name: 'Tour', exact: true }).selectOption({ label: title });
  await ask.getByRole('combobox', { name: 'Plan', exact: true }).selectOption({ label: `Plan ${tag}, version 1` });
  await ask.getByLabel('Reason').fill('Pilot');
  await ask.getByRole('button', { name: 'Ask for approval' }).click();
  await expect(author.getByText('Asked. Another person approves it.')).toBeVisible();
  await author.goto('/admin/commissions?tab=costs');
  const costs = author.getByRole('region', { name: 'Enter costs' });
  await costs.getByRole('combobox', { name: 'Tour', exact: true }).selectOption({ label: title });
  await costs.getByLabel('Per traveller (₹)').fill('12,000');
  await costs.getByLabel('Per booking (₹)').fill('400');
  await costs.getByLabel(/Share of the sale value/).fill('2');
  await costs.getByLabel('Where the figures come from').fill('Quote 12');
  await costs.getByRole('button', { name: 'Ask for approval' }).click();
  await expect(author.getByText('Costs entered.')).toBeVisible();

  // Not before counsel's review; then live, with costs.
  await approver.goto('/admin/commissions?tab=assign');
  const row = approver.getByTestId('assignment').filter({ hasText: title });
  const approve = async (scope: ReturnType<Page['locator']>) => {
    await scope.getByRole('textbox', { name: 'Approve: What you checked' }).fill('Checked');
    await scope.getByRole('button', { name: 'Approve', exact: true }).click();
  };
  await approve(row);
  await expect(approver.locator('p[role="alert"]')).toContainText('Record counsel’s review');
  await approver.goto('/admin/commissions');
  await plan(approver).getByText("Record counsel's review").click();
  await plan(approver).getByLabel("Counsel's review: who and which letter").fill('E2E letter 1');
  await plan(approver).getByLabel("Date of counsel's review").fill('2026-12-01');
  await plan(approver).getByRole('button', { name: 'Record', exact: true }).click();
  await expect(plan(approver)).toContainText('E2E letter 1');
  await approver.goto('/admin/commissions?tab=costs');
  await approve(approver.getByTestId('margin').filter({ hasText: title }));
  await expect(approver.getByText('Costs approved.')).toBeVisible();
  await approver.goto('/admin/commissions?tab=assign');
  await approve(row);
  await expect(row).toContainText('In use');
  const line = approver.getByTestId('coverage').getByRole('row').filter({ hasText: title });
  await expect(line).toContainText(`Plan ${tag}, version 1`);
  await expect(line).toContainText('Approved');
  await fits(approver);

  // Earnings open for both; the tour desk has no Commissions page at all.
  await author.goto('/admin/commissions?tab=earnings');
  await expect(author.getByRole('region', { name: 'Months' })).toBeVisible();
  expect((await desk.goto('/admin/commissions'))!.status()).toBe(404);
});
