import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parseEnrollmentCsv } = require('../../functions/lib/admin/index.js');

test('parseEnrollmentCsv deduplicates valid 26UG rows, ignores header, and skips invalid entries', () => {
  const csv = `enrollmentNumber
26UG050693, 26ug050693
26UG050694
25UG050693
bad-row
"26UG050695"`;

  const result = parseEnrollmentCsv(csv);
  assert.deepEqual(result.valid, ['26ug050693', '26ug050694', '26ug050695']);
  assert.deepEqual(result.invalid, ['25UG050693', 'bad-row']);
});
