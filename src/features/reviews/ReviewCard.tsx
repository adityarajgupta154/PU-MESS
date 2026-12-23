import { memo, useState } from 'react';
import { Camera, Flag, Pencil, Star } from 'lucide-react';
import { Card, StatusBadge, VerificationBadge } from '@/components/ui';
import { buildCloudinaryUrl } from '@/lib/cloudinaryUrl';
import { cn } from '@/lib/cn';
import type { PhotoComment } from '@/types/domain';
import { formatRelativeTime, getEditMinutesRemaining } from './helpers';

interface ReviewCardProps {
  comment: PhotoComment;
  isMine: boolean;
  isPinned?: boolean;
  thumbnailUrl?: string | null;
  onEdit?: () => void;
  onReport?: (commentId: string) => void;
}

/**
 * Renders user comment text strictly as React text nodes (never dangerouslySetInnerHTML).
 * Author nickname & verified badge come from server-set snapshot fields — zero users/{uid} reads.
 * When pinned (active uploader review within 72h), shows "Photo by [nickname]" badge & thumbnail.
 */
export const ReviewCard = memo(function ReviewCard({
  comment,
  isMine,
  isPinned = false,
  thumbnailUrl,
  onEdit,
  onReport,
}: ReviewCardProps) {
  const canEdit = isMine && getEditMinutesRemaining(comment.editableUntilMs) > 0;
  const [thumbFailed, setThumbFailed] = useState(false);
  const showThumb = Boolean(isPinned && thumbnailUrl && !thumbFailed);

  return (
    <Card
      variant={isPinned ? 'emphasized' : 'flat'}
      padding="md"
      className={cn('space-y-2.5', isPinned && 'border-l-4 border-l-burgundy')}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {showThumb && thumbnailUrl && (
            <img
              src={buildCloudinaryUrl(thumbnailUrl, 160)}
              alt={`Photo by ${comment.authorNickname}`}
              width={40}
              height={40}
              loading="lazy"
              decoding="async"
              onError={() => setThumbFailed(true)}
              className="h-10 w-10 shrink-0 rounded-lg bg-cream-deep object-cover"
            />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-semibold text-charcoal">
              {comment.authorNickname}
            </span>
            {isMine && <StatusBadge tone="neutral">You</StatusBadge>}
            {comment.authorVerified && <VerificationBadge status="verified" />}
            {isPinned && (
              <StatusBadge tone="burgundy" icon={<Camera className="h-3 w-3" />}>
                Photo by {comment.authorNickname}
              </StatusBadge>
            )}
          </div>
        </div>
        <p className="text-xs tabular-nums text-charcoal-subtle">
          {formatRelativeTime(comment.createdAtMs)}
        </p>
      </div>

      {comment.ratings && (
        <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-charcoal-muted">
          {(['taste', 'appearance', 'freshness'] as const).map((key) => (
            <div key={key} className="inline-flex items-center gap-1">
              <dt className="capitalize">{key}</dt>
              <dd className="inline-flex items-center gap-0.5 font-semibold tabular-nums text-charcoal">
                {comment.ratings?.[key]}
                <Star className="h-3 w-3 fill-amber text-amber" aria-hidden="true" />
                <span className="sr-only">out of 5</span>
              </dd>
            </div>
          ))}
        </dl>
      )}

      {comment.comment && (
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-charcoal">
          {comment.comment}
        </p>
      )}

      {(canEdit || (!isMine && onReport)) && (
        <div className="flex items-center justify-end gap-2 border-t border-cream-border pt-2">
          {canEdit && onEdit && (
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-burgundy hover:bg-burgundy-soft"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit</span>
            </button>
          )}
          {!isMine && onReport && (
            <button
              type="button"
              onClick={() => onReport(comment.id)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-charcoal-muted hover:bg-danger-soft hover:text-danger-text"
            >
              <Flag className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Report</span>
            </button>
          )}
        </div>
      )}
    </Card>
  );
});
