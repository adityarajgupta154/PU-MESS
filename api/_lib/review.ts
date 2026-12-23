import {
  FieldValue,
  Timestamp,
  type DocumentData,
  type DocumentSnapshot,
  type Firestore,
  type Transaction,
} from 'firebase-admin/firestore';
import { hasProfanity, isPlainObject, type VerifiedCaller } from './auth.js';

export const REVIEW_EDIT_WINDOW_MS = 30 * 60 * 1000;
export const MAX_COMMENT_LENGTH = 500;
const SNIPPET_LENGTH = 120;

export interface ReviewInput {
  taste: number;
  appearance: number;
  freshness: number;
  comment: string;
}

export function millisOf(value: unknown): number {
  const ts = value as { toMillis?: () => number } | null | undefined;
  return typeof ts?.toMillis === 'function' ? ts.toMillis() : 0;
}

export function buildReviewId(uid: string, menuId: string): string {
  return `${uid}_${menuId}`;
}

export function buildCommentId(photoId: string, uid: string): string {
  return `${photoId}_${uid}`;
}

/** Validates an optional review. `null` means the student chose to skip it. */
export function parseReviewInput(
  raw: unknown,
): { ok: true; review: ReviewInput | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, review: null };
  if (!isPlainObject(raw)) return { ok: false, error: 'The review could not be read.' };

  const isStar = (value: unknown): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5;
  const { taste, appearance, freshness } = raw;
  if (!isStar(taste) || !isStar(appearance) || !isStar(freshness)) {
    return { ok: false, error: 'Rate taste, appearance, and freshness from 1 to 5 stars.' };
  }

  if (raw.comment !== undefined && typeof raw.comment !== 'string') {
    return { ok: false, error: 'The review comment could not be read.' };
  }
  const comment = (raw.comment ?? '').trim();
  if (comment.length > MAX_COMMENT_LENGTH) {
    return { ok: false, error: `Comments must be ${MAX_COMMENT_LENGTH} characters or less.` };
  }
  if (hasProfanity(comment)) {
    return { ok: false, error: 'Please keep comments respectful and free of abusive language.' };
  }
  return { ok: true, review: { taste, appearance, freshness, comment } };
}

export function computeOverall(review: Pick<ReviewInput, 'taste' | 'appearance' | 'freshness'>) {
  return Math.round(((review.taste + review.appearance + review.freshness) / 3) * 100) / 100;
}

/** Small summary copied to `dailyMenus` so the dashboard card needs no extra read. */
export function buildUploaderReviewSummary(review: ReviewInput) {
  const firstLine = review.comment.split(/\r?\n/)[0].trim();
  return {
    overall: computeOverall(review),
    snippet:
      firstLine.length > SNIPPET_LENGTH
        ? `${firstLine.slice(0, SNIPPET_LENGTH - 1).trimEnd()}…`
        : firstLine,
  };
}

/** Returns why an existing review cannot be changed, or `null` when it still can. */
export function getReviewLock(
  existing: DocumentData | undefined,
  nowMs: number,
): { code: 'hidden' | 'locked'; error: string } | null {
  if (!existing) return null;
  if (existing.status === 'hidden') {
    return { code: 'hidden', error: 'Your review for this meal was hidden by moderation.' };
  }
  if (nowMs > millisOf(existing.editableUntil)) {
    return {
      code: 'locked',
      error:
        'You already reviewed this meal, and reviews can only be edited for 30 minutes after posting.',
    };
  }
  return null;
}

/**
 * Writes the canonical review `foodReviews/{uid}_{menuId}` plus its `photoComments` projection,
 * which the meal page already streams and pins. Call only after every transaction read is done
 * and `getReviewLock` returned `null`.
 */
export function writeUploaderReview(
  tx: Transaction,
  db: Firestore,
  params: {
    caller: VerifiedCaller;
    review: ReviewInput;
    photo: {
      id: string;
      slotId: string;
      hostelId: string;
      date: string;
      mealType: string;
      imageUrl: string;
      expiresAt: Timestamp | null;
    };
    reviewSnap: DocumentSnapshot;
    commentExists: boolean;
    nowMs: number;
  },
): { reviewId: string; edited: boolean; editableUntilMs: number } {
  const { caller, review, photo, reviewSnap, commentExists, nowMs } = params;
  const existing = reviewSnap.data();
  const edited = reviewSnap.exists;
  const editableUntilMs = edited
    ? millisOf(existing?.editableUntil)
    : nowMs + REVIEW_EDIT_WINDOW_MS;
  const editableUntil = Timestamp.fromMillis(editableUntilMs);
  const createdAt = existing?.createdAt ?? FieldValue.serverTimestamp();
  const reviewId = reviewSnap.id;
  const ratings = {
    taste: review.taste,
    appearance: review.appearance,
    freshness: review.freshness,
    overall: computeOverall(review),
  };
  const author = {
    uid: caller.uid,
    authorNickname: caller.nickname,
    authorVerified: true,
  };

  tx.set(
    reviewSnap.ref,
    {
      ...author,
      ...ratings,
      menuId: photo.slotId,
      hostelId: photo.hostelId,
      date: photo.date,
      mealType: photo.mealType,
      imageId: photo.id,
      comment: review.comment,
      status: 'visible',
      helpfulCount: Number(existing?.helpfulCount ?? 0),
      createdAt,
      updatedAt: FieldValue.serverTimestamp(),
      editableUntil,
    },
    { merge: true },
  );

  // A review follows the student's newest photo of the meal, so drop the older projection.
  const previousImageId = typeof existing?.imageId === 'string' ? existing.imageId : '';
  if (previousImageId && previousImageId !== photo.id) {
    tx.delete(db.collection('photoComments').doc(buildCommentId(previousImageId, caller.uid)));
  }

  tx.set(
    db.collection('photoComments').doc(buildCommentId(photo.id, caller.uid)),
    {
      ...author,
      authorHostelId: caller.hostelId,
      photoId: photo.id,
      slotId: photo.slotId,
      hostelId: photo.hostelId,
      reviewId,
      ratings,
      isUploaderReview: true,
      photoExpiresAt: photo.expiresAt,
      photoThumbnailUrl: photo.imageUrl,
      comment: review.comment,
      status: 'visible',
      updatedAt: FieldValue.serverTimestamp(),
      editableUntil,
      ...(commentExists ? {} : { helpfulCount: 0, createdAt }),
    },
    { merge: true },
  );

  return { reviewId, edited, editableUntilMs };
}
