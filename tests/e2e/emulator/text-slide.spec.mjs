import { expect, test } from '@playwright/test';

const seenAnimations = (page) => page.evaluate(() => window.seenAnimations);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('pu_mess_curtain', '1');
    window.seenAnimations = [];
    addEventListener('animationstart', (event) => window.seenAnimations.push(event.animationName));
  });
});

test('home and sign-in texts slide sideways, mirrored on the way back', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/login$/);
  // The form can be used while the texts still move.
  await page.getByLabel(/Parul University email/i).fill('asha@paruluniversity.ac.in');
  await expect(page.locator('.text-slide')).toHaveCount(0);
  await expect(page.getByText(/See today’s food/)).toHaveCount(0);
  expect((await seenAnimations(page)).sort()).toEqual([
    'text-in-right',
    'text-in-right',
    'text-out-left',
    'text-out-left',
  ]);

  await page.evaluate(() => (window.seenAnimations = []));
  await page.goBack();
  await expect(page.getByRole('heading', { name: /See today’s food/ })).toBeVisible();
  await expect(page.locator('.text-slide')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  expect((await seenAnimations(page)).sort()).toEqual([
    'text-in-left',
    'text-in-left',
    'text-out-right',
    'text-out-right',
  ]);
});

test('other pages and reduced motion get no animation', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Privacy Policy' }).last().click();
  await expect(page).toHaveURL(/privacy/);
  await page.waitForTimeout(100);
  expect(await seenAnimations(page)).toEqual([]);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('link', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.waitForTimeout(100);
  expect(await seenAnimations(page)).toEqual([]);
});

test('a new page opens at its top', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => window.scrollTo(0, 400));
  await page.getByRole('link', { name: 'Privacy Policy' }).last().click();
  await expect(page).toHaveURL(/privacy/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.goBack();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
});
