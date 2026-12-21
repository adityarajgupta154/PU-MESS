import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { buildHostelRecords } from '../../scripts/seedHostels.mjs';

const require = createRequire(import.meta.url);
const { evaluateHostelCooldown } = require('../../functions/lib/hostels/index.js');

test('seed data contains exactly 40 unique hostels (21 boys, 19 girls)', () => {
  const records = buildHostelRecords();
  assert.equal(records.length, 40);

  const ids = new Set(records.map((r) => r.id));
  assert.equal(ids.size, 40, 'all hostel slug IDs must be unique');

  const boys = records.filter((r) => r.category === 'boys');
  const girls = records.filter((r) => r.category === 'girls');
  assert.equal(boys.length, 21);
  assert.equal(girls.length, 19);

  // Boys never overlap with girls
  const boyNames = new Set(boys.map((r) => r.name));
  for (const g of girls) {
    assert.equal(boyNames.has(g.name), false, `${g.name} must not appear in both categories`);
  }
});

test('Ratan Tata Bhawan-C (PG) is marked isPG and Ratan Tata Bhawan-A is in girls', () => {
  const records = buildHostelRecords();
  const rtc = records.find((r) => r.id === 'ratan-tata-bhawan-c-pg');
  assert.ok(rtc);
  assert.equal(rtc.category, 'boys');
  assert.equal(rtc.isPG, true);

  const rta = records.find((r) => r.id === 'ratan-tata-bhawan-a');
  assert.ok(rta);
  assert.equal(rta.category, 'girls');
  assert.equal(rta.isPG, false);
});

test('partial-text search matches within category only', () => {
  const records = buildHostelRecords();
  const girlsMatches = records.filter(
    (r) => r.category === 'girls' && r.name.toLowerCase().includes('teresa'),
  );
  assert.equal(girlsMatches.length, 4);

  const boysTeresa = records.filter(
    (r) => r.category === 'boys' && r.name.toLowerCase().includes('teresa'),
  );
  assert.equal(boysTeresa.length, 0);

  const boysShastri = records.filter(
    (r) => r.category === 'boys' && r.name.toLowerCase().includes('shastri'),
  );
  assert.equal(boysShastri.length, 3);
});

test('evaluateHostelCooldown enforces 30-day server-side change limit', () => {
  const now = Date.UTC(2026, 11, 21, 12, 0, 0);
  const tenDaysAgo = now - 10 * 24 * 60 * 60 * 1000;
  const thirtyOneDaysAgo = now - 31 * 24 * 60 * 60 * 1000;

  assert.equal(evaluateHostelCooldown(null, 30, now).allowed, true);
  assert.equal(evaluateHostelCooldown(tenDaysAgo, 30, now).allowed, false);
  assert.ok(evaluateHostelCooldown(tenDaysAgo, 30, now).nextEligibleMs > now);
  assert.equal(evaluateHostelCooldown(thirtyOneDaysAgo, 30, now).allowed, true);
});
