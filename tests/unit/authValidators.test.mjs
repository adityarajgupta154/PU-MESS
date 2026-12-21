import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  isParulEmail,
  isValidEnrollment,
  enrollmentToInternalEmail,
  validateNickname,
  isValidPassword,
} = require('../../functions/lib/lib/validators.js');

test('isParulEmail accepts valid @paruluniversity.ac.in addresses (trimmed, case-insensitive)', () => {
  assert.equal(isParulEmail('2503051050624@paruluniversity.ac.in'), true);
  assert.equal(isParulEmail('  FACULTY.Name@PARULUNIVERSITY.AC.IN  '), true);
});

test('isParulEmail rejects non-Parul, spoofed, and synthetic emails', () => {
  assert.equal(isParulEmail('student@gmail.com'), false);
  assert.equal(isParulEmail('student@paruluniversity.ac.in.evil.com'), false);
  assert.equal(isParulEmail('26ug050693@enroll.pumess.internal'), false);
  assert.equal(isParulEmail('a@b@paruluniversity.ac.in'), false);
  assert.equal(isParulEmail('@paruluniversity.ac.in'), false);
  assert.equal(isParulEmail('bad email@paruluniversity.ac.in'), false);
  assert.equal(isParulEmail(''), false);
});

test('isValidEnrollment enforces ^26ug\\d{6}$ case-insensitively', () => {
  assert.equal(isValidEnrollment('26UG050693'), true);
  assert.equal(isValidEnrollment('  26ug000001 '), true);
  assert.equal(isValidEnrollment('25UG050693'), false);
  assert.equal(isValidEnrollment('26UG05069'), false);
  assert.equal(isValidEnrollment('26UG0506931'), false);
  assert.equal(isValidEnrollment('26UG05069A'), false);
});

test('enrollmentToInternalEmail maps deterministically to internal domain', () => {
  assert.equal(enrollmentToInternalEmail(' 26UG050693 '), '26ug050693@enroll.pumess.internal');
});

test('validateNickname blocks emails and phone/enrollment sequences', () => {
  assert.equal(validateNickname('Aarav_R').ok, true);
  assert.equal(validateNickname('ab').ok, false);
  assert.equal(validateNickname('test@parul.ac.in').ok, false);
  assert.equal(validateNickname('call 9876543210').ok, false);
});

test('isValidPassword requires 8 to 128 characters', () => {
  assert.equal(isValidPassword('short7'), false);
  assert.equal(isValidPassword('good-password-8'), true);
  assert.equal(isValidPassword('x'.repeat(129)), false);
});
