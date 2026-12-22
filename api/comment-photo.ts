import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from './_lib/firebaseAdmin.js';
import {
  assertRateLimit,
  enforceAllowedOrigin,
  hasProfanity,
  isSafeDocId,
  parseBody,
  sendJson,
  verifyStudentRequest,
  type ApiRequest,
  type ApiResponse,
} from './_lib/auth.js';

const COMMENT_EDIT_WINDOW_MS = 30 * 60 * 1000;
const MAX_COMMENT_LENGTH = 500;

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

    const body = parseBody<{ photoId?: string; comment?: string }>(req);
    const photoId = String(body.photoId ?? '').trim();
    const comment = typeof body.comment === 'string' ? body.comment.trim() : '';

    if (!isSafeDocId(photoId)) {
      return sendJson(res, 400, { error: 'Invalid photo identifier.' });
    }
    if (comment.length === 0) {
      return sendJson(res, 400, { error: 'Write a short comment before posting.' });
    }
    if (comment.length > MAX_COMMENT_LENGTH) {
      return sendJson(res, 400, { error: `Comments must be ${MAX_COMMENT_LENGTH} characters or less.` });
    }
    if (hasProfanity(comment)) {
      return sendJson(res, 400, {
        error: 'Please keep comments respectful and free of abusive language.',
      });
    }

    const isSelfDeclared = authResult.caller.verificationLevel === 'self_declared';
    const allowed = await assertRateLimit(
      `comment_${photoId}`,
      authResult.caller.uid,
      isSelfDeclared ? 3 : 10,
      3600,
    );
    if (!allowed) {
      return sendJson(res, 429, { error: 'Too many comment attempts. Please wait a bit.' });
    }

    const db = getAdminDb();
    const photoRef = db.collection('foodImages').doc(photoId);
    const commentId = `${photoId}_${authResult.caller.uid}`;
    const commentRef = db.collection('photoComments').doc(commentId);
    const nowMs = Date.now();

    const outcome = await db.runTransaction(async (tx) => {
      const [photoSnap, commentSnap] = await Promise.all([tx.get(photoRef), tx.get(commentRef)]);
      if (!photoSnap.exists) {
        return { ok: false as const, status: 404, error: 'Photo not found.' };
      }

      const photo = photoSnap.data()!;
      if (photo.hostelId !== authResult.caller.hostelId) {
        return {
          ok: false as const,
          status: 403,
          error: 'You can only comment on photos from your own hostel.',
        };
      }

      const expiresAtMs =
        typeof photo.expiresAt?.toMillis === 'function' ? photo.expiresAt.toMillis() : 0;
      if (photo.status !== 'active' || expiresAtMs <= nowMs) {
        return { ok: false as const, status: 410, error: 'This photo is no longer active.' };
      }

      const slotId = String(photo.slotId ?? photo.menuId ?? '');
      const slotRef = slotId ? db.collection('photoSlots').doc(slotId) : null;
      const menuRef = slotId ? db.collection('dailyMenus').doc(slotId) : null;
      const slotSnap = slotRef ? await tx.get(slotRef) : null;

      if (commentSnap.exists) {
        const existing = commentSnap.data()!;
        if (existing.status === 'hidden') {
          return { ok: false as const, status: 403, error: 'Your comment was hidden by moderation.' };
        }
        const editableUntilMs =
          typeof existing.editableUntil?.toMillis === 'function'
            ? existing.editableUntil.toMillis()
            : 0;
        if (nowMs > editableUntilMs) {
          return {
            ok: false as const,
            status: 403,
            error: 'Comments can only be edited within 30 minutes of posting.',
          };
        }

        tx.update(commentRef, {
          comment,
          updatedAt: FieldValue.serverTimestamp(),
        });

        return {
          ok: true as const,
          edited: true,
          commentId,
          commentCount: Math.max(0, Number(photo.commentCount ?? 0)),
          editableUntilMs,
        };
      }

      const editableUntilMs = nowMs + COMMENT_EDIT_WINDOW_MS;
      const nextCount = Math.max(0, Number(photo.commentCount ?? 0)) + 1;
      const isUploaderReview = photo.uploadedBy === authResult.caller.uid;

      tx.set(commentRef, {
        photoId,
        slotId,
        hostelId: photo.hostelId,
        uid: authResult.caller.uid,
        authorNickname: authResult.caller.nickname,
        authorVerified: true,
        authorHostelId: authResult.caller.hostelId,
        isUploaderReview,
        helpfulCount: 0,
        photoExpiresAt: photo.expiresAt ?? null,
        photoThumbnailUrl: isUploaderReview ? String(photo.imageUrl ?? '') : null,
        comment,
        status: 'visible',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        editableUntil: Timestamp.fromMillis(editableUntilMs),
      });

      tx.update(photoRef, {
        commentCount: nextCount,
        updatedAt: FieldValue.serverTimestamp(),
      });

      if (menuRef && slotSnap?.exists && slotSnap.data()?.activePhotoId === photoId) {
        tx.set(
          menuRef,
          {
            commentCount: nextCount,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      }

      return {
        ok: true as const,
        edited: false,
        commentId,
        commentCount: nextCount,
        editableUntilMs,
      };
    });

    if (!outcome.ok) {
      return sendJson(res, outcome.status, { error: outcome.error });
    }

    return sendJson(res, 200, {
      commentId: outcome.commentId,
      edited: outcome.edited,
      commentCount: outcome.commentCount,
      editableUntilMs: outcome.editableUntilMs,
    });
  } catch (err) {
    console.error('[api/comment-photo]', err);
    return sendJson(res, 500, { error: 'Could not save comment.' });
  }
}
