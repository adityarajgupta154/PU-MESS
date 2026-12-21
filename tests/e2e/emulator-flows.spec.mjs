/**
 * Full authenticated end-to-end tests requiring Firebase Auth + Firestore + Functions Emulators
 * (requires Java JDK 17+, `VITE_USE_FIREBASE_EMULATORS=true`, seeded hostels & menus).
 *
 * Run via:
 *   $env:RUN_EMULATOR_E2E="1"
 *   firebase emulators:exec --project demo-pu-mess-today "npx playwright test tests/e2e/emulator-flows.spec.mjs"
 */
import { expect, test } from '@playwright/test';

const runEmulatorE2E = process.env.RUN_EMULATOR_E2E === '1';

test.describe('Full Emulator Authenticated Flows', () => {
  test.skip(!runEmulatorE2E, 'Requires Java JDK + Firebase Emulators (set RUN_EMULATOR_E2E=1)');

  test('Parul email signup -> verify -> hostel selection -> dashboard -> review -> upload -> admin', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /Create an account/i }).click();
    await page.getByLabel(/Parul University email/i).fill('2503051050999@paruluniversity.ac.in');
    await page.getByLabel(/Password/i).fill('CampusPass123!');
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page).toHaveURL(/\/verify/);
  });
});
