import { useEffect, useState, type FormEvent } from 'react';
import { Clock, Lock, Send } from 'lucide-react';
import { Button, Card, StatusBadge, Textarea, useToast } from '@/components/ui';
import { callFreeApi } from '@/lib/apiClient';
import { toSafeAuthError } from '@/features/auth/validators';
import type { PhotoComment } from '@/types/domain';
import { MAX_COMMENT_LENGTH, getEditMinutesRemaining } from './helpers';
import { checkProfanity } from './profanity';

interface ReviewFormProps {
  photoId: string;
  existingComment: PhotoComment | null;
  onSaved: () => Promise<void>;
}

export function ReviewForm({ photoId, existingComment, onSaved }: ReviewFormProps) {
  const { showToast } = useToast();
  const [comment, setComment] = useState(existingComment?.comment ?? '');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setComment(existingComment?.comment ?? '');
  }, [existingComment?.id, existingComment?.comment]);

  const editMinsLeft = existingComment
    ? getEditMinutesRemaining(existingComment.editableUntilMs)
    : 0;
  const isEditing = Boolean(existingComment && editMinsLeft > 0);
  const isLocked = Boolean(existingComment && editMinsLeft === 0);

  if (isLocked && existingComment) {
    return (
      <Card variant="tinted" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-serif text-lg font-semibold text-charcoal">Your comment is saved</h3>
          <StatusBadge tone="neutral" icon={<Lock className="h-3.5 w-3.5" />}>
            Edit window closed
          </StatusBadge>
        </div>
        <p className="text-sm text-charcoal-muted">
          One comment is allowed per student per photo. Your 30-minute edit window has ended.
        </p>
      </Card>
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const trimmedComment = comment.trim();
    if (trimmedComment.length === 0) {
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
        comment: trimmedComment,
      });
      showToast({
        tone: 'success',
        title: isEditing ? 'Comment updated' : 'Comment posted',
        description: isEditing ? undefined : 'You can edit it for the next 30 minutes.',
      });
      await onSaved();
    } catch (err) {
      setError(toSafeAuthError(err, 'Could not submit comment right now.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif text-xl font-semibold text-charcoal">
            {isEditing ? 'Edit your comment' : 'Add a comment (optional)'}
          </h3>
          {isEditing && (
            <StatusBadge tone="amber" icon={<Clock className="h-3.5 w-3.5" />}>
              {editMinsLeft} min left to edit
            </StatusBadge>
          )}
        </div>

        <Textarea
          label="Short comment"
          placeholder="How does it look? Fresh, cold, good portion, or skipped?"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={MAX_COMMENT_LENGTH}
          showCount
          helperText="Real mess feedback only. Respectful English/Hinglish text. Max 500 characters."
        />

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger-text"
          >
            {error}
          </div>
        )}

        <div className="sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-10 -mx-1 rounded-xl bg-white/95 p-1 backdrop-blur lg:static lg:mx-0 lg:bg-transparent lg:p-0">
          <Button
            type="submit"
            size="lg"
            fullWidth
            loading={submitting}
            leftIcon={<Send className="h-4 w-4" />}
          >
            {isEditing ? 'Save changes' : 'Post comment'}
          </Button>
        </div>
      </form>
    </Card>
  );
}
