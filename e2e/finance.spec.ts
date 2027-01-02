/**
 * 0.29.0 (DEC-40), build plan Phase 6 in the browser: a Freelancer with an approved test fee gives bank details, compliance
 * accepts them, and three different people prepare, approve and release the payout; the bank statement settles it, the
 * Freelancer sees it as paid and the ledger matches. The full journey runs on desktop, because a batch takes everyone who can
 * be paid; on a phone-sized screen every tab is opened and must fit.
 * Refunds, lost answers, returns, holds and month closing are proven in apps/api/test/finance.test.ts.
 */
import { execFileSync } from 'node:child_process';
import { expect, test, type Browser, type Page } from '@playwright/test';

type Person = { page: Page; recovery: string[]; password: string };
/** A signed-in person: account from the server command line, own password, two-step sign-in on. */
async function person(browser: Browser, login: string, roles: string): Promise<Person> {
  const out = execFileSync(process.execPath, ['apps/api/dist/cli/users.js', 'create', login, login, ...roles.split(',')], { encoding: 'utf8' });
  const temporary = out.match(/Temporary password \(shown once\): (\S{20})\s*$/m)![1];
  const page = await browser.newPage();
  const password = `pw-${Date.now()}`;
  const post = async (url: string, data?: object) => {
    const r = await page.request.post(url, { data });
    expect(r.ok(), `${url}: ${await r.text()}`).toBeTruthy();
    return r.json();
  };
  await post('/api/auth/login', { login, password: temporary });
  await post('/api/auth/password', { currentPassword: temporary, newPassword: password });
  const { secret } = await post('/api/auth/mfa/setup');
  const { currentStep, totpAt } = require(`${process.cwd()}/apps/api/dist/identity/mfa.js`) as { currentStep: () => number; totpAt: (s: string, step: number) => string };
  const { recoveryCodes } = await post('/api/auth/mfa/confirm', { code: totpAt(secret, currentStep()) });
  return { page, recovery: recoveryCodes, password };
}

