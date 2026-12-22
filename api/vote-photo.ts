import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from './_lib/firebaseAdmin.js';
import {
  assertRateLimit,
  enforceAllowedOrigin,
  isSafeDocId,
  parseBody,
  sendJson,
  verifyStudentRequest,
  type ApiRequest,
  type ApiResponse,
} from './_lib/auth.js';

export type VoteChoice = 'like' | 'dislike' | 'remove';
type VoteNumericValue = 1 | -1 | null;

const SHARD_COUNT = 10;

function getShardIndex(uid: string): number {
  let hash = 2166136261;
  for (let i = 0; i < uid.length; i += 1) {
    hash ^= uid.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % SHARD_COUNT;
}

function getHourBucketKey(timestampMs: number): { key: string; hourStartMs: number } {
  const safeMs = Number.isFinite(timestampMs) && timestampMs > 0 ? timestampMs : Date.now();
  const hourStartMs = Math.floor(safeMs / 3_600_000) * 3_600_000;
  const d = new Date(hourStartMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  const key = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}`;
  return { key, hourStartMs };
}

function toMs(val: unknown): number | null {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return null;
}

function normalizeValue(raw: unknown): VoteNumericValue {
  if (raw === 1 || raw === 'like') return 1;
  if (raw === -1 || raw === 'dislike') return -1;
  return null;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!enforceAllowedOrigin(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const authResult = await verifyStudentRequest(req);
    if (!authResult.ok) {
      return sendJson(res, authResult.status, { error: authResult.error });
    }

    const body = parseBody<{ photoId?: string; imageId?: string; vote?: VoteChoice; value?: 1 | -1 }>(req);
    const imageId = String(body.imageId ?? body.photoId ?? '').trim();

    let requested: VoteChoice | null = null;
    if (body.vote === 'like' || body.vote === 'dislike' || body.vote === 'remove') {
      requested = body.vote;
    } else if (body.value === 1) {
      requested = 'like';
    } else if (body.value === -1) {
      requested = 'dislike';
    }

    if (!isSafeDocId(imageId) || !requested) {
      return sendJson(res, 400, { error: 'Provide a valid photo and vote (like, dislike, remove).' });
    }

    const allowed = await assertRateLimit('vote_uid', authResult.caller.uid, 60, 60);
    if (!allowed) {
      return sendJson(res, 429, { error: 'Too many votes in a short time. Please slow down.' });
    }

    const db = getAdminDb();
    const uid = authResult.caller.uid;
    const photoRef = db.collection('foodImages').doc(imageId);
    const voteId = `${imageId}_${uid}`;
    const voteRef = db.collection('imageVotes').doc(voteId);
    const shardId = String(getShardIndex(uid));
    const shardRef = photoRef.collection('voteShards').doc(shardId);
    const nowMs = Date.now();

    // Non-contending transaction: touches ONLY imageVotes/{id_uid}, 1 of 10 voteShards,
    // and hourly voteBuckets — never locks the hot parent foodImages document.
    const txOutcome = await db.runTransaction(async (tx) => {
      const [photoSnap, voteSnap] = await Promise.all([tx.get(photoRef), tx.get(voteRef)]);
      if (!photoSnap.exists) {
        return { ok: false as const, status: 404, error: 'Photo not found.' };
      }

      const photo = photoSnap.data()!;
      if (photo.hostelId !== authResult.caller.hostelId) {
        return {
          ok: false as const,
          status: 403,
          error: 'You can only vote on photos from your own hostel.',
        };
      }

      const expiresAtMs = toMs(photo.expiresAt) ?? 0;
      if (photo.status !== 'active' || expiresAtMs <= nowMs) {
        return { ok: false as const, status: 410, error: 'This photo is no longer active.' };
      }

      if (photo.uploadedBy === uid) {
        return { ok: false as const, status: 403, error: 'You cannot vote on your own photo.' };
      }

      const slotId = String(photo.slotId ?? photo.menuId ?? '');
      const prevData = voteSnap.exists ? voteSnap.data()! : null;
      const prevValue: VoteNumericValue = normalizeValue(prevData?.value);
      const prevTsMs = toMs(prevData?.createdAt ?? prevData?.updatedAt);

      const requestedValue: VoteNumericValue =
        requested === 'like' ? 1 : requested === 'dislike' ? -1 : null;
      const nextValue: VoteNumericValue =
        requested === 'remove' || requestedValue === prevValue ? null : requestedValue;

      if (nextValue === null) {
        if (voteSnap.exists) tx.delete(voteRef);
      } else if (voteSnap.exists) {
        tx.update(voteRef, {
          value: nextValue,
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        tx.set(voteRef, {
          imageId,
          slotId,
          hostelId: photo.hostelId,
          uid,
          value: nextValue,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      let likesDelta = 0;
      let dislikesDelta = 0;
      if (prevValue === 1) likesDelta -= 1;
      if (prevValue === -1) dislikesDelta -= 1;
      if (nextValue === 1) likesDelta += 1;
      if (nextValue === -1) dislikesDelta += 1;

      if (likesDelta !== 0 || dislikesDelta !== 0) {
        tx.set(
          shardRef,
          {
            likes: FieldValue.increment(likesDelta),
            dislikes: FieldValue.increment(dislikesDelta),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );

        // Update hourly vote histogram buckets (one doc per image per hour)
        const bucketDeltas = new Map<
          string,
          { hourStartMs: number; likesDelta: number; dislikesDelta: number }
        >();
        const apply = (tsMs: number, val: 1 | -1, sign: 1 | -1) => {
          const { key, hourStartMs } = getHourBucketKey(tsMs);
          const cur = bucketDeltas.get(key) ?? { hourStartMs, likesDelta: 0, dislikesDelta: 0 };
          if (val === 1) cur.likesDelta += sign;
          else cur.dislikesDelta += sign;
          bucketDeltas.set(key, cur);
        };
        if (prevValue !== null && prevTsMs !== null) apply(prevTsMs, prevValue, -1);
        if (nextValue !== null) apply(prevTsMs ?? nowMs, nextValue, 1);

        for (const [key, b] of bucketDeltas.entries()) {
          if (b.likesDelta === 0 && b.dislikesDelta === 0) continue;
          tx.set(
            photoRef.collection('voteBuckets').doc(key),
            {
              hourStartMs: b.hourStartMs,
              likes: FieldValue.increment(b.likesDelta),
              dislikes: FieldValue.increment(b.dislikesDelta),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true },
          );
        }
      }

      return { ok: true as const, slotId, nextValue };
    });

    if (!txOutcome.ok) {
      return sendJson(res, txOutcome.status, { error: txOutcome.error });
    }

    // Outside the vote write transaction: sum the 10 small shards and update summary fields
    // so dashboard cards stay fresh immediately on Spark (no Blaze 1-min scheduler needed).
    const shardsSnap = await photoRef.collection('voteShards').get();
    let likeCount = 0;
    let dislikeCount = 0;
    for (const s of shardsSnap.docs) {
      likeCount += Math.max(0, Number(s.data().likes ?? 0));
      dislikeCount += Math.max(0, Number(s.data().dislikes ?? 0));
    }
    likeCount = Math.max(0, Math.round(likeCount));
    dislikeCount = Math.max(0, Math.round(dislikeCount));
    const totalVotes = likeCount + dislikeCount;
    const likePercent = totalVotes > 0 ? Math.round((likeCount / totalVotes) * 100) : 0;

    // Dislikes NEVER hide a photo. Server is sole writer of summary counters.
    await photoRef.update({
      likeCount,
      dislikeCount,
      totalVotes,
      likePercent,
      votesDirty: false,
      votesUpdatedAt: FieldValue.serverTimestamp(),
    });

    if (txOutcome.slotId) {
      const slotSnap = await db.collection('photoSlots').doc(txOutcome.slotId).get();
      if (slotSnap.exists && slotSnap.data()?.activePhotoId === imageId) {
        await db
          .collection('dailyMenus')
          .doc(txOutcome.slotId)
          .set(
            {
              likeCount,
              dislikeCount,
              totalVotes,
              likePercent,
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true },
          );
      }
    }

    const userVote = txOutcome.nextValue === 1 ? 'like' : txOutcome.nextValue === -1 ? 'dislike' : null;
    return sendJson(res, 200, {
      imageId,
      photoId: imageId,
      value: txOutcome.nextValue,
      userVote,
      likeCount,
      dislikeCount,
      totalVotes,
      likePercent,
    });
  } catch (err) {
    console.error('[api/vote-photo]', err);
    return sendJson(res, 500, { error: 'Could not save vote.' });
  }
}
