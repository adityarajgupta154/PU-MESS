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

test('on a phone the bottom navigation never covers a popup', async ({ page, request }) => {
  await request.get('/__test/reset?demo');
  await page.goto('/login');
  await page.getByLabel(/Parul University email/i).fill('asha@paruluniversity.ac.in');
  await page.getByLabel(/^Password/i).fill('emulator-only-password');
  await page
    .getByRole('button', { name: /sign in/i })
    .last()
    .click();
  await page.waitForURL(/dashboard/);
  // A trial click fails when something else lies on top of the button.
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Delete account' }).click();
  await page.getByRole('button', { name: 'Permanently delete' }).click({ trial: true });

  await page.goto('/reviews/today');
  await page.getByRole('button', { name: 'Report wrong photo' }).click();
  await page.getByRole('dialog').getByRole('button').last().click({ trial: true });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'See stats' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const covered = await page.evaluate(
    () => !document.elementFromPoint(180, innerHeight - 20)?.closest('[role="dialog"]'),
  );
  expect(covered).toBe(false);
});

test('an unknown address shows a plain page with a way home', async ({ page }) => {
  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await expect(page.locator('main a[href^="/admin"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Go to home' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('See today');
});
