import { defineConfig } from '@playwright/test';

/** Signed-in browser tests. Start them with `npm run test:e2e:emulator`. */
export default defineConfig({
  testDir: './tests/e2e/emulator',
  workers: 1, // Tests share one emulator database.
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    channel: 'chrome',
    viewport: { width: 360, height: 740 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  },
  webServer: {
    command: 'node tests/e2e/emulator/serve.mjs',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
