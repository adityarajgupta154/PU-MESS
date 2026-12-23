import { expect, test } from '@playwright/test';

/** Every button here used to call a Cloud Function that is not deployed. */
async function signIn(page, name) {
  await page.goto('/login');
  await page.getByLabel(/Parul University email/i).fill(`${name}@paruluniversity.ac.in`);
  await page.getByLabel(/^Password/i).fill('emulator-only-password');
  await page
    .getByRole('button', { name: /sign in/i })
    .last()
    .click();
  await page.waitForURL(/dashboard|admin/);
}

test.beforeEach(({ request }) => request.get('/__test/reset?demo'));

test('a hostel admin lands on a usable page and manages only the own hostel', async ({ page }) => {
  await signIn(page, 'keeper');
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/admin\/overview/);
  await page.goto('/admin/menus');
  await page.getByRole('button', { name: 'All Boys' }).click();
  await page.getByRole('button', { name: 'Save menu' }).click();
  await expect(page.getByText(/You are not assigned to manage/)).toBeVisible();
});

test('menus: save, delete, and change meal times', async ({ page }) => {
  await signIn(page, 'warden');
  await page.goto('/admin/menus');
  await page.getByLabel(/Dishes/).fill('Rajma, Rice');
  await page.getByRole('button', { name: 'Save menu' }).click();
  await expect(page.getByText('Menu saved (1 hostel)')).toBeVisible();

  await page.getByRole('button', { name: 'Delete selected' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete menu' }).click();
  await expect(page.getByText('Menu deleted (1 hostel)')).toBeVisible();

  // The demo has lunch switched off; the form must show that before it is saved again.
  const enabled = page.getByLabel(/Meal enabled/);
  await expect(enabled).not.toBeChecked();
  await enabled.check();
  await page.getByLabel(/Start time/).fill('11:15');
  await page.getByRole('button', { name: 'Save meal timing' }).click();
  await expect(page.getByText('Meal timing updated')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(/Start time/)).toHaveValue('11:15');
  await expect(enabled).toBeChecked();
});

test('hostels: switch off and on', async ({ page }) => {
  await signIn(page, 'warden');
  await page.goto('/admin/hostels');
  await page.getByRole('button', { name: 'Disable' }).click();
  await expect(page.getByText('Shastri Bhawan-A disabled')).toBeVisible();
  await page.getByRole('button', { name: 'Enable' }).click();
  await expect(page.getByText('Shastri Bhawan-A enabled')).toBeVisible();
});

test('students: allowlist, role, suspend, and reactivate', async ({ page }) => {
  await signIn(page, 'warden');
  await page.goto('/admin/students');
  await page.getByPlaceholder(/26UG050693/).fill('26UG900001,Demo\n26UG900002,26UG900003\nwrong');
  await page.getByRole('button', { name: 'Upload allowlist' }).click();
  await expect(page.getByText('Allowlist updated (3 valid)')).toBeVisible();
  await expect(page.getByText('1 invalid rows skipped.')).toBeVisible();

  await page.getByLabel('User UID').fill('bharat');
  await page.getByRole('button', { name: 'Save role claim' }).click();
  await expect(page.getByText('Role updated')).toBeVisible();

  const asha = page.locator('div', { has: page.getByText('asha', { exact: true }) }).last();
  const row = asha.locator('xpath=ancestor-or-self::div[.//button][1]');
  await row.getByRole('button', { name: 'Suspend' }).click();
  await expect(page.getByText('Student marked suspended')).toBeVisible();
  await row.getByRole('button', { name: 'Reactivate' }).click();
  await expect(page.getByText('Student marked verified')).toBeVisible();
});

test('reports: dismiss one, hide the photo of another', async ({ page }) => {
  await signIn(page, 'warden');
  await page.goto('/admin/reports');
  await expect(page.getByRole('button', { name: 'Dismiss' })).toHaveCount(2);
  await page.getByRole('button', { name: 'Dismiss' }).first().click();
  await expect(page.getByText('dismissed', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Hide content' }).click();
  await expect(page.getByText('resolved', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dismiss' })).toHaveCount(0);
});
