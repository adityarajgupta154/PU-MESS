import { expect, test } from '@playwright/test';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
let upload = 0;

async function signIn(page, uid) {
  await page.goto('/login');
  await page.getByLabel(/Parul University email/i).fill(`${uid}@paruluniversity.ac.in`);
  await page.getByLabel(/^Password/i).fill('emulator-only-password');
  await page
    .getByRole('button', { name: /sign in/i })
    .last()
    .click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
}

async function choosePhoto(page) {
  await page.locator('#food-photo-gallery-input').setInputFiles({
    name: 'plate.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect(page.getByAltText(/Preview of your/)).toBeVisible();
}

const rate = (page, label, stars) =>
  page
    .getByRole('radiogroup', { name: label })
    .getByRole('radio')
    .nth(stars - 1)
    .click();

async function rateAll(page) {
  await rate(page, 'Taste', 5);
  await rate(page, 'Appearance', 4);
  await rate(page, 'Freshness', 3);
}

const noSidewaysScroll = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.beforeEach(async ({ page, request }) => {
  await request.get('/__test/reset');
  await page.route('https://api.cloudinary.com/**', (route) => {
    const body = route.request().postData() ?? '';
    const folder = /name="folder"\s+(\S+)/.exec(body)?.[1];
    return route.fulfill({ json: { public_id: `${folder}/photo_${Date.now()}_${++upload}` } });
  });
  await page.route('https://res.cloudinary.com/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: PNG }),
  );
  await signIn(page, 'asha');
  await page.goto('/upload');
});

test('photo and review go live together and show on the dashboard', async ({ page }) => {
  await choosePhoto(page);
  await rateAll(page);
  await page
    .getByLabel(/Short comment/)
    .fill('Hot dal and soft roti, but the rice was a little dry');
  await expect(page.getByText('52/500')).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);
  await page.getByRole('button', { name: 'Post photo and review' }).click();

  await expect(page).toHaveURL(/\/menu\//);
  await expect(page.getByText('Photo by Asha')).toBeVisible();
  await expect(page.locator('p', { hasText: 'Hot dal and soft roti' }).first()).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);

  await page.goto('/dashboard');
  const card = page.getByRole('link', { name: /Hot dal and soft roti/ });
  await expect(card).toContainText('Photo by Asha');
  await expect(card).toContainText('4.0');
  const box = await card.boundingBox();
  expect(box.x + box.width, 'a long review must not widen the card').toBeLessThanOrEqual(360);
  expect(await noSidewaysScroll(page)).toBe(true);
});

test('skipping the review posts the photo and keeps the form open for later', async ({ page }) => {
  await choosePhoto(page);
  await page.getByRole('button', { name: 'Skip review for now' }).click();
  await expect(page.getByRole('heading', { name: 'Photo posted' })).toBeVisible();
  await expect(page).toHaveURL(/\/upload/);

  await rateAll(page);
  await page.getByRole('button', { name: 'Post review' }).click();
  await expect(page).toHaveURL(/\/menu\//);
  await expect(page.getByText('Photo by Asha')).toBeVisible();
});

test('a failed review keeps the photo and the typed text, and Retry saves it', async ({ page }) => {
  await choosePhoto(page);
  await page.getByRole('button', { name: 'Skip review for now' }).click();
  await rateAll(page);
  await page.getByLabel(/Short comment/).fill('Do not lose this');

  await page.route('**/api/comment-photo', (route) => route.abort());
  await page.getByRole('button', { name: 'Post review' }).click();
  await expect(page.getByText('Photo saved. Review not saved, tap Retry.')).toBeVisible();
  await expect(page.getByLabel(/Short comment/)).toHaveValue('Do not lose this');

  await page.unroute('**/api/comment-photo');
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page).toHaveURL(/\/menu\//);
  await expect(page.locator('p', { hasText: 'Do not lose this' }).first()).toBeVisible();
});

test('a lost server reply is retried with the same photo', async ({ page }) => {
  await choosePhoto(page);
  await rateAll(page);
  let lost = false;
  await page.route('**/api/register-image', async (route) => {
    if (lost) return route.continue();
    lost = true;
    await route.fetch();
    await route.abort();
  });
  await page.getByRole('button', { name: 'Post photo and review' }).click();
  await expect(page.getByRole('alert')).toContainText(/connection/i);
  await page.getByRole('button', { name: 'Post photo and review' }).click();
  await expect(page).toHaveURL(/\/menu\//);
});

test('missing stars are explained and a typed draft survives a reload', async ({ page }) => {
  await choosePhoto(page);
  await page.getByLabel(/Short comment/).fill('Typed before reload');
  await page.getByRole('button', { name: 'Post photo and review' }).click();
  await expect(page.getByRole('alert')).toContainText('Rate taste, appearance, and freshness');
  await page.reload();
  await expect(page.getByLabel(/Short comment/)).toHaveValue('Typed before reload');
});
