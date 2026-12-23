/**
 * Signed-in load and navigation timings on a throttled phone profile.
 *   node tests/perf/measure.mjs [result.json]
 * Needs the emulators and `node tests/e2e/emulator/serve.mjs dist-emulator`.
 * Profile: Pixel 5, 4x CPU slowdown, Slow 4G (1.6 Mbps, 150 ms RTT, as in Lighthouse).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, devices } from '@playwright/test';

const ORIGIN = 'http://127.0.0.1:5173';
const PHOTO = fs.readFileSync('public/images/home/campus-bg.jpg');
const SLOW_4G = {
  offline: false,
  latency: 562.5,
  downloadThroughput: (1.6 * 1024 * 1024 * 0.9) / 8,
  uploadThroughput: (750 * 1024 * 0.9) / 8,
};
const SCREENS = {
  Home: { link: 'nav a[href="/dashboard"]', url: '/dashboard', ready: 'a[href^="/menu/"] h2' },
  Reviews: { link: 'nav a[href="/reviews/today"]', url: '/reviews/', ready: 'main h1' },
  Upload: { link: 'nav a[href="/upload"]', url: '/upload', ready: 'main h1' },
  Profile: { link: 'nav a[href="/profile"]', url: '/profile', ready: 'main h1' },
};

await fetch(`${ORIGIN}/__test/reset?demo`);
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pu-mess-perf-'));
const context = await chromium.launchPersistentContext(userDataDir, {
  channel: 'chrome',
  // A phone user agent matters: Firebase Auth loads extra Google scripts on phones.
  ...devices['Pixel 5'],
});
await context.route('https://res.cloudinary.com/**', (route) =>
  route.fulfill({ contentType: 'image/jpeg', body: PHOTO }),
);

const setup = await context.newPage();
await setup.goto(`${ORIGIN}/login`);
await setup.getByLabel(/Parul University email/i).fill('asha@paruluniversity.ac.in');
await setup.getByLabel(/^Password/i).fill('emulator-only-password');
await setup.getByRole('button', { name: /sign in/i }).last().click();
await setup.waitForURL(/dashboard/, { timeout: 30_000 });
await setup.waitForSelector(SCREENS.Home.ready);
await setup.waitForTimeout(3000); // Let the service worker finish installing.
await setup.close();

async function openThrottled({ emptyCache }) {
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  if (emptyCache) {
    await cdp.send('Network.clearBrowserCache');
    await cdp.send('Network.setBypassServiceWorker', { bypass: true });
  }
  await cdp.send('Network.emulateNetworkConditions', SLOW_4G);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.addInitScript(() => {
    window.__longTasks = 0;
    new PerformanceObserver((list) => {
      for (const task of list.getEntries()) window.__longTasks += Math.max(0, task.duration - 50);
    }).observe({ type: 'longtask', buffered: true });
  });
  return page;
}

async function load(options) {
  const page = await openThrottled(options);
  await page.goto(`${ORIGIN}/dashboard`, { waitUntil: 'commit' });
  await page.waitForSelector(SCREENS.Home.ready, { timeout: 45_000 });
  const mealsMs = await page.evaluate(() => Math.round(performance.now()));
  await page.waitForTimeout(1500);
  const details = await page.evaluate(() => {
    const files = performance.getEntriesByType('resource');
    return {
      firstPaintMs: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime),
      blockingMs: Math.round(window.__longTasks),
      waterfall: files.map((f) => ({
        name: f.name.replace(location.origin, '').replace(/\?.*/, '').slice(0, 90),
        startMs: Math.round(f.startTime),
        endMs: Math.round(f.responseEnd),
        kb: Math.round(f.transferSize / 102.4) / 10,
      })),
    };
  });
  return { page, mealsMs, ...details };
}

/** Time from tapping a link to its screen being drawn, and whether a placeholder was shown. */
function tap(page, { link, url, ready }) {
  return page.evaluate(
    ([linkSelector, path, readySelector]) =>
      new Promise((resolve, reject) => {
        const old = document.querySelector(readySelector);
        const start = performance.now();
        let placeholder = false;
        document.querySelector(linkSelector).dispatchEvent(
          new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }),
        );
        document.querySelector(linkSelector).click();
        const check = () => {
          const target = document.querySelector(readySelector);
          if (document.querySelector('main .skeleton-track')) placeholder = true;
          if (location.pathname.startsWith(path) && target && target !== old) {
            resolve({ ms: Math.round(performance.now() - start), placeholder });
          } else if (performance.now() - start > 20_000) reject(new Error(`${path} timed out`));
          else requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      }),
    [link, url, ready],
  );
}

const first = await load({ emptyCache: true });
const navigation = {};
for (const round of ['firstVisit', 'returnVisit']) {
  navigation[round] = {};
  for (const name of ['Reviews', 'Upload', 'Profile', 'Home']) {
    navigation[round][name] = await tap(first.page, SCREENS[name]);
    await first.page.waitForTimeout(1200);
  }
  navigation[round]['Meal detail'] = await tap(first.page, {
    link: 'main a[href*="_dinner"]',
    url: '/menu/',
    ready: 'main h1',
  });
  await first.page.waitForTimeout(1200);
  await tap(first.page, SCREENS.Home);
  await first.page.waitForTimeout(1200);
}
await first.page.close();

const reopened = await load({ emptyCache: false });
await context.close();
fs.rmSync(userDataDir, { recursive: true, force: true });

const summary = {
  firstLoad: { firstPaintMs: first.firstPaintMs, mealsMs: first.mealsMs, blockingMs: first.blockingMs },
  reopenedPwa: { firstPaintMs: reopened.firstPaintMs, mealsMs: reopened.mealsMs },
  navigation,
};
console.log(JSON.stringify(summary, null, 1));
if (process.argv[2]) {
  fs.writeFileSync(process.argv[2], JSON.stringify({ ...summary, waterfall: first.waterfall }, null, 1));
}
