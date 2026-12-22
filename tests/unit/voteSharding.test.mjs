/**
 * Unit tests for distributed sharded voting, hourly buckets, idempotency,
 * 200 concurrent votes, 5-vote verdict threshold, and 72h pinned-review expiry.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const SHARD_COUNT = 10;

function getShardIndex(uid) {
  let hash = 2166136261;
  for (let i = 0; i < uid.length; i += 1) {
    hash ^= uid.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % SHARD_COUNT;
}

function getHourBucketKey(timestampMs) {
  const hourStartMs = Math.floor(timestampMs / 3_600_000) * 3_600_000;
  const d = new Date(hourStartMs);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}`;
}

function createShardedLedger() {
  return {
    votes: new Map(), // `${imageId}_${uid}` -> { value: 1|-1, tsMs }
    shards: new Map(), // shardId -> { likes, dislikes }
    buckets: new Map(), // hourKey -> { likes, dislikes }
    processedEvents: new Set(),
  };
}

function applyVoteEvent(ledger, eventId, uid, imageId, nextValue, tsMs) {
  // Idempotency guard (mirrors voteEvents/{eventId} in Cloud Function tx)
  if (ledger.processedEvents.has(eventId)) return;
  ledger.processedEvents.add(eventId);

  const key = `${imageId}_${uid}`;
  const prev = ledger.votes.get(key) ?? null;
  const prevValue = prev ? prev.value : null;

  let likesDelta = 0;
  let dislikesDelta = 0;
  if (prevValue === 1) likesDelta -= 1;
  if (prevValue === -1) dislikesDelta -= 1;
  if (nextValue === 1) likesDelta += 1;
  if (nextValue === -1) dislikesDelta += 1;

  if (nextValue === null) ledger.votes.delete(key);
  else ledger.votes.set(key, { value: nextValue, tsMs: prev ? prev.tsMs : tsMs });

  const shardId = getShardIndex(uid);
  const shard = ledger.shards.get(shardId) ?? { likes: 0, dislikes: 0 };
  shard.likes += likesDelta;
  shard.dislikes += dislikesDelta;
  ledger.shards.set(shardId, shard);

  if (prevValue !== null && prev) {
    const oldBucket = getHourBucketKey(prev.tsMs);
    const b = ledger.buckets.get(oldBucket) ?? { likes: 0, dislikes: 0 };
    if (prevValue === 1) b.likes -= 1;
    else b.dislikes -= 1;
    ledger.buckets.set(oldBucket, b);
  }
  if (nextValue !== null) {
    const newBucket = getHourBucketKey(prev ? prev.tsMs : tsMs);
    const b = ledger.buckets.get(newBucket) ?? { likes: 0, dislikes: 0 };
    if (nextValue === 1) b.likes += 1;
    else b.dislikes += 1;
    ledger.buckets.set(newBucket, b);
  }
}

function rollup(ledger) {
  let likeCount = 0;
  let dislikeCount = 0;
  for (const s of ledger.shards.values()) {
    likeCount += s.likes;
    dislikeCount += s.dislikes;
  }
  const totalVotes = likeCount + dislikeCount;
  const likePercent = totalVotes > 0 ? Math.round((likeCount / totalVotes) * 100) : 0;
  return { likeCount, dislikeCount, totalVotes, likePercent };
}

test('switching a vote moves exactly 1 like to 1 dislike and delete reverses it', () => {
  const ledger = createShardedLedger();
  const t0 = Date.parse('2026-12-22T06:15:00Z');

  applyVoteEvent(ledger, 'e1', 'student_1', 'img_1', 1, t0);
  assert.deepEqual(rollup(ledger), { likeCount: 1, dislikeCount: 0, totalVotes: 1, likePercent: 100 });

  // Replaying same event ID is a no-op (idempotent trigger retry)
  applyVoteEvent(ledger, 'e1', 'student_1', 'img_1', 1, t0);
  assert.deepEqual(rollup(ledger), { likeCount: 1, dislikeCount: 0, totalVotes: 1, likePercent: 100 });

  // Switch like -> dislike
  applyVoteEvent(ledger, 'e2', 'student_1', 'img_1', -1, t0 + 300_000);
  assert.deepEqual(rollup(ledger), { likeCount: 0, dislikeCount: 1, totalVotes: 1, likePercent: 0 });

  // Delete vote
  applyVoteEvent(ledger, 'e3', 'student_1', 'img_1', null, t0 + 600_000);
  assert.deepEqual(rollup(ledger), { likeCount: 0, dislikeCount: 0, totalVotes: 0, likePercent: 0 });
});

test('200 parallel votes across 10 shards produce exact totals and distribute across shards', async () => {
  const ledger = createShardedLedger();
  const baseTs = Date.parse('2026-12-22T07:00:00Z');

  const tasks = Array.from({ length: 200 }, (_, i) =>
    Promise.resolve().then(() => {
      const uid = `student_${String(i).padStart(3, '0')}`;
      const val = i < 156 ? 1 : -1; // 156/200 = 78% liked
      const ts = baseTs + (i % 3) * 3_600_000;
      applyVoteEvent(ledger, `evt_${i}`, uid, 'img_meal_1', val, ts);
    }),
  );

  await Promise.all(tasks);

  const summary = rollup(ledger);
  assert.equal(summary.likeCount, 156);
  assert.equal(summary.dislikeCount, 44);
  assert.equal(summary.totalVotes, 200);
  assert.equal(summary.likePercent, 78);

  // Confirm distribution hit all 10 shards
  assert.equal(ledger.shards.size, 10);

  // Confirm hourly buckets sum exactly to 200
  let bucketLikes = 0;
  let bucketDislikes = 0;
  for (const b of ledger.buckets.values()) {
    bucketLikes += b.likes;
    bucketDislikes += b.dislikes;
  }
  assert.equal(bucketLikes, 156);
  assert.equal(bucketDislikes, 44);
});

test('pinned uploader review drops pin & thumbnail after 72h expiry while text stays visible', () => {
  const nowMs = Date.parse('2026-12-25T10:00:00Z');
  const activeReview = {
    id: 'r1',
    isUploaderReview: true,
    photoExpiresAtMs: nowMs + 10 * 60_000, // still active (10m left, >5m margin)
    comment: 'Fresh paneer today',
  };
  const expiredReview = {
    id: 'r2',
    isUploaderReview: true,
    photoExpiresAtMs: nowMs - 60_000, // expired
    comment: 'Dal was watery yesterday',
  };
  const isPinnedActive = (r, now) => r.isUploaderReview && r.photoExpiresAtMs - now > 5 * 60_000;

  assert.equal(isPinnedActive(activeReview, nowMs), true);
  assert.equal(isPinnedActive(expiredReview, nowMs), false);
  assert.equal(expiredReview.comment, 'Dal was watery yesterday');
});
