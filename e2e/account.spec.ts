/**
 * A visitor registers, lands on their account as a Customer, signs out, is refused the account page, signs in again.
 * Also: a wrong password shows an error, and the forms work with the keyboard alone.
 */
import { expect, test } from '@playwright/test';

const password = 'a long enough passphrase';

test('register, see account, sign out, sign in again', async ({ page }, info) => {
  const email = `e2e.${info.project.name}.${Date.now()}@example.test`;
  await page.goto('/register');
  await page.getByLabel('Your name').fill('E2E Visitor');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('link', { name: /^Customer/ })).toBeVisible();
  await page.goto('/account');
  await expect(page.getByRole('heading', { name: 'Your account' })).toBeVisible();
  await expect(page.getByTestId('roles')).toHaveText('Customer');

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/account');
  await expect(page).toHaveURL(/\/sign-in\?next=(%2F|\/)account$/);

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('not the password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toContainText('Email or password is wrong');

  // Keyboard only: type the password and press Enter.
  await page.getByLabel('Password').fill(password);
  await page.getByLabel('Password').press('Enter');
  await expect(page).toHaveURL(/\/account$/); // back to where the sign-in page was opened from
  await expect(page.getByRole('navigation', { name: 'Main' })).toContainText('E2E Visitor');
});

test('a sign-in link cannot send you to another site afterwards', async ({ page }, info) => {
  const email = `e2e.redirect.${info.project.name}.${Date.now()}@example.test`;
  await page.request.post('/api/auth/register', { data: { email, displayName: 'Redirect Check', password } });
  await page.request.post('/api/auth/logout');
  await page.goto('/sign-in?next=%2F%5Cevil.example');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});
