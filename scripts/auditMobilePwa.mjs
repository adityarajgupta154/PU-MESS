/**
 * Automated mobile-first viewport overflow & input font-size audit against built dist/.
 * Checks 360x640, 390x844, 412x915, 768x1024, 640x360, and 844x390 across public & admin-login routes.
 */
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';

const VIEWPORTS = [
  { name: '360x640-portrait', width: 360, height: 640 },
  { name: '390x844-portrait', width: 390, height: 844 },
  { name: '412x915-portrait', width: 412, height: 915 },
  { name: '768x1024-tablet', width: 768, height: 1024 },
  { name: '640x360-landscape', width: 640, height: 360 },
  { name: '844x390-landscape', width: 844, height: 390 },
];

const ROUTES = ['/', '/login', '/admin/login', '/privacy', '/rules', '/offline.html'];
const BASE_URL = 'http://127.0.0.1:4201';

const server = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', '4201', '--strictPort'], {
  shell: true,
  stdio: 'ignore',
});

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error('Preview server did not start in time.');
}

try {
  await waitForServer(BASE_URL);
  const browser = await chromium.launch({ channel: 'chrome' });
  const failures = [];

  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await context.newPage();

    for (const route of ROUTES) {
      await page.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle' });
      const report = await page.evaluate(() => {
        const overflow =
          document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
        const smallInputs = Array.from(document.querySelectorAll('input, select, textarea'))
          .filter((el) => {
            const style = window.getComputedStyle(el);
            return style.display !== 'none' && style.visibility !== 'hidden' && el.getBoundingClientRect().width > 0;
          })
          .map((el) => ({
            tag: el.tagName,
            type: el.getAttribute('type') || '',
            fontSize: parseFloat(window.getComputedStyle(el).fontSize),
          }))
          .filter((item) => item.fontSize < 16);
        return {
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
          overflow,
          smallInputs,
        };
      });

      if (report.overflow) {
        failures.push(`OVERFLOW ${vp.name} ${route}: ${report.scrollWidth} > ${report.clientWidth}`);
      }
      if (vp.width <= 640 && report.smallInputs.length > 0) {
        failures.push(`SMALL_INPUT ${vp.name} ${route}: ${JSON.stringify(report.smallInputs)}`);
      }
    }
    await context.close();
  }

  await browser.close();
  if (failures.length > 0) {
    console.error('AUDIT FAILURES:\n' + failures.join('\n'));
    process.exitCode = 1;
  } else {
    console.log(
      `PASS: Zero horizontal overflow & >=16px inputs across ${VIEWPORTS.length} viewports x ${ROUTES.length} routes (${VIEWPORTS.length * ROUTES.length} checks).`,
    );
  }
} finally {
  server.kill();
}
