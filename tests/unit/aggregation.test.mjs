import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { computeMenuAggregates, aggregatesEqual } = require('../../functions/lib/reviews/aggregation.js');
const { hasProfanity } = require('../../functions/lib/lib/profanity.js');

test('computeMenuAggregates computes exact averages and ignores hidden/cross-hostel reviews', () => {
  const reviews = [
    { hostelId: 'shastri-bhawan-a', status: 'visible', taste: 5, appearance: 4, freshness: 5 }, // overall 4.6667
    { hostelId: 'shastri-bhawan-a', status: 'visible', taste: 3, appearance: 2, freshness: 3 }, // overall 2.6667
    { hostelId: 'shastri-bhawan-a', status: 'hidden', taste: 1, appearance: 1, freshness: 1 }, // excluded
    { hostelId: 'shastri-bhawan-b', status: 'visible', taste: 1, appearance: 1, freshness: 1 }, // wrong hostel
  ];

  const first = computeMenuAggregates(reviews, 'shastri-bhawan-a');
  const second = computeMenuAggregates(reviews, 'shastri-bhawan-a');

  // Idempotent
  assert.equal(aggregatesEqual(first, second), true);
  assert.deepEqual(first, {
    ratingAvg: 3.67,
    ratingCount: 2,
    tasteAvg: 4,
    appearanceAvg: 3,
    freshnessAvg: 4,
  });
});

test('editing and hiding reviews updates aggregates cleanly down to zero', () => {
  const edited = [
    { hostelId: 'shastri-bhawan-a', status: 'visible', taste: 4, appearance: 4, freshness: 4 },
  ];
  assert.deepEqual(computeMenuAggregates(edited, 'shastri-bhawan-a'), {
    ratingAvg: 4,
    ratingCount: 1,
    tasteAvg: 4,
    appearanceAvg: 4,
    freshnessAvg: 4,
  });

  const hidden = [
    { hostelId: 'shastri-bhawan-a', status: 'hidden', taste: 4, appearance: 4, freshness: 4 },
  ];
  assert.deepEqual(computeMenuAggregates(hidden, 'shastri-bhawan-a'), {
    ratingAvg: 0,
    ratingCount: 0,
    tasteAvg: 0,
    appearanceAvg: 0,
    freshnessAvg: 0,
  });
});

test('server-side profanity mirror catches abusive text and allows clean feedback', () => {
  assert.equal(hasProfanity('this is bhenchod terrible'), true);
  assert.equal(hasProfanity('sh1t dal today'), true);
  assert.equal(hasProfanity('Rotis were soft and warm today!'), false);
  assert.equal(hasProfanity(''), false);
});
