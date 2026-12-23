import { useEffect, useState, type FormEvent } from 'react';
import { Clock, Lock, Send } from 'lucide-react';
import { Button, Card, StatusBadge, Textarea, useToast } from '@/components/ui';
import { callFreeApi } from '@/lib/apiClient';
import { cn } from '@/lib/cn';
import { toSafeAuthError } from '@/features/auth/validators';
import type { PhotoComment } from '@/types/domain';
import { MAX_COMMENT_LENGTH, getEditMinutesRemaining } from './helpers';
import { checkProfanity } from './profanity';
import { ReviewFields, type ReviewDraft } from './ReviewFields';
import { EMPTY_REVIEW, getReviewProblem } from './reviewDraft';

interface ReviewFormProps {
  photoId: string;
  /** The student who posted the photo also rates the meal with stars. */
  isUploader: boolean;
  existingComment: PhotoComment | null;
  onSaved: () => Promise<void>;
}

function toDraft(existing: PhotoComment | null): ReviewDraft {
  return { ...EMPTY_REVIEW, ...existing?.ratings, comment: existing?.comment ?? '' };
}

export function ReviewForm({ photoId, isUploader, existingComment, onSaved }: ReviewFormProps) {
  const { showToast } = useToast();
  const [draft, setDraft] = useState<ReviewDraft>(() => toDraft(existingComment));
  const noun = isUploader ? 'review' : 'comment';
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (existingComment) setDraft(toDraft(existingComment));
    // Only a saved change may replace what the student is typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existingComment?.id, existingComment?.updatedAtMs]);

  const editMinsLeft = existingComment
    ? getEditMinutesRemaining(existingComment.editableUntilMs)
    : 0;
  const isEditing = Boolean(existingComment && editMinsLeft > 0);
  const isLocked = Boolean(existingComment && editMinsLeft === 0);

  if (isLocked && existingComment) {
    return (
      <Card variant="tinted" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-serif text-lg font-semibold text-charcoal">Your {noun} is saved</h3>
          <StatusBadge tone="neutral" icon={<Lock className="h-3.5 w-3.5" />}>
            Edit window closed
          </StatusBadge>
        </div>
        <p className="text-sm text-charcoal-muted">
          One {noun} is allowed per student per photo. Your 30-minute edit window has ended.
        </p>
      </Card>
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const trimmedComment = draft.comment.trim();
    if (isUploader) {
      const problem = getReviewProblem(draft);
      if (problem) {
        setError(problem);
        return;
      }
    } else if (trimmedComment.length === 0) {
      setError('Write a short comment before posting.');
      return;
    }
    if (trimmedComment.length > MAX_COMMENT_LENGTH) {
      setError(`Keep your comment within ${MAX_COMMENT_LENGTH} characters.`);
      return;
    }
    if (checkProfanity(trimmedComment).hasProfanity) {
      setError('Please keep your comment respectful and remove offensive language.');
      return;
    }

    setSubmitting(true);
    try {
      await callFreeApi<{ edited: boolean }>('/api/comment-photo', {
        photoId,
        ...(isUploader ? { review: draft } : { comment: trimmedComment }),
      });
      showToast({
        tone: 'success',
        title: `${isUploader ? 'Review' : 'Comment'} ${isEditing ? 'updated' : 'posted'}`,
        description: isEditing ? undefined : 'You can edit it for the next 30 minutes.',
      });
      await onSaved();
    } catch (err) {
      setError(
        toSafeAuthError(err, `Could not save your ${noun} right now. Your text is still here.`),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif text-xl font-semibold text-charcoal">
            {isEditing ? `Edit your ${noun}` : `Add a ${noun} (optional)`}
          </h3>
          {isEditing && (
            <StatusBadge tone="amber" icon={<Clock className="h-3.5 w-3.5" />}>
              {editMinsLeft} min left to edit
            </StatusBadge>
          )}
        </div>

        {isUploader ? (
          <ReviewFields value={draft} onChange={setDraft} disabled={submitting} />
        ) : (
          <Textarea
            label="Short comment"
            placeholder="How does it look? Fresh, cold, good portion, or skipped?"
            value={draft.comment}
            onChange={(e) => setDraft({ ...draft, comment: e.target.value })}
            maxLength={MAX_COMMENT_LENGTH}
            showCount
            helperText="Real mess feedback only. Respectful English/Hinglish text. Max 500 characters."
          />
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger-text"
          >
            {error}
          </div>
        )}

        <div
          className={cn(
            // The review form is taller than the phone screen, so a sticky button would hide stars.
            !isUploader &&
              'sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-10 -mx-1 rounded-xl bg-white p-1 lg:static lg:mx-0 lg:bg-transparent lg:p-0',
          )}
        >
          <Button
            type="submit"
            size="lg"
            fullWidth
            loading={submitting}
            leftIcon={<Send className="h-4 w-4" />}
          >
            {isEditing ? 'Save changes' : `Post ${noun}`}
          </Button>
        </div>
      </form>
    </Card>
  );
}
