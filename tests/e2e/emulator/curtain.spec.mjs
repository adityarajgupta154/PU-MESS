import { expect, test } from '@playwright/test';

/** Records on every frame whether the curtain is drawn, and when. */
function watchCurtain() {
  window.curtainTimes = [];
  const check = () => {
    const curtain = document.getElementById('curtain');
    if (curtain && getComputedStyle(curtain).display !== 'none') {
      window.curtainTimes.push(performance.now());
    }
    requestAnimationFrame(check);
  };
  check();
}
const duration = (page) =>
  page.evaluate(() => (window.curtainTimes.at(-1) ?? 0) - (window.curtainTimes[0] ?? 0));

test('the curtain plays once per session and then leaves the page', async ({ page }) => {
  await page.addInitScript(watchCurtain);
  await page.goto('/');
  await expect(page.locator('#curtain')).toHaveCount(0);
  const played = await duration(page);
  expect(played).toBeGreaterThan(1000);
  expect(played).toBeLessThan(2500);

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForTimeout(300);
  expect(await duration(page)).toBe(0);
});

test('reduced motion skips the curtain', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(watchCurtain);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForTimeout(300);
  expect(await duration(page)).toBe(0);
});

test('a page that never gets ready is shown after about four seconds', async ({ page }) => {
  await page.route('**/assets/index-*.js', () => {}); // The app never arrives.
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForTimeout(2500);
  await expect(page.locator('html')).not.toHaveClass(/curtain-open/);
  await expect(page.locator('#curtain')).toHaveCount(0, { timeout: 4000 });
});
