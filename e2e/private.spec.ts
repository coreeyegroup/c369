/**
 * Private Travel & Experiences (0.15.0, DEC-25) in a real browser (0.16.0, DEC-26: colour modes are tested in
 * home.spec.ts): the home page features the service, the private page shows every section from the Website settings, and a
 * private consultation request returns a reference without exposing anything back.
 * Must never: depend on tours or enquiries another spec created.
 */
import { expect, test } from '@playwright/test';

test('private travel featured on the home page and in the menu', async ({ page }, info) => {
  await page.goto('/');
  // 0.22.0 (DEC-32): the Quiet Trust layout shows a Privilege journeys band; the classic layout keeps its feature.
  if (await page.locator('#privilege-journeys').count()) {
    const band = page.locator('#privilege-journeys');
    await expect(band.getByRole('heading', { level: 2 })).toBeVisible();
    if (info.project.name !== 'mobile') await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Private travel' }).first()).toBeVisible();
    await band.getByRole('link', { name: 'Begin a privilege journey' }).click();
    await expect(page).toHaveURL(/\/private$/);
    return;
  }
  const feature = page.locator('section.private-feature');
  await expect(feature.getByRole('heading', { level: 2, name: 'Private Travel & Experiences' })).toBeVisible();
  await expect(feature.getByRole('list', { name: 'Our values' }).getByRole('listitem')).toHaveCount(4);
  await expect(feature.getByText('Private by nature. Considered in every detail.')).toBeVisible();
  if (info.project.name !== 'mobile') await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Private travel' }).first()).toBeVisible();
  await feature.getByRole('link', { name: 'Discover private travel' }).click();
  await expect(page).toHaveURL(/\/private$/);
});

test('the private travel page shows its sections and takes a consultation request', async ({ page }) => {
  await page.goto('/private');
  await expect(page.getByRole('heading', { level: 1, name: 'Private Travel & Experiences' })).toBeVisible();
  // 0.17.0 (DEC-27): headings and texts in travellers' words.
  for (const h of ['Overview', 'Our philosophy', 'What we arrange', 'Your privacy', 'How it starts', 'Start a conversation'])
    await expect(page.getByRole('heading', { level: 2, name: h })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Our values' })).toContainText('One person, start to finish');
  await expect(page.locator('ul.scope-list li')).toHaveCount(8);
  await expect(page.getByText(/licensed partners we work with/)).toBeVisible();

  const form = page.locator('form.consult-form');
  await form.getByLabel('Your name').fill('R. Menon');
  await form.getByLabel('Email', { exact: true }).fill('r.menon@example.com');
  await form.getByLabel('How should we reach you?').selectOption('whatsapp');
  await form.getByLabel(/What would you like/).selectOption('Villas, retreats and private stays');
  await form.getByLabel('Tell us about your journey').fill('A quiet family retreat with a private naturalist.');
  await form.getByRole('button', { name: 'Send my request' }).click();
  await expect(form.getByLabel('Tell us about your journey')).toBeVisible(); // consent not given: the browser keeps the form
  await form.getByRole('checkbox').check();
  await form.getByRole('button', { name: 'Send my request' }).click();
  const done = page.getByTestId('enquiry-done');
  await expect(done).toContainText(/Your reference P-[A-Z2-9]{7}/);
  await expect(page.locator('form.consult-form')).toHaveCount(0);
});
