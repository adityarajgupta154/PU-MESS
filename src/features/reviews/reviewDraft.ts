import type { ReviewDraft } from './ReviewFields';
import { MAX_COMMENT_LENGTH } from './helpers';
import { checkProfanity } from './profanity';

export const EMPTY_REVIEW: ReviewDraft = { taste: 0, appearance: 0, freshness: 0, comment: '' };

export function isReviewStarted(draft: ReviewDraft): boolean {
  return Boolean(draft.taste || draft.appearance || draft.freshness || draft.comment.trim());
}

/** Returns a message the student can act on, or `null` when the review can be sent. */
export function getReviewProblem(draft: ReviewDraft): string | null {
  if (!draft.taste || !draft.appearance || !draft.freshness) {
    return 'Rate taste, appearance, and freshness to post your review.';
  }
  if (draft.comment.trim().length > MAX_COMMENT_LENGTH) {
    return `Keep your comment within ${MAX_COMMENT_LENGTH} characters.`;
  }
  if (checkProfanity(draft.comment).hasProfanity) {
    return 'Please keep your comment respectful and remove offensive language.';
  }
  return null;
}

/*
 * Drafts live in sessionStorage because Android can close the page while the camera is open.
 */
const draftKey = (menuId: string) => `pu_mess_review_draft_${menuId}`;

export function loadReviewDraft(menuId: string): ReviewDraft | null {
  try {
    const raw = window.sessionStorage.getItem(draftKey(menuId));
    return raw ? { ...EMPTY_REVIEW, ...(JSON.parse(raw) as Partial<ReviewDraft>) } : null;
  } catch {
    return null;
  }
}

export function saveReviewDraft(menuId: string, draft: ReviewDraft | null): void {
  try {
    if (draft && isReviewStarted(draft)) {
      window.sessionStorage.setItem(draftKey(menuId), JSON.stringify(draft));
    } else {
      window.sessionStorage.removeItem(draftKey(menuId));
    }
  } catch {
    // Private mode or full storage: the text still lives in the open form.
  }
}
