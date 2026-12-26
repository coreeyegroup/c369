/**
 * 0.26.0 the Earth home page in a real browser (DEC-36): the globe opens places inside the logo pin, answers to its
 * buttons, the keyboard and a press on a pin, and hands a place on sale to the search; without WebGL a still picture stands
 * in and the search still works; the page says nothing of the Member Program outside the header, menu and footer.
 * The visitor here asks for less motion, so the globe stands still between steps and each step is exact; one test (0.26.1)
 * watches the moving tour, because it once stopped for good on a slow computer.
 * Must never: depend on which tours other specs created.
 */
import { expect, test, type Page } from '@playwright/test';
import { FAMOUS_PLACES } from '../apps/web/lib/famous-places';

type Pin = { key: string; x: number; y: number; open: number; visible: boolean };
test.setTimeout(90_000); // computers without a graphics card draw the globe slowly
test.use({ contextOptions: { reducedMotion: 'reduce' } });

async function openGlobe(page: Page) {
  await page.goto('/');
  test.skip(!(await page.locator('.e-hero').count()), 'the Website setting home_layout shows another layout');
  await expect(page.locator('.e-hero.ready')).toBeVisible({ timeout: 20_000 });
}
const place = (page: Page) => page.locator('.e-stage').getAttribute('data-place');
const pins = (page: Page) => page.locator('.e-stage').evaluate((e) => (e as HTMLElement & { globe: { pins: () => Pin[] } }).globe.pins());

test('the globe: next place, keyboard, kinds of places and a press on a pin', async ({ page }) => {
  await openGlobe(page);
  const first = await place(page);
  expect(first).toBeTruthy();
  await page.getByRole('button', { name: 'Next place' }).click();
  await expect(page.locator('.e-stage')).not.toHaveAttribute('data-place', first ?? '');
  await expect(page.getByRole('button', { name: /the tour$/ })).toHaveCount(0); // nothing moves by itself, so nothing to pause

  const second = await place(page);
  await page.locator('canvas.e-earth').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.e-stage')).not.toHaveAttribute('data-place', second ?? '');

  await page.getByRole('button', { name: 'Beach' }).click();
  await expect(page.getByRole('button', { name: 'Beach' })).toHaveAttribute('aria-pressed', 'true');
  const beach = new Set(FAMOUS_PLACES.filter((p) => p.kinds?.includes('beach')).map((p) => p.key));
  for (let i = 0; i < 4; i++) {
    await expect.poll(async () => beach.has((await place(page)) ?? '')).toBe(true);
    await page.getByRole('button', { name: 'Next place' }).click();
  }
  await page.getByRole('button', { name: 'All places' }).click();

  // A pin that nothing covers opens exactly the place it stands for.
  let target: Pin | undefined;
  await expect
    .poll(async () => {
      for (const p of (await pins(page)).filter((q) => q.visible && q.open < 0.01)) {
        const free = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.classList.contains('e-earth') ?? false, [p.x, p.y]);
        const alone = (await pins(page)).every((q) => q.key === p.key || !q.visible || Math.hypot(q.x - p.x, q.y - p.y) > 40);
        if (free && alone) {
          target = p;
          return true;
        }
      }
      return false;
    })
    .toBe(true);
  await page.mouse.click(target!.x, target!.y);
  await expect(page.locator('.e-stage')).toHaveAttribute('data-place', target!.key);
});

test('a place with a trip on sale fills the search; any other leads to planning a trip', async ({ page }) => {
  await openGlobe(page);
  const card = page.locator('.e-card');
  // Places with a trip on sale come first in the tour.
  if (await card.getByRole('button', { name: 'See trips' }).count()) {
    await card.getByRole('button', { name: 'See trips' }).click();
    const words = await page.getByLabel('Where to').inputValue();
    expect(words).not.toBe('');
    await page.getByRole('search', { name: 'Search tours' }).getByRole('button', { name: 'Find journeys' }).click();
    await expect(page).toHaveURL(/\/tours\?q=/);
    await expect(page.getByRole('status')).not.toContainText(/^0 tours/);
  } else {
    await expect(card.getByRole('link', { name: 'Plan a trip here' })).toHaveAttribute('href', '/contact#plan');
  }
});

test.describe('for a visitor who has not asked for less motion', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });
  test('the tour goes on from place to place, also where the Earth is drawn slowly', async ({ page }) => {
    await openGlobe(page);
    const seen = new Set<string>();
    await expect
      .poll(async () => {
        const now = await place(page);
        if (now) seen.add(now);
        return seen.size;
      }, { timeout: 60_000, intervals: [400] })
      .toBeGreaterThan(3);
    await expect(page.getByRole('button', { name: 'Pause the tour' })).toBeVisible();
  });
});

test('without WebGL a still picture stands in and the search works', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith('webgl') ? null : (real as (...a: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof real;
  });
  await page.goto('/');
  test.skip(!(await page.locator('.e-hero').count()), 'the Website setting home_layout shows another layout');
  await expect(page.locator('img.e-still')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next place' })).toBeHidden();
  await page.getByLabel('Where to').fill('zzqx-nowhere');
  await page.getByRole('button', { name: 'Find journeys' }).click();
  await expect(page).toHaveURL(/\/tours\?q=zzqx-nowhere/);
});

test('the page keeps its sections, stays inside the screen and never mentions the Member Program in its body', async ({ page }) => {
  await page.goto('/');
  test.skip(!(await page.locator('.e-hero').count()), 'the Website setting home_layout shows another layout');
  const main = page.getByRole('main');
  for (const name of ['Choose how you want to travel. We look after the rest.', 'Made for the people you travel with.', 'What we commit to on every booking.', 'We sell and stand behind your trip. Licensed partners run it.', 'Talk it through with us before you decide anything.'])
    await expect(main.getByRole('heading', { name })).toBeVisible();
  expect(await main.innerText()).not.toMatch(/member program|commission|earn/i);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
