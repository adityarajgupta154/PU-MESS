import { expect, test } from '@playwright/test';

const PROFILE_KEY = 'pu_mess_profile_v1';
const nav = (page) => page.getByRole('navigation', { name: 'Mobile navigation' });

async function signIn(page, uid = 'asha') {
  await page.getByLabel(/Parul University email/i).fill(`${uid}@paruluniversity.ac.in`);
  await page.getByLabel(/^Password/i).fill('emulator-only-password');
  await page
    .getByRole('button', { name: /sign in/i })
    .last()
    .click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
  await expect(page.getByText('Photo by Bharat')).toBeVisible();
}

test.beforeEach(async ({ page, request }) => {
  await request.get('/__test/reset?demo');
  await page.route('https://res.cloudinary.com/**', (route) => route.abort());
});

test('a returning student sees the meals before the server answers', async ({ page }) => {
  await page.goto('/login');
  await signIn(page);
  await page.route(/\/api\/|:9099|:8080/, () => {}); // Requests never finish.
  await page.goto('/dashboard');
  await expect(page.getByText('Photo by Bharat')).toBeVisible({ timeout: 3000 });
  await nav(page).getByRole('link', { name: 'Reviews' }).click();
  await expect(page.getByRole('heading', { name: 'Dinner', level: 1 })).toBeVisible();
});

test('signing out removes the saved profile and signing in works again', async ({ page }) => {
  await page.goto('/login');
  await signIn(page);
  await page.goto('/settings');
  // The sign-in page starts afresh, to prepare Google sign-in.
  const restarted = page.waitForEvent('load');
  await page.getByRole('button', { name: /sign out/i }).click();
  await restarted;
  await expect(page).toHaveURL(/\/login/);
  expect(await page.evaluate((key) => localStorage.getItem(key), PROFILE_KEY)).toBeNull();
  await signIn(page, 'bharat');
  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: 'Bharat' })).toBeVisible();
});

test('a made-up saved profile does not get past sign-in', async ({ page }) => {
  await page.goto('/login');
  await page.evaluate((key) => {
    const profile = {
      uid: 'asha',
      nickname: 'Fake',
      accountType: 'first_year',
      verificationStatus: 'verified',
      hostelId: 'shastri-bhawan-a',
      hostelCategory: 'boys',
      role: 'super_admin',
    };
    localStorage.setItem(key, JSON.stringify(profile));
  }, PROFILE_KEY);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login/);
  expect(await page.evaluate((key) => localStorage.getItem(key), PROFILE_KEY)).toBeNull();
});

test('a saved admin role does not open the admin pages for a student', async ({ page }) => {
  await page.goto('/login');
  await signIn(page);
  await page.evaluate((key) => {
    const profile = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify({ ...profile, role: 'super_admin' }));
  }, PROFILE_KEY);
  await page.goto('/admin/activity');
  await expect(page).toHaveURL(/\/dashboard/);
});

test('sections open with their tab highlighted and come back without a loading state', async ({
  page,
}) => {
  await page.goto('/login');
  await signIn(page);
  await nav(page).getByRole('link', { name: 'Reviews' }).click();
  await expect(page.getByRole('heading', { name: 'Dinner', level: 1 })).toBeVisible();
  await expect(nav(page).getByRole('link', { name: 'Reviews' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByText('Comment 3: fresh food')).toBeVisible();

  await nav(page).getByRole('link', { name: 'Home' }).click();
  await expect(page.getByText('Photo by Bharat')).toBeVisible();
  await nav(page).getByRole('link', { name: 'Reviews' }).click();
  await expect(page.getByRole('heading', { name: 'Dinner', level: 1 })).toBeVisible();
  await expect(page.getByLabel('Loading comments')).toHaveCount(0);
  await expect(page.getByText('Comment 3: fresh food')).toBeVisible();
});
