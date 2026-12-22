/**
 * Generates crisp PNG PWA icons from public/icons/logo.svg and logo-maskable.svg
 * using the installed Playwright Chromium browser (zero extra dependencies).
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const iconsDir = path.resolve('public/icons');
const regularSvg = fs.readFileSync(path.join(iconsDir, 'logo.svg'), 'utf8');
const maskableSvg = fs.readFileSync(path.join(iconsDir, 'logo-maskable.svg'), 'utf8');

const targets = [
  { file: 'icon-192.png', size: 192, svg: regularSvg },
  { file: 'icon-512.png', size: 512, svg: regularSvg },
  { file: 'icon-maskable-512.png', size: 512, svg: maskableSvg },
  { file: 'apple-touch-icon.png', size: 180, svg: regularSvg },
];

const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const target of targets) {
    const page = await browser.newPage({ viewport: { width: target.size, height: target.size } });
    await page.setContent(
      `<!DOCTYPE html><html><body style="margin:0;padding:0;overflow:hidden;background:#812F35;">${target.svg.replace(/width="512" height="512"/, `width="${target.size}" height="${target.size}"`)}</body></html>`,
    );
    await page.screenshot({
      path: path.join(iconsDir, target.file),
      omitBackground: target.file !== 'icon-maskable-512.png' && target.file !== 'apple-touch-icon.png',
    });
    await page.close();
    console.log(`Generated ${target.file} (${target.size}x${target.size})`);
  }
} finally {
  await browser.close();
}