test.use({ actionTimeout: 10_000 });
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test('three people pay a Freelancer’s test fee and the books match', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'a batch takes everyone who can be paid, so one run at a time');
  test.setTimeout(120_000);
  const tag = `${Date.now()}`;
  const [owner, desk, prep, ok, rel, comp, free] = await Promise.all([
    person(browser, `e2e.fo.${tag}`, 'owner'), person(browser, `e2e.fd.${tag}`, 'admin'), person(browser, `e2e.fp.${tag}`, 'finance_preparer'), person(browser, `e2e.fa.${tag}`, 'independent_approver'),
    person(browser, `e2e.fr.${tag}`, 'payout_releaser'), person(browser, `e2e.fc.${tag}`, 'compliance'), person(browser, `e2e.ff.${tag}`, 'customer,freelancer'),
  ]);
  const post = async (p: Person, url: string, data: object) => {
    const r = await p.page.request.post(url, { data });
    expect(r.ok(), `${url}: ${await r.text()}`).toBeTruthy();
    return r.json();
  };

  // The Owner opens bank details and sets the wait to zero for this rehearsal.
  await owner.page.goto('/admin/finance?tab=settings');
  for (const [key, value] of [['bank_details_collection', true], ['payout_needs_kyc', false], ['bank_change_wait_days', 0]] as const)
    expect((await owner.page.request.put('/api/admin/finance/settings', { data: { key, value, reason: 'rehearsal' } })).ok()).toBeTruthy();
  const tax = owner.page.getByTestId('setting-withholding_freelancer_bps');
  await expect(tax).toContainText('not decided');
  await tax.getByRole('textbox', { name: /^Tax withheld/ }).fill('10');
  await tax.getByRole('textbox', { name: 'Save: Reason' }).fill('Rehearsal only');
  await tax.getByRole('button', { name: 'Save' }).click();
  await expect(tax).toContainText('10%');

  // A test fee, offered, delivered and approved.
  const me = await (await free.page.request.get('/api/auth/me')).json();
  const { id } = await post(desk, '/api/admin/work', { freelancerId: me.id, title: 'Itinerary', scope: 'Write the Hampi itinerary', fee: 80_000, test: true });
  await post(free, `/api/me/work/${id}/respond`, { action: 'accept' });
  await post(free, `/api/me/work/${id}/submit`, { note: 'Done', evidence: 'document' });
  await post(desk, `/api/admin/work/${id}/review`, { action: 'complete', note: 'Good' });
  await post(ok, `/api/admin/work/${id}/fee`, { approve: true, note: 'Fine' });

  // The Freelancer gives bank details.
  await free.page.goto('/freelancer');
  const form = free.page.getByRole('form', { name: 'Bank details' });
  await form.getByLabel('Name on the account').fill('Farah Freelance');
  await form.getByLabel('Account number', { exact: true }).fill('50100012345678');
  await form.getByLabel('Account number again').fill('50100012345679');
  await form.getByLabel('IFSC').fill('HDFC0001234');
  await form.getByLabel('Your LinkUp369 password').fill(free.password);
  await form.getByRole('button', { name: 'Send for checking' }).click();
  await expect(form.getByRole('alert')).toContainText('not the same');
  await form.getByLabel('Account number again').fill('50100012345678');
  await form.getByRole('button', { name: 'Send for checking' }).click();
  await expect(free.page.getByTestId('bank-details')).toContainText('ending 5678 waits for our check');

  // Compliance opens the full number with a reason, and accepts.
  await comp.page.goto('/admin/finance?tab=accounts');
  const payee = comp.page.getByTestId('payee').filter({ hasText: `e2e.ff.${tag}` });
  await expect(payee).not.toContainText('50100012345678');
  await payee.getByRole('textbox', { name: /^Show full number/ }).fill('Compare with the cheque');
  await payee.getByRole('button', { name: 'Show full number' }).click();
  await expect(payee.getByTestId('revealed')).toContainText('50100012345678');
  await payee.getByRole('textbox', { name: /^Accept/ }).fill('Cheque seen');
  await payee.getByRole('button', { name: 'Accept', exact: true }).click();
  await expect(comp.page.getByText('Accepted. The person is told by email.')).toBeVisible();

  // Prepare, approve, release: three people.
  await prep.page.goto('/admin');
  await prep.page.getByRole('navigation', { name: 'Staff menu' }).getByRole('link', { name: 'Finance' }).click();
  await prep.page.getByRole('navigation', { name: 'Finance pages' }).getByRole('link', { name: 'Payouts' }).click();
  await expect(prep.page.getByText('Real payouts are off.')).toBeVisible();
  const make = prep.page.getByRole('form', { name: 'Prepare a batch' });
  await make.getByRole('combobox', { name: 'Pay', exact: true }).selectOption('freelancer');
  await make.getByLabel('Note').fill(`Rehearsal ${tag}`);
  await make.getByRole('button', { name: 'Prepare a batch' }).click();
  const batch = (p: Page) => p.getByTestId('batch').filter({ hasText: `Rehearsal ${tag}` });
  await expect(batch(prep.page)).toContainText('₹720');
  await expect(batch(prep.page)).toContainText('Another person approves it');
  await ok.page.goto('/admin/finance?tab=payouts');
  await batch(ok.page).getByRole('textbox', { name: /^Approve/ }).fill('Checked');
  await batch(ok.page).getByRole('button', { name: 'Approve' }).click();
  await expect(batch(ok.page)).toContainText('A third person releases it');
  await rel.page.goto('/admin/finance?tab=payouts');
  await expect(rel.page.getByRole('link', { name: 'Turn it on' })).toBeVisible();
  await post(rel, '/api/access/activation', { hours: 1, reason: 'release', code: rel.recovery[0] });
  await rel.page.reload();
  await batch(rel.page).getByRole('textbox', { name: /^Release/ }).fill('Released');
  await batch(rel.page).getByRole('button', { name: /^Release/ }).click();
  await expect(batch(rel.page)).toContainText('Paid, not on the bank statement yet');

  // The bank statement settles it; the Freelancer sees it; the books match.
  await prep.page.goto('/admin/finance?tab=payouts');
  await prep.page.getByRole('region', { name: 'Bank statement' }).getByRole('button', { name: 'Import' }).click();
  await expect(prep.page.getByText('Statement imported.')).toBeVisible();
  await expect(batch(prep.page)).toContainText('Finished');
  await prep.page.goto('/admin/finance');
  await expect(prep.page.getByTestId('no-differences')).toBeVisible();
  await prep.page.goto('/admin/finance?tab=ledger');
  await expect(prep.page.getByTestId('balances').getByRole('row', { name: /^Tax withheld/ })).toContainText('₹80');
  await free.page.goto('/freelancer');
  const mine = free.page.getByTestId('my-payouts');
  await expect(mine).toContainText('₹720');
  await expect(mine).toContainText('Test, not real money');
  await expect(mine).toContainText('₹80 tax withheld');
  for (const p of [free, prep, owner]) await p.page.close();
});

test('every Finance tab opens and fits the screen', async ({ browser }, info) => {
  test.setTimeout(60_000);
  const tag = `${info.project.name}${Date.now()}`.toLowerCase();
  const { page } = await person(browser, `e2e.fv.${tag}`, 'finance_preparer');
  await page.goto('/admin/finance');
  const menu = page.getByRole('navigation', { name: 'Finance pages' });
  for (const [tab, heading] of [['Checks', 'Backups and jobs'], ['Payouts', 'Who is owed'], ['Ledger', 'Balances'], ['Suppliers', 'Owed to suppliers'], ['Months', 'Finance months'], ['Settings', 'Settings']] as const) {
    await menu.getByRole('link', { name: tab }).click();
    await expect(page.getByRole('heading', { level: 2, name: heading })).toBeVisible();
    await fits(page);
  }
});
