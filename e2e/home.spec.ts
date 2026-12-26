/**
 * 0.11.0 home page redesign in a real browser (DEC-21): the banner search leads to the tour list with the search kept
 * in the address (0.13.0: active filters can be removed one at a time), holiday styles filter the list, a search with no match offers a custom trip, and on a phone the
 * browse links sit behind a menu button that works with the keyboard. 0.16.0 (DEC-26): colour modes, regions, symbols.
 * 0.18.0 (DEC-28): on a phone the banner search opens as a full-screen sheet; the globe shows real places only.
 * Must never: depend on tours another spec created (it works with any catalogue, including an empty one).
 */
import { expect, test } from '@playwright/test';

test('banner search, holiday styles and the empty search', async ({ page }, info) => {
  await page.goto('/');
  // 0.18.0: on a phone the classic layout opens the search as a full-screen sheet; 0.22.0 (DEC-32): the Quiet Trust
  // layout keeps the trip finder inline on every screen.
  if (info.project.name === 'mobile' && (await page.locator('details.search-sheet > summary').count())) await page.locator('details.search-sheet > summary').click();
  const search = page.getByRole('search', { name: 'Search tours' });
  await search.getByLabel('Where to').fill('zzqx-nowhere');
  await search.getByLabel('Travellers').selectOption('3');
  await search.getByRole('button', { name: 'Find journeys' }).click();
  await expect(page).toHaveURL(/\/tours\?q=zzqx-nowhere&(category=&)?month=&travellers=3$/);
  await expect(page.getByRole('status')).toContainText('0 tours match your search');
  const active = page.getByRole('list', { name: 'Active filters' });
  await expect(active.getByRole('link', { name: 'Remove filter: “zzqx-nowhere”' })).toBeVisible();
  await expect(active.getByRole('link', { name: 'Remove filter: 3 travellers' })).toBeVisible();
  await expect(page.getByText('No tour on sale matches this search yet.')).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: 'Plan a custom trip' })).toBeVisible();
  // 0.13.0: removing one filter keeps the others; the finder on the list shows what was asked.
  await active.getByRole('link', { name: 'Remove filter: “zzqx-nowhere”' }).click();
  await expect(page).toHaveURL(/\/tours\?travellers=3$/);
  await expect(page.getByRole('search', { name: 'Search tours' }).getByLabel('Travellers')).toHaveValue('3');
  // Removing a filter also clears it in the search form, so searching again does not bring it back.
  const finder = page.getByRole('search', { name: 'Search tours' });
  await finder.getByLabel('Length').selectOption('short');
  await finder.getByRole('button', { name: 'Search' }).click();
  await expect(page).toHaveURL(/length=short/);
  await page.getByRole('link', { name: 'Remove filter: Up to 3 nights' }).click();
  await expect(page).toHaveURL(/\/tours\?travellers=3$/);
  await expect(finder.getByLabel('Length')).toHaveValue('');
  await finder.getByRole('button', { name: 'Search' }).click();
  await expect(page).not.toHaveURL(/length=short/);

  await page.goto('/');
  // 0.17.0 (DEC-27): each holiday style has its own page with an introduction and its journeys.
  // 0.22.0 (DEC-32): in the Quiet Trust layout the styles sit under Custom trips.
  const styles = (await page.locator('#styles').count()) ? page.locator('#styles') : page.locator('#custom');
  await styles.getByRole('link', { name: /Honeymoon/ }).first().click();
  await expect(page).toHaveURL(/\/travel-styles\/honeymoon$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Honeymoon');
  await expect(page.getByRole('link', { name: 'Plan a custom trip' })).toBeVisible();
  await page.goto('/tours?style=Honeymoon');
  await expect(page.getByRole('navigation', { name: 'Holiday style' }).getByRole('link', { name: 'Honeymoon' })).toHaveAttribute('aria-current', 'page');
});

test('the menu button holds the browse links on a phone', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'phone layout only');
  await page.goto('/');
  const main = page.getByRole('navigation', { name: 'Main' });
  await expect(main.getByRole('link', { name: 'International' }).first()).toBeHidden();
  await main.getByText('Menu', { exact: true }).or(main.locator('summary')).first().click();
  await expect(main.locator('details.menu').getByRole('link', { name: 'International' })).toBeVisible();
  await main.locator('details.menu').getByRole('link', { name: 'International' }).click();
  await expect(page).toHaveURL(/\/tours\?category=international$/);
});

