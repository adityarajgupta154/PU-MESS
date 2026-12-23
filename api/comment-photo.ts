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
import {
  MAX_COMMENT_LENGTH,
  REVIEW_EDIT_WINDOW_MS,
  buildCommentId,
  buildReviewId,
  buildUploaderReviewSummary,
  getReviewLock,
  millisOf,
  parseReviewInput,
  writeUploaderReview,
} from './_lib/review.js';

/**
 * Adds or edits a comment on a photo. The uploader may send `review` (stars + optional comment)
 * instead, which saves their meal review when it was skipped or failed while posting the photo.
 */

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

    const body = parseBody<{ photoId?: string; comment?: string; review?: unknown }>(req);
    const photoId = String(body.photoId ?? '').trim();
    const parsedReview = parseReviewInput(body.review);
    if (!parsedReview.ok) {
      return sendJson(res, 400, { error: parsedReview.error });
    }
    const review = parsedReview.review;
    const comment =
      review?.comment ?? (typeof body.comment === 'string' ? body.comment.trim() : '');

    if (!isSafeDocId(photoId)) {
      return sendJson(res, 400, { error: 'Invalid photo identifier.' });
    }
    if (!review && comment.length === 0) {
      return sendJson(res, 400, { error: 'Write a short comment before posting.' });
    }
    if (comment.length > MAX_COMMENT_LENGTH) {
      return sendJson(res, 400, {
        error: `Comments must be ${MAX_COMMENT_LENGTH} characters or less.`,
      });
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
    const commentId = buildCommentId(photoId, authResult.caller.uid);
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

      const expiresAtMs = millisOf(photo.expiresAt);
      if (photo.status !== 'active' || expiresAtMs <= nowMs) {
        return { ok: false as const, status: 410, error: 'This photo is no longer active.' };
      }

      const slotId = String(photo.slotId ?? photo.menuId ?? '');
      const slotRef = slotId ? db.collection('photoSlots').doc(slotId) : null;
      const menuRef = slotId ? db.collection('dailyMenus').doc(slotId) : null;
      const slotSnap = slotRef ? await tx.get(slotRef) : null;
      const isUploaderReview = photo.uploadedBy === authResult.caller.uid;
      const isActiveSlotPhoto = Boolean(
        menuRef && slotSnap?.exists && slotSnap.data()?.activePhotoId === photoId,
      );

      if (review && (!isUploaderReview || !slotId)) {
        return {
          ok: false as const,
          status: 403,
          error: 'Only the student who posted this photo can add its star review.',
        };
      }
      const reviewRef = db
        .collection('foodReviews')
        .doc(buildReviewId(authResult.caller.uid, slotId));
      const linkedToReview = Boolean(commentSnap.data()?.reviewId);
      const reviewSnap = review || linkedToReview ? await tx.get(reviewRef) : null;

      if (commentSnap.exists) {
        const existing = commentSnap.data()!;
        if (existing.status === 'hidden') {
          return {
            ok: false as const,
            status: 403,
            error: 'Your comment was hidden by moderation.',
          };
        }
        const editableUntilMs = millisOf(existing.editableUntil);
        if (nowMs > editableUntilMs) {
          return {
            ok: false as const,
            status: 403,
            error: 'Comments can only be edited within 30 minutes of posting.',
          };
        }

        if (!review) {
          tx.update(commentRef, {
            comment,
            updatedAt: FieldValue.serverTimestamp(),
          });
          // A review shows this same text, so keep both copies equal.
          const stars = reviewSnap?.data();
          if (stars) {
            tx.update(reviewRef, { comment, updatedAt: FieldValue.serverTimestamp() });
            if (menuRef && isActiveSlotPhoto) {
              tx.set(
                menuRef,
                {
                  uploaderReview: buildUploaderReviewSummary({
                    taste: Number(stars.taste ?? 0),
                    appearance: Number(stars.appearance ?? 0),
                    freshness: Number(stars.freshness ?? 0),
                    comment,
                  }),
                },
                { merge: true },
              );
            }
          }

          return {
            ok: true as const,
            edited: true,
            commentId,
            commentCount: Math.max(0, Number(photo.commentCount ?? 0)),
            editableUntilMs,
          };
        }
      }

      const nextCount = Math.max(0, Number(photo.commentCount ?? 0)) + (commentSnap.exists ? 0 : 1);

      if (review && reviewSnap) {
        const lock = getReviewLock(reviewSnap.data(), nowMs);
        if (lock) return { ok: false as const, status: 403, error: lock.error };

        const saved = writeUploaderReview(tx, db, {
          caller: authResult.caller,
          review,
          photo: {
            id: photoId,
            slotId,
            hostelId: String(photo.hostelId),
            date: String(photo.date ?? ''),
            mealType: String(photo.mealType ?? ''),
            imageUrl: String(photo.imageUrl ?? ''),
            expiresAt: photo.expiresAt ?? null,
          },
          reviewSnap,
          commentExists: commentSnap.exists,
          nowMs,
        });
        tx.update(photoRef, {
          reviewId: saved.reviewId,
          commentCount: nextCount,
          updatedAt: FieldValue.serverTimestamp(),
        });
        if (menuRef && isActiveSlotPhoto) {
          tx.set(
            menuRef,
            {
              uploaderReview: buildUploaderReviewSummary(review),
              commentCount: nextCount,
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true },
          );
        }
        return {
          ok: true as const,
          edited: saved.edited,
          commentId,
          commentCount: nextCount,
          editableUntilMs: saved.editableUntilMs,
        };
      }

      const editableUntilMs = nowMs + REVIEW_EDIT_WINDOW_MS;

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

      if (menuRef && isActiveSlotPhoto) {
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
