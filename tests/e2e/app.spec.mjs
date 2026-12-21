import { expect, test } from '@playwright/test';

test.describe('PU Mess Today — Public, Auth Validation, Guards & Design System', () => {
  test('Welcome page renders cleanly without horizontal overflow', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: /See today’s food\. Know before you eat\./i }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'First-year student login' })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);
    expect(pageErrors).toEqual([]);
  });

  test('Login page validates Parul email and 26UG enrollment format inline', async ({ page }) => {
    await page.goto('/login');

    // Parul email check
    await page.getByLabel(/Parul University email/i).fill('outsider@gmail.com');
    await page.getByRole('textbox', { name: /Password/i }).fill('password123');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('@paruluniversity.ac.in');

    // Switch to First-year mode
    await page.getByRole('tab', { name: 'First-year' }).click();
    await page.getByLabel(/Enrollment number/i).fill('25UG050693');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('26UG followed by 6 digits');

    // Toggle password visibility
    const toggleBtn = page.getByRole('button', { name: 'Show password' });
    await toggleBtn.click();
    await expect(page.getByRole('textbox', { name: /Password/i })).toHaveAttribute('type', 'text');
  });

  test('Route guards redirect unauthenticated visitors from protected routes to /login', async ({
    page,
  }) => {
    for (const protectedPath of ['/dashboard', '/select-category', '/upload', '/admin/overview']) {
      await page.goto(protectedPath);
      await expect(page).toHaveURL(/\/login$/);
    }
  });

  test('Privacy and Community Rules pages load cleanly', async ({ page }) => {
    await page.goto('/privacy');
    await expect(page.getByRole('heading', { name: /How PU Mess Today protects/i })).toBeVisible();

    await page.goto('/rules');
    await expect(page.getByRole('heading', { name: 'Community Rules' })).toBeVisible();
  });

  test('Internal /_design showcase interactive states work at mobile & desktop', async ({
    page,
  }) => {
    await page.goto('/_design');
    await expect(
      page.getByRole('heading', { name: 'PU Mess Today Design System' }),
    ).toBeVisible();

    // Open and close bottom sheet / modal
    await page.getByRole('button', { name: 'Open sheet / modal' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: 'Close dialog' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();

    // Trigger toast
    await page.getByRole('button', { name: 'Success toast' }).click();
    await expect(page.getByText('Review posted')).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);
  });
});
