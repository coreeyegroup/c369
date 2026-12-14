/**
 * 0.15.0 noir and gold redesign with Private Travel & Experiences (DEC-25) in a real browser: the dark theme is the
 * default, the home page features the service, the private page shows every section from the Website settings, and a
 * private consultation request returns a reference without exposing anything back.
 * Must never: depend on tours or enquiries another spec created.
 */
import { expect, test } from '@playwright/test';

test('noir theme by default, private travel featured on the home page and in the menu', async ({ page }, info) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'noir');
  const feature = page.locator('section.private-feature');
  await expect(feature.getByRole('heading', { level: 2, name: 'Private Travel & Experiences' })).toBeVisible();
  await expect(feature.getByRole('list', { name: 'Our values' }).getByRole('listitem')).toHaveCount(6);
  await expect(feature.getByText('Private by nature. Considered in every detail.')).toBeVisible();
  if (info.project.name !== 'mobile') await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Private travel' }).first()).toBeVisible();
  await feature.getByRole('link', { name: 'Discover private travel' }).click();
  await expect(page).toHaveURL(/\/private$/);
});

test('the private travel page shows its sections and takes a consultation request', async ({ page }) => {
  await page.goto('/private');
  await expect(page.getByRole('heading', { level: 1, name: 'Private Travel & Experiences' })).toBeVisible();
  for (const h of ['Overview', 'Our philosophy', 'Scope of arrangements', 'Privacy & discretion', 'Private engagement', 'Private consultation'])
    await expect(page.getByRole('heading', { level: 2, name: h })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Our values' })).toContainText('Continuity');
  await expect(page.locator('ul.scope-list li')).toHaveCount(10);
  await expect(page.getByText(/coordinated through authorised independent providers/)).toBeVisible();

  const form = page.locator('form.consult-form');
  await form.getByLabel('Your name').fill('R. Menon');
  await form.getByLabel('Email', { exact: true }).fill('r.menon@example.com');
  await form.getByLabel('How should we reach you?').selectOption('whatsapp');
  await form.getByLabel(/Nature of the arrangement/).selectOption('Private stays and retreats');
  await form.getByLabel('Your requirements').fill('A quiet family retreat with a private naturalist.');
  await form.getByRole('button', { name: 'Request a private consultation' }).click();
  await expect(form.getByLabel('Your requirements')).toBeVisible(); // consent not given: the browser keeps the form
  await form.getByRole('checkbox').check();
  await form.getByRole('button', { name: 'Request a private consultation' }).click();
  const done = page.getByTestId('enquiry-done');
  await expect(done).toContainText(/Your reference P-[A-Z2-9]{7}/);
  await expect(page.locator('form.consult-form')).toHaveCount(0);
});