test('the configured homepage and reduced-motion mode keep content readable', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto('/');
  // 0.19.0 (DEC-29): the banner is the globe of places by default (Website setting hero_style); photographs otherwise.
  if (await page.locator('.e-hero').count()) {
    // 0.26.0 (DEC-36): the Earth banner (its own tests: earth.spec.ts) keeps its words and search readable.
    await expect(page.locator('.e-hero').getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('search', { name: 'Search tours' })).toBeVisible();
  } else if (await page.locator('.th-hero').count()) {
    // 0.22.0 (DEC-32): the Quiet Trust banner is one still photograph beside the trip finder.
    await expect(page.locator('.th-hero img').first()).toBeVisible();
    await expect(page.getByRole('search', { name: 'Search tours' })).toBeVisible();
  } else if (await page.locator('.wide-hero').count()) {
    await expect(page.locator('.wide-photo img')).toBeVisible();
    await expect(page.locator('.wide-explore')).toHaveAttribute('data-scroll', 'off');
  } else if ((await page.locator('.hero3').count()) > 0) {
    await expect(page.locator('canvas.world-globe-canvas')).toHaveAttribute('role', 'img');
    await expect(page.locator('canvas.world-globe-canvas')).toHaveAttribute('aria-label', /globe of the world/);
  } else await expect(page.locator('.hero2 img.photo').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'The meaning of 369' })).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const faded = await page.evaluate(() => [...document.querySelectorAll('main section')].filter((s) => getComputedStyle(s).opacity !== '1').length);
  expect(faded).toBe(0);
  await ctx.close();
});

test('0.16.0 light, dark and device modes: the choice applies at once and survives a reload', async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: 'dark' });
  const page = await ctx.newPage();
  await page.goto('/');
  const html = page.locator('html');
  // Default: follow the device (dark here).
  await expect(html).toHaveAttribute('data-mode', 'system');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  // 0.18.0: the switch sits in the header on wide screens and in the footer; both work the same.
  const modes = page.getByRole('group', { name: 'Colour mode' }).first();
  await modes.getByRole('button', { name: 'Light mode' }).click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await expect(modes.getByRole('button', { name: 'Light mode' })).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await modes.getByRole('button', { name: 'Match my device' }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await ctx.close();
});

test('0.16.0 browse by region: the region tab filters the journeys and can be removed', async ({ page }) => {
  await page.goto('/tours?region=Europe');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Europe');
  await expect(page.getByRole('navigation', { name: 'Region' }).getByRole('link', { name: 'Europe' })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('link', { name: 'Remove filter: Europe' }).click();
  await expect(page).toHaveURL(/\/tours$/);
});


test('Wide Open changes destination and hands the selected place to the current search', async ({ page }, info) => {
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/');
  // 0.22.0 (DEC-32): Wide Open is the classic layout's banner; it is tested only when that layout is chosen.
  test.skip((await page.locator('.wide-hero').count()) === 0, 'Wide Open banner not active (home_layout is not classic)');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/The world,\s*wide open\./);
  const showcase = page.locator('.wide-explore');
  await page.locator('.wide-actions').getByRole('link', { name: 'Explore destinations' }).click();
  const chooser = showcase.getByRole('group', { name: 'Choose a destination' });
  await expect(chooser).toBeVisible();
  if (info.project.name === 'desktop') {
    await expect(showcase).toHaveAttribute('data-scroll', 'on');
    await showcase.locator('.wide-track').evaluate((track) => {
      const stage = track.querySelector('.wide-stage') as HTMLElement;
      const offset = parseFloat(getComputedStyle(stage).top) || 0;
      const range = track.clientHeight - stage.offsetHeight;
      window.scrollTo({ top: window.scrollY + track.getBoundingClientRect().top - offset + range / 2, behavior: 'instant' });
    });
    await expect(chooser.getByRole('button', { name: 'Italy' })).toHaveAttribute('aria-pressed', 'true');
  }
  await chooser.getByRole('button', { name: 'Japan' }).click();
  await expect(showcase.getByRole('heading', { name: 'See the seasons change.' })).toBeVisible();
  const open = showcase.getByRole('link', { name: 'Find Japan journeys' });
  await open.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Where to')).toHaveValue('Japan');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  await open.click();
  await dialog.getByLabel('Travellers').selectOption('2');
  await dialog.getByRole('button', { name: 'Find journeys' }).click();
  await expect(page).toHaveURL(/\/tours\?q=Japan&month=&travellers=2$/);
});
