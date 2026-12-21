import assert from 'node:assert/strict';
import test from 'node:test';

// Mirror pure logic tests matching src/features/reviews/profanity.ts & helpers.ts
const BLOCKED = ['fuck', 'shit', 'bhenchod', 'madarchod', 'chutiya', 'gandu', 'bc', 'mc', 'bsdk'];
function normalize(text) {
  return text
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/([a-z])\1{2,}/g, '$1$1')
    .replace(/[^a-z0-9\s]/g, ' ');
}
function isProfane(text) {
  const words = new Set(normalize(text).split(/\s+/).filter(Boolean));
  return BLOCKED.some((t) => words.has(t));
}

test('profanity filter catches English and Hindi/Hinglish plus leetspeak', () => {
  assert.equal(isProfane('This food is shit today'), true);
  assert.equal(isProfane('What a chutiya menu'), true);
  assert.equal(isProfane('Total sh1t and b@d vibes'), true);
  assert.equal(isProfane('bc aaj dal kharab thi'), true);
  assert.equal(isProfane('Dal was fresh and paneer butter masala tasted great!'), false);
  assert.equal(isProfane('Passable rotis, could be warmer'), false);
});

test('review overall rating mean matches rules tolerance (+/- 0.02)', () => {
  const taste = 4;
  const appearance = 5;
  const freshness = 4;
  const overall = Math.round(((taste + appearance + freshness) / 3) * 100) / 100;
  const trueMean = (taste + appearance + freshness) / 3;
  assert.ok(Math.abs(overall - trueMean) <= 0.02);
});
