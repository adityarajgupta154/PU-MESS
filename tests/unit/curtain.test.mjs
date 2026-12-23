import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import test from 'node:test';

const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
// Browsers hash the script with plain line feeds, also when the file was saved on Windows.
const html = read('index.html').replaceAll('\r\n', '\n');

test('the Content-Security-Policy allows the curtain script, and only that inline script', () => {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  const hash = `'sha256-${createHash('sha256').update(scripts[0][1]).digest('base64')}'`;
  const csp = JSON.parse(read('vercel.json')).headers[0].headers[0].value;
  const scriptSrc = /script-src ([^;]+)/.exec(csp)[1];
  assert.ok(scriptSrc.includes(hash), `Put ${hash} in script-src in vercel.json`);
  assert.equal(scriptSrc.match(/sha256-/g).length, 1);
  assert.ok(!scriptSrc.includes('unsafe-inline'));
});
