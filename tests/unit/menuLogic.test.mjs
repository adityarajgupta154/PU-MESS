import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSampleMenuPayload } from '../../scripts/seedSampleMenus.mjs';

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

function verdictFromVotes({ likeCount, dislikeCount, status = 'available' }) {
  if (status === 'not_served') return 'not_served';
  if (status === 'finished') return 'finished';
  const total = likeCount + dislikeCount;
  if (total < 5) return 'not_enough';
  const pct = Math.round((likeCount / total) * 100);
  if (pct >= 75) return 'great';
  if (pct >= 50) return 'okay';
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
  assert.equal(configs.length, 9);
  assert.equal(menus.length, 9);
  assert.equal(menus.some((m) => m.mealType === 'evening_snacks'), false);

  const shastriLunch = menus.find((m) => m.id === '2026-12-21_shastri-bhawan-a_lunch');
  const shastriBLunch = menus.find((m) => m.id === '2026-12-21_shastri-bhawan-b_lunch');
  assert.ok(shastriLunch && shastriBLunch);
  assert.equal(shastriLunch.menuGroupId, shastriBLunch.menuGroupId);
  assert.notEqual(shastriLunch.hostelId, shastriBLunch.hostelId);
});

test('Should I go? verdict uses like percentage thresholds (75%+, 50-74%, <50%, <5 votes)', () => {
  assert.equal(verdictFromVotes({ likeCount: 5, dislikeCount: 0 }), 'great'); // 100%
  assert.equal(verdictFromVotes({ likeCount: 6, dislikeCount: 2 }), 'great'); // 75%
  assert.equal(verdictFromVotes({ likeCount: 3, dislikeCount: 2 }), 'okay'); // 60%
  assert.equal(verdictFromVotes({ likeCount: 3, dislikeCount: 3 }), 'okay'); // 50%
  assert.equal(verdictFromVotes({ likeCount: 2, dislikeCount: 3 }), 'skip'); // 40%
  assert.equal(verdictFromVotes({ likeCount: 0, dislikeCount: 10 }), 'skip'); // 0%
  assert.equal(verdictFromVotes({ likeCount: 4, dislikeCount: 0 }), 'not_enough'); // < 5
  assert.equal(verdictFromVotes({ likeCount: 2, dislikeCount: 0 }), 'not_enough'); // < 5
  assert.equal(verdictFromVotes({ likeCount: 0, dislikeCount: 0 }), 'not_enough'); // 0
  assert.equal(verdictFromVotes({ likeCount: 10, dislikeCount: 0, status: 'finished' }), 'finished');
  assert.equal(verdictFromVotes({ likeCount: 0, dislikeCount: 0, status: 'not_served' }), 'not_served');
});
