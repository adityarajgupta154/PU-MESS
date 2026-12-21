import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  signCloudinaryParams,
  getImageTtlMinutes,
  getOrphanCutoffHours,
} = require('../../functions/lib/images/cloudinary.js');
const {
  computeExpiresAtMs,
  formatExpiryTag,
  getBackoffMs,
  isEligibleForRetry,
  processExpiredImageBatch,
  MAX_DELETE_ATTEMPTS_BEFORE_ALERT,
} = require('../../functions/lib/images/cleanupLogic.js');

test('Cloudinary signature matches SHA-1 sorted params + secret spec', () => {
  const sig1 = signCloudinaryParams(
    { timestamp: 1700000000, folder: 'pu-mess/shastri-bhawan-a/2026-12-21', allowed_formats: 'jpg,png,webp' },
    'test-secret',
  );
  const sig2 = signCloudinaryParams(
    { allowed_formats: 'jpg,png,webp', timestamp: 1700000000, folder: 'pu-mess/shastri-bhawan-a/2026-12-21' },
    'test-secret',
  );
  assert.equal(sig1, sig2);
  assert.equal(sig1.length, 40);
});

test('TTL defaults to 72h (4320m) and supports shortened test TTL (e.g. 5m) via env flag', () => {
  const orig = process.env.IMAGE_TTL_MINUTES;
  delete process.env.IMAGE_TTL_MINUTES;
  assert.equal(getImageTtlMinutes(), 4320);
  assert.equal(getOrphanCutoffHours(), 80);

  process.env.IMAGE_TTL_MINUTES = '5';
  assert.equal(getImageTtlMinutes(), 5);
  const baseMs = Date.UTC(2026, 11, 21, 12, 0, 0);
  const expMs = computeExpiresAtMs(baseMs, getImageTtlMinutes());
  assert.equal(expMs - baseMs, 5 * 60 * 1000);
  assert.equal(formatExpiryTag(new Date(expMs)), 'expires:2026-12-21T12:05:00.000Z');

  if (orig === undefined) delete process.env.IMAGE_TTL_MINUTES;
  else process.env.IMAGE_TTL_MINUTES = orig;
});

test('cleanup deletes Firestore doc on confirmed Cloudinary deletion', async () => {
  const removed = [];
  const failed = [];
  const alerted = [];

  const stats = await processExpiredImageBatch({
    docs: [{ id: 'img1', cloudinaryPublicId: 'pu-mess/a/img1', deleteAttempts: 0 }],
    deleteResources: async (ids) => ({ deleted: { [ids[0]]: 'deleted' } }),
    removeDocAndRefs: async (doc) => removed.push(doc.id),
    markFailed: async (doc) => failed.push(doc.id),
    raiseAdminAlert: async (doc) => alerted.push(doc.id),
  });

  assert.deepEqual(stats, { attempted: 1, deleted: 1, failed: 0, alerted: 0 });
  assert.deepEqual(removed, ['img1']);
  assert.deepEqual(failed, []);
  assert.deepEqual(alerted, []);
});

test('simulated Cloudinary failure keeps metadata, retries with backoff, and alerts at 5 failures', async () => {
  const removed = [];
  const failed = [];
  const alerted = [];

  const stats = await processExpiredImageBatch({
    docs: [{ id: 'img2', cloudinaryPublicId: 'pu-mess/a/img2', deleteAttempts: MAX_DELETE_ATTEMPTS_BEFORE_ALERT - 1 }],
    deleteResources: async () => {
      throw new Error('503 Cloudinary unavailable');
    },
    removeDocAndRefs: async (doc) => removed.push(doc.id),
    markFailed: async (doc, attempts, err) => failed.push({ id: doc.id, attempts, err }),
    raiseAdminAlert: async (doc, attempts) => alerted.push({ id: doc.id, attempts }),
  });

  assert.deepEqual(stats, { attempted: 1, deleted: 0, failed: 1, alerted: 1 });
  assert.deepEqual(removed, []);
  assert.equal(failed[0].attempts, 5);
  assert.match(failed[0].err, /503/);
  assert.equal(alerted[0].attempts, 5);

  const now = Date.now();
  assert.equal(getBackoffMs(1), 1 * 3600 * 1000);
  assert.equal(getBackoffMs(3), 4 * 3600 * 1000);
  assert.equal(isEligibleForRetry('delete_failed', 2, now - 1000, now), false);
  assert.equal(isEligibleForRetry('delete_failed', 2, now - 3 * 3600 * 1000, now), true);
});
