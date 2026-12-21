import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from './_lib/firebaseAdmin.js';
import {
  parseBody,
  sendJson,
  verifyStudentRequest,
  type ApiRequest,
  type ApiResponse,
} from './_lib/auth.js';

export type VoteChoice = 'like' | 'dislike' | 'remove';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const authResult = await verifyStudentRequest(req);
    if (!authResult.ok) {
      return sendJson(res, authResult.status, { error: authResult.error });
    }

    const body = parseBody<{ photoId?: string; vote?: VoteChoice }>(req);
    const photoId = String(body.photoId ?? '').trim();
    const vote = body.vote;

    if (!photoId || (vote !== 'like' && vote !== 'dislike' && vote !== 'remove')) {
      return sendJson(res, 400, { error: 'Provide a valid photo and vote (like, dislike, remove).' });
    }

    const db = getAdminDb();
    const photoRef = db.collection('foodImages').doc(photoId);
    const voteId = `${photoId}_${authResult.caller.uid}`;
    const voteRef = db.collection('photoVotes').doc(voteId);

    const outcome = await db.runTransaction(async (tx) => {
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

      const expiresAtMs =
        typeof photo.expiresAt?.toMillis === 'function' ? photo.expiresAt.toMillis() : 0;
      if (photo.status !== 'active' || expiresAtMs <= Date.now()) {
        return { ok: false as const, status: 410, error: 'This photo is no longer active.' };
      }

      if (photo.uploadedBy === authResult.caller.uid) {
        return { ok: false as const, status: 403, error: 'You cannot vote on your own photo.' };
      }

      const slotId = String(photo.slotId ?? photo.menuId ?? '');
      const slotRef = slotId ? db.collection('photoSlots').doc(slotId) : null;
      const menuRef = slotId ? db.collection('dailyMenus').doc(slotId) : null;
      const slotSnap = slotRef ? await tx.get(slotRef) : null;

      const prevVote: 'like' | 'dislike' | null =
        voteSnap.exists && (voteSnap.data()?.vote === 'like' || voteSnap.data()?.vote === 'dislike')
          ? (voteSnap.data()!.vote as 'like' | 'dislike')
          : null;

      const nextVote: 'like' | 'dislike' | null =
        vote === 'remove' || vote === prevVote ? null : vote;

      let likeCount = Math.max(0, Number(photo.likeCount ?? 0));
      let dislikeCount = Math.max(0, Number(photo.dislikeCount ?? 0));

      if (prevVote === 'like') likeCount = Math.max(0, likeCount - 1);
      if (prevVote === 'dislike') dislikeCount = Math.max(0, dislikeCount - 1);
      if (nextVote === 'like') likeCount += 1;
      if (nextVote === 'dislike') dislikeCount += 1;

      if (nextVote === null) {
        if (voteSnap.exists) tx.delete(voteRef);
      } else {
        tx.set(voteRef, {
          photoId,
          slotId,
          hostelId: photo.hostelId,
          uid: authResult.caller.uid,
          vote: nextVote,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      // Dislikes NEVER hide a photo. Server is sole writer of counts.
      tx.update(photoRef, {
        likeCount,
        dislikeCount,
        votesUpdatedAt: FieldValue.serverTimestamp(),
      });

      if (menuRef && slotSnap?.exists && slotSnap.data()?.activePhotoId === photoId) {
        tx.set(
          menuRef,
          {
            likeCount,
            dislikeCount,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      }

      return { ok: true as const, userVote: nextVote, likeCount, dislikeCount };
    });

    if (!outcome.ok) {
      return sendJson(res, outcome.status, { error: outcome.error });
    }

    return sendJson(res, 200, {
      photoId,
      userVote: outcome.userVote,
      likeCount: outcome.likeCount,
      dislikeCount: outcome.dislikeCount,
    });
  } catch (err) {
    console.error('[api/vote-photo]', err);
    return sendJson(res, 500, { error: 'Could not save vote.' });
  }
}
