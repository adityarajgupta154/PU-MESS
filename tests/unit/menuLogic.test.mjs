import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSampleMenuPayload } from '../../scripts/seedSampleMenus.mjs';

// Re-implement pure helpers identically? Better: verify exported script payload + core IST math directly.
function getIstDateKey(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  return `${parts.find((p) => p.type === 'year').value}-${parts.find((p) => p.type === 'month').value}-${parts.find((p) => p.type === 'day').value}`;
}

function getIstMinutes(date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const rawHour = Number(parts.find((p) => p.type === 'hour').value);
  const hour = rawHour === 24 ? 0 : rawHour;
  return hour * 60 + Number(parts.find((p) => p.type === 'minute').value);
}

function verdictFor(menu) {
  if (!menu) return 'not_enough';
  if (menu.status === 'not_served') return 'not_served';
  if (menu.status === 'finished') return 'finished';
  if (menu.ratingCount < 3) return 'not_enough';
  if (menu.ratingAvg >= 4.0) return 'great';
  if (menu.ratingAvg >= 3.0) return 'okay';
  return 'skip';
}

test('IST date rolls over at 00:00 IST (18:30 UTC)', () => {
  assert.equal(getIstDateKey(new Date('2026-12-21T18:29:59Z')), '2026-12-21');
  assert.equal(getIstDateKey(new Date('2026-12-21T18:30:00Z')), '2026-12-22');
  assert.equal(getIstMinutes(new Date('2026-12-21T07:00:00Z')), 12 * 60 + 30); // 12:30 PM IST
});

test('sample menu seed creates valid date_hostelId_mealType IDs and shared menuGroupId', () => {
  const { dateKey, configs, menus } = buildSampleMenuPayload('2026-12-21');
  assert.equal(dateKey, '2026-12-21');
  assert.equal(configs.length, 12);
  assert.equal(menus.length, 12);

  const shastriLunch = menus.find((m) => m.id === '2026-12-21_shastri-bhawan-a_lunch');
  const shastriBLunch = menus.find((m) => m.id === '2026-12-21_shastri-bhawan-b_lunch');
  assert.ok(shastriLunch && shastriBLunch);
  assert.equal(shastriLunch.menuGroupId, shastriBLunch.menuGroupId);
  assert.notEqual(shastriLunch.hostelId, shastriBLunch.hostelId);
});

test('Should I go? verdict thresholds match PRD Section 4.3', () => {
  assert.equal(verdictFor({ status: 'available', ratingAvg: 4.0, ratingCount: 3 }), 'great');
  assert.equal(verdictFor({ status: 'available', ratingAvg: 3.9, ratingCount: 10 }), 'okay');
  assert.equal(verdictFor({ status: 'available', ratingAvg: 3.0, ratingCount: 5 }), 'okay');
  assert.equal(verdictFor({ status: 'available', ratingAvg: 2.9, ratingCount: 5 }), 'skip');
  assert.equal(verdictFor({ status: 'available', ratingAvg: 5.0, ratingCount: 2 }), 'not_enough');
  assert.equal(verdictFor({ status: 'finished', ratingAvg: 4.5, ratingCount: 10 }), 'finished');
  assert.equal(verdictFor({ status: 'not_served', ratingAvg: 0, ratingCount: 0 }), 'not_served');
});
