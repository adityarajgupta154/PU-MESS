/**
 * Dropped frames while scrolling, on a phone-sized page with a 4x slower CPU.
 *   npm run emulators -- --only auth,firestore       (terminal 1)
 *   node tests/e2e/emulator/serve.mjs dist-emulator  (terminal 2)
 *   node tests/perf/scroll.mjs                       (terminal 3)
 */
import { chromium } from '@playwright/test';

const BASE = 'http://127.0.0.1:5173';
await fetch(`${BASE}/__test/reset?demo`);

const browser = await chromium.launch({ channel: 'chrome' });

async function open(uid) {
  const context = await browser.newContext({
    viewport: { width: 360, height: 740 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  await page.route('https://res.cloudinary.com/**', (route) => route.abort());
  await page.addInitScript(() => sessionStorage.setItem('pu_mess_curtain', '1'));
  await page.goto(`${BASE}/login`);
  await page.getByLabel(/Parul University email/i).fill(`${uid}@paruluniversity.ac.in`);
  await page.getByLabel(/^Password/i).fill('emulator-only-password');
  await page
    .getByRole('button', { name: /sign in/i })
    .last()
    .click();
  await page.waitForURL(/dashboard|admin/);
  return page;
}

async function measure(name, page) {
  await page.waitForTimeout(800);
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await browser.startTracing(page, { categories: ['cc', 'benchmark', 'toplevel'] });
  const height = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  for (const direction of [-1, 1]) {
    await session.send('Input.synthesizeScrollGesture', {
      x: 180,
      y: 370,
      yDistance: direction * Math.min(height, 6000),
      speed: 3000,
      gestureSourceType: 'mouse',
    });
  }
  const { traceEvents } = JSON.parse((await browser.stopTracing()).toString());
  await session.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const frames = traceEvents
    .filter((e) => e.name === 'PipelineReporter' && e.args?.frame_reporter)
    .map((e) => e.args.frame_reporter)
    .filter((f) => f.scroll_state !== 'SCROLL_NONE');
  const dropped = frames.filter((f) => f.state === 'STATE_DROPPED' && f.affects_smoothness);
  const blank = frames.filter((f) => f.has_missing_content);
  console.log(
    `${name}: ${height} px, ${frames.length} frames, ${dropped.length} dropped, ${blank.length} with unpainted parts`,
  );
}

const student = await open('asha');
await measure('Home', student);
await student.goto(`${BASE}/reviews/today`);
const more = student.getByRole('button', { name: 'Show more comments' });
await more.click();
await student.getByText('Comment 30:').waitFor();
await measure('Reviews and meal detail, 40 comments', student);

const admin = await open('warden');
await admin.goto(`${BASE}/admin/reviews`);
await admin.getByText('Bharat').first().waitFor();
await measure('Admin photos', admin);
await admin.goto(`${BASE}/admin/approvals`);
await admin.getByText('Fresher1').first().waitFor();
await measure('Admin approvals', admin);
await browser.close();
