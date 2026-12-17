/**
 * 0.24.0 (DEC-34), build plan Phase 4 in the browser: the Developer opens the Members and Freelancers desks, switches
 * online enrolment on from the programme options, joins as a Member from /member/join (agreement shown, declarations
 * required) and sees on the desk that another person must approve it. Checkout offers the optional Member ID box.
 * The rules themselves are proven in apps/api/test/member-workspaces.test.ts.
 */
import { expect, test, type Page } from '@playwright/test';

async function devSignIn(page: Page, slot: number) {
  await page.goto('/developer/sign-in');
  await page.getByLabel('Member ID, mobile, email or user ID').fill(process.env.E2E_DEV_LOGIN!);
  await page.getByLabel('Password', { exact: true }).fill(process.env.E2E_DEV_PASSWORD!);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByLabel('Code from your authenticator app').fill(process.env.E2E_DEV_RECOVERY!.split(',')[slot]);
  await page.getByRole('button', { name: 'Confirm code' }).click();
  await expect(page).not.toHaveURL(/sign-in/);
}

test('Members desk, online enrolment and the second-person rule', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'one run is enough: it changes a shared setting');
  await devSignIn(page, 6);
  await page.goto('/admin/members');
  await expect(page.getByRole('heading', { name: 'Members', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Credited bookings' })).toBeVisible();
  const options = page.getByRole('region', { name: 'Programme options' });
  const row = options.getByRole('row', { name: /People can enrol as Members online/ });
  await row.getByRole('combobox').selectOption('true');
  await row.getByPlaceholder('Reason').fill('e2e: open enrolment');
  await row.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Option saved.')).toBeVisible();

  await page.goto('/member/join');
  await expect(page.getByRole('heading', { name: 'Join the Member Program' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Member agreement' })).toContainText('No entry fee');
  await page.getByRole('button', { name: 'Join the Member Program' }).click();
  await expect(page).toHaveURL(/\/member\/join/); // the browser stops at the unticked declarations
  for (const box of await page.getByRole('checkbox').all()) await box.check();
  await page.getByRole('button', { name: 'Join the Member Program' }).click();
  await expect(page.getByText('Your enrolment is recorded')).toBeVisible();

  await page.goto('/admin/members');
  const people = page.getByTestId('member-people');
  await expect(people).toContainText('E2E Developer');
  await expect(people).toContainText('Another person decides this.');

  await page.goto('/admin/freelancers');
  await expect(page.getByRole('heading', { name: 'Freelancers', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Assignments' })).toBeVisible();
});

test('a signed-out visitor is sent to sign in before joining', async ({ page }) => {
  await page.goto('/member/join');
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fmember%2Fjoin/);
});
