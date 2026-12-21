import { Flag, Pencil } from 'lucide-react';
import { Card, StatusBadge, VerificationBadge } from '@/components/ui';
import type { PhotoComment } from '@/types/domain';
import { formatRelativeTime, getEditMinutesRemaining } from './helpers';

interface ReviewCardProps {
  comment: PhotoComment;
  isMine: boolean;
  onEdit?: () => void;
  onReport?: (commentId: string) => void;
}

/**
 * Renders user comment text strictly as React text nodes (never dangerouslySetInnerHTML).
 * Author nickname & verified badge come from server-set snapshot fields — zero users/{uid} reads.
 */
export function ReviewCard({ comment, isMine, onEdit, onReport }: ReviewCardProps) {
  const canEdit = isMine && getEditMinutesRemaining(comment.editableUntilMs) > 0;

  return (
    <Card variant="flat" padding="md" className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-sm font-semibold text-charcoal">
            {comment.authorNickname}
          </span>
          {isMine && <StatusBadge tone="neutral">You</StatusBadge>}
          {comment.authorVerified && <VerificationBadge status="verified" />}
        </div>
        <p className="text-xs tabular-nums text-charcoal-subtle">
          {formatRelativeTime(comment.createdAtMs)}
        </p>
      </div>

      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-charcoal">
        {comment.comment}
      </p>

      {(canEdit || (!isMine && onReport)) && (
        <div className="flex items-center justify-end gap-2 border-t border-cream-border pt-2">
          {canEdit && onEdit && (
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-burgundy transition-colors hover:bg-burgundy-soft"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit</span>
            </button>
          )}
          {!isMine && onReport && (
            <button
              type="button"
              onClick={() => onReport(comment.id)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-charcoal-muted transition-colors hover:bg-danger-soft hover:text-danger-text"
            >
              <Flag className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Report</span>
            </button>
          )}
        </div>
      )}
    </Card>
  );
}
