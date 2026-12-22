import assert from 'node:assert/strict';
import test from 'node:test';

const ENROLL_REGEX = /^26UG\d{6}$/;

function decideTrustLevel({ email, emailVerified }) {
  const normalized = email.trim().toLowerCase();
  if (normalized.endsWith('@paruluniversity.ac.in') && emailVerified) {
    return { accountType: 'email', verificationStatus: 'verified', verificationLevel: 'domain_verified' };
  }
  return { accountType: 'first_year', verificationStatus: 'incomplete', verificationLevel: null };
}

function submitEnrollmentSim({ mode, allowlist, links, uid, enrollment }) {
  const normalized = enrollment.trim().toUpperCase();
  if (!ENROLL_REGEX.test(normalized)) return { status: 400, error: 'invalid_format' };
  if (links.has(normalized) && links.get(normalized) !== uid) {
    return { status: 409, error: 'duplicate_enrollment', alertedAdmin: true };
  }
  links.set(normalized, uid);
  if (mode === 'auto_approve') {
    return { status: 200, verificationStatus: 'verified', verificationLevel: 'self_declared', dailyLimit: 3 };
  }
  if (mode === 'allowlist_or_manual' && allowlist.has(normalized)) {
    return { status: 200, verificationStatus: 'verified', verificationLevel: 'allowlist_verified', dailyLimit: 5 };
  }
  return { status: 200, verificationStatus: 'pending', verificationLevel: null, dailyLimit: 0 };
}

test('verified Parul Google account becomes domain_verified automatically; Gmail starts incomplete', () => {
  assert.deepEqual(
    decideTrustLevel({ email: 'student@paruluniversity.ac.in', emailVerified: true }),
    { accountType: 'email', verificationStatus: 'verified', verificationLevel: 'domain_verified' },
  );
  assert.deepEqual(
    decideTrustLevel({ email: 'fresher@gmail.com', emailVerified: true }),
    { accountType: 'first_year', verificationStatus: 'incomplete', verificationLevel: null },
  );
});

test('enrollment validation rejects invalid formats and blocks duplicate links', () => {
  const links = new Map();
  const allowlist = new Set(['26UG050693']);

  assert.equal(
    submitEnrollmentSim({ mode: 'allowlist_or_manual', allowlist, links, uid: 'u1', enrollment: '25UG000001' }).status,
    400,
  );
  const first = submitEnrollmentSim({ mode: 'allowlist_or_manual', allowlist, links, uid: 'u1', enrollment: '26ug050693' });
  assert.equal(first.verificationLevel, 'allowlist_verified');

  const dup = submitEnrollmentSim({ mode: 'allowlist_or_manual', allowlist, links, uid: 'u2', enrollment: '26UG050693' });
  assert.equal(dup.status, 409);
  assert.equal(dup.alertedAdmin, true);
});

test('approval modes enforce manual_only, allowlist_or_manual, and auto_approve (self_declared 3/day)', () => {
  const links = new Map();
  const allowlist = new Set();

  const manual = submitEnrollmentSim({ mode: 'manual_only', allowlist, links, uid: 'u1', enrollment: '26UG111111' });
  assert.equal(manual.verificationStatus, 'pending');
  assert.equal(manual.dailyLimit, 0);

  const auto = submitEnrollmentSim({ mode: 'auto_approve', allowlist, links, uid: 'u2', enrollment: '26UG222222' });
  assert.equal(auto.verificationStatus, 'verified');
  assert.equal(auto.verificationLevel, 'self_declared');
  assert.equal(auto.dailyLimit, 3);
});
