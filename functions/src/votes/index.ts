import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db, FUNCTIONS_REGION } from '../lib/firebaseAdmin';
import {
  computeBucketUpdates,
  computeVoteDelta,
  getShardIndex,
  normalizeVoteValue,
  summarizeShards,
} from './sharding';

function toMs(val: unknown): number | null {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return null;
}

/**
 * Trigger: fires on imageVotes/{voteId} create, switch, and delete.
 * - Updates distributed shard foodImages/{imageId}/voteShards/{0..9} using FieldValue.increment.
 * - Updates hourly bucket foodImages/{imageId}/voteBuckets/{hourKey}.
 * - Marks foodImages/{imageId}.votesDirty = true for the 1-minute rollup job.
 * - Guards against retries with voteEvents/{eventId} inside the transaction.
 * - NEVER writes to imageVotes, so it cannot self-loop.
 */
export const onImageVoteWritten = onDocumentWritten(
  {
    document: 'imageVotes/{voteId}',
    region: FUNCTIONS_REGION,
  },
  async (event) => {
    const beforeData = event.data?.before?.data();
    const afterData = event.data?.after?.data();

    const imageId = String(afterData?.imageId ?? beforeData?.imageId ?? '').trim();
    const uid = String(afterData?.uid ?? beforeData?.uid ?? '').trim();
    if (!imageId || !uid) return;

    const prevValue = normalizeVoteValue(beforeData?.value);
    const nextValue = normalizeVoteValue(afterData?.value);
    const { likesDelta, dislikesDelta } = computeVoteDelta(prevValue, nextValue);
    if (likesDelta === 0 && dislikesDelta === 0) return;

    const imageRef = db.collection('foodImages').doc(imageId);
    const shardId = String(getShardIndex(uid));
    const shardRef = imageRef.collection('voteShards').doc(shardId);
    const eventRef = imageRef.collection('voteEvents').doc(event.id);

    const prevTsMs = toMs(beforeData?.createdAt ?? beforeData?.updatedAt);
    const nextTsMs = toMs(afterData?.createdAt ?? afterData?.updatedAt) ?? Date.now();
    const bucketUpdates = computeBucketUpdates(prevValue, prevTsMs, nextValue, nextTsMs);

    await db.runTransaction(async (tx) => {
      const [eventSnap, imageSnap] = await Promise.all([tx.get(eventRef), tx.get(imageRef)]);
      // Idempotency guard for at-least-once event delivery retries
      if (eventSnap.exists) return;
      if (!imageSnap.exists) return;

      // Defense-in-depth: never count a self-vote even if created via Admin SDK mistake
      if (imageSnap.data()?.uploadedBy === uid) return;

      tx.set(eventRef, {
        uid,
        likesDelta,
        dislikesDelta,
        processedAt: FieldValue.serverTimestamp(),
      });

      tx.set(
        shardRef,
        {
          likes: FieldValue.increment(likesDelta),
          dislikes: FieldValue.increment(dislikesDelta),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );

      for (const b of bucketUpdates) {
        const bucketRef = imageRef.collection('voteBuckets').doc(b.key);
        tx.set(
          bucketRef,
          {
            hourStartMs: b.hourStartMs,
            likes: FieldValue.increment(b.likesDelta),
            dislikes: FieldValue.increment(b.dislikesDelta),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      }

      tx.update(imageRef, {
        votesDirty: true,
        votesUpdatedAt: FieldValue.serverTimestamp(),
      });
    });
  },
);

/**
 * Scheduled rollup: runs every 1 minute, touching ONLY images with votesDirty == true.
 * Sums the 10 shard docs and writes summary fields to foodImages/{imageId} and dailyMenus/{slotId}.
 */
export const rollupPhotoVotes = onSchedule(
  {
    schedule: 'every 1 minutes',
    region: FUNCTIONS_REGION,
  },
  async () => {
    const dirtySnap = await db
      .collection('foodImages')
      .where('votesDirty', '==', true)
      .where('status', '==', 'active')
      .limit(100)
      .get();

    for (const imageDoc of dirtySnap.docs) {
      const imageRef = imageDoc.ref;
      const imageData = imageDoc.data();
      const shardsSnap = await imageRef.collection('voteShards').get();
      const summary = summarizeShards(shardsSnap.docs.map((d) => d.data()));

      await imageRef.update({
        likeCount: summary.likeCount,
        dislikeCount: summary.dislikeCount,
        totalVotes: summary.totalVotes,
        likePercent: summary.likePercent,
        votesDirty: false,
        votesRolledUpAt: FieldValue.serverTimestamp(),
      });

      const slotId = String(imageData.slotId ?? imageData.menuId ?? '');
      if (slotId) {
        const slotSnap = await db.collection('photoSlots').doc(slotId).get();
        if (slotSnap.exists && slotSnap.data()?.activePhotoId === imageDoc.id) {
          await db
            .collection('dailyMenus')
            .doc(slotId)
            .set(
              {
                likeCount: summary.likeCount,
                dislikeCount: summary.dislikeCount,
                totalVotes: summary.totalVotes,
                likePercent: summary.likePercent,
                updatedAt: FieldValue.serverTimestamp(),
              },
              { merge: true },
            );
        }
      }
    }
  },
);
