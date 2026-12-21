import { useState, type FormEvent } from 'react';
import { Timestamp, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Clock, Lock, Send } from 'lucide-react';
import { Button, Card, StarRating, StatusBadge, Textarea, useToast } from '@/components/ui';
import { db } from '@/lib/firebase';
import { env } from '@/lib/env';
import { callFreeApi } from '@/lib/apiClient';
import { toSafeAuthError } from '@/features/auth/validators';
import type { MealType } from '@/types/domain';
import {
  MAX_REVIEW_COMMENT_LENGTH,
  REVIEW_EDIT_WINDOW_MS,
  computeOverallRating,
  getEditMinutesRemaining,
} from './helpers';
import { checkProfanity } from './profanity';
import type { FoodReviewItem } from './useMealDetail';

interface ReviewFormProps {
  menuId: string;
  hostelId: string;
  mealType: MealType;
  userUid: string;
  nickname: string;
  existingReview: FoodReviewItem | null;
  onSaved: () => Promise<void>;
}

export function ReviewForm({
  menuId,
  hostelId,
  mealType,
  userUid,
  nickname,
  existingReview,
  onSaved,
}: ReviewFormProps) {
  const { showToast } = useToast();

  const [taste, setTaste] = useState(existingReview?.taste ?? 0);
  const [appearance, setAppearance] = useState(existingReview?.appearance ?? 0);
  const [freshness, setFreshness] = useState(existingReview?.freshness ?? 0);
  const [comment, setComment] = useState(existingReview?.comment ?? '');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const editMinsLeft = existingReview ? getEditMinutesRemaining(existingReview.editableUntilMs) : 0;
  const isEditing = Boolean(existingReview && editMinsLeft > 0);
  const isLocked = Boolean(existingReview && editMinsLeft === 0);

  if (isLocked && existingReview) {
    return (
      <Card variant="tinted" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-serif text-lg font-semibold text-charcoal">Your review is saved</h3>
          <StatusBadge tone="neutral" icon={<Lock className="h-3.5 w-3.5" />}>
            Edit window closed
          </StatusBadge>
        </div>
        <p className="text-sm text-charcoal-muted">
          One review is allowed per student per meal each day. Your 30-minute edit window has ended.
        </p>
        <div className="pt-1">
          <StarRating label="Your rating" value={existingReview.overall} readOnly size="sm" />
        </div>
      </Card>
    );
  }

  const previewOverall =
    taste > 0 && appearance > 0 && freshness > 0
      ? computeOverallRating(taste, appearance, freshness)
      : null;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (taste < 1 || appearance < 1 || freshness < 1) {
      setError('Rate taste, appearance, and freshness (1 to 5 stars each).');
      return;
    }

    const trimmedComment = comment.trim();
    if (trimmedComment.length > MAX_REVIEW_COMMENT_LENGTH) {
      setError(`Keep your comment within ${MAX_REVIEW_COMMENT_LENGTH} characters.`);
      return;
    }

    if (trimmedComment.length > 0 && checkProfanity(trimmedComment).hasProfanity) {
      setError('Please keep your review respectful and remove offensive language.');
      return;
    }

    const overall = computeOverallRating(taste, appearance, freshness);
    const reviewId = `${userUid}_${menuId}`;
    setSubmitting(true);

    try {
      if (isEditing && existingReview) {
        await updateDoc(doc(db, 'foodReviews', reviewId), {
          taste,
          appearance,
          freshness,
          overall,
          comment: trimmedComment,
          updatedAt: serverTimestamp(),
        });
        showToast({ tone: 'success', title: 'Review updated' });
      } else {
        await setDoc(doc(db, 'foodReviews', reviewId), {
          uid: userUid,
          hostelId,
          menuId,
          mealType,
          taste,
          appearance,
          freshness,
          overall,
          comment: trimmedComment,
          authorNickname: nickname.slice(0, 24),
          authorVerified: true,
          helpfulCount: 0,
          status: 'visible',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          editableUntil: Timestamp.fromMillis(Date.now() + REVIEW_EDIT_WINDOW_MS),
        });
        showToast({
          tone: 'success',
          title: 'Review posted',
          description: 'You can edit it for the next 30 minutes.',
        });
      }
      if (!env.useFunctionsHostel) {
        // Trigger free Vercel serverless rating aggregator (best-effort; rules keep aggregates read-only).
        await callFreeApi('/api/recompute-rating', { menuId }).catch(() => undefined);
      }
      await onSaved();
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'permission-denied') {
        setError(
          'Unable to save review. You may have already reviewed this meal or the edit window expired.',
        );
      } else {
        setError(toSafeAuthError(err, 'Could not submit review right now.'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif text-xl font-semibold text-charcoal">
            {isEditing ? 'Edit your review' : 'Rate this meal'}
          </h3>
          {isEditing && (
            <StatusBadge tone="amber" icon={<Clock className="h-3.5 w-3.5" />}>
              {editMinsLeft} min left to edit
            </StatusBadge>
          )}
        </div>

        <div className="divide-y divide-cream-border">
          <div className="py-1.5">
            <StarRating label="Taste" value={taste} onChange={setTaste} />
          </div>
          <div className="py-1.5">
            <StarRating label="Appearance" value={appearance} onChange={setAppearance} />
          </div>
          <div className="py-1.5">
            <StarRating label="Freshness" value={freshness} onChange={setFreshness} />
          </div>
        </div>

        {previewOverall !== null && (
          <div className="flex items-center justify-between rounded-xl bg-cream px-4 py-2.5 text-sm">
            <span className="font-medium text-charcoal-muted">Calculated overall</span>
            <span className="font-serif text-lg font-semibold tabular-nums text-charcoal">
              {previewOverall.toFixed(1)} / 5
            </span>
          </div>
        )}

        <Textarea
          label="Short comment (optional)"
          placeholder="How was the spice level, temperature, or portion size?"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={MAX_REVIEW_COMMENT_LENGTH}
          showCount
          helperText="Real mess feedback only. Respectful English/Hinglish text. No personal info."
        />

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger-text"
          >
            {error}
          </div>
        )}

        <Button
          type="submit"
          size="lg"
          fullWidth
          loading={submitting}
          leftIcon={<Send className="h-4 w-4" />}
        >
          {isEditing ? 'Save changes' : 'Post review'}
        </Button>
      </form>
    </Card>
  );
}
