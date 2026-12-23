import { expect, test } from '@playwright/test';

test('admin lists draw 20 rows at a time and admin pages stay reachable', async ({
  page,
  request,
}) => {
  await request.get('/__test/reset?demo');
  await page.goto('/login');
  await page.getByLabel(/Parul University email/i).fill('warden@paruluniversity.ac.in');
  await page.getByLabel(/^Password/i).fill('emulator-only-password');
  await page
    .getByRole('button', { name: /sign in/i })
    .last()
    .click();
  await page.waitForURL(/dashboard|admin/);

  await page.goto('/admin/approvals');
  await expect(
    page.getByRole('heading', { name: 'Pending first-year approvals (60)' }),
  ).toBeVisible();
  const rows = page.getByRole('button', { name: 'Approve', exact: true });
  await expect(rows).toHaveCount(20);
  await page.getByRole('button', { name: 'Show more (40 left)' }).click();
  await expect(rows).toHaveCount(40);
});

test('an unknown address shows a plain page with a way home', async ({ page }) => {
  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await expect(page.locator('main a[href^="/admin"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Go to home' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('See today');
});
