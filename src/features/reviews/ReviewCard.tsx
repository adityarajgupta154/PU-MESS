import { Card, VerificationBadge } from '@/components/ui';
import type { PhotoComment } from '@/types/domain';
import { formatRelativeTime } from './helpers';

interface ReviewCardProps {
  comment: PhotoComment;
  isMine: boolean;
}

/**
 * Renders user comment text strictly as React text nodes (never dangerouslySetInnerHTML).
 */
export function ReviewCard({ comment, isMine }: ReviewCardProps) {
  return (
    <Card variant="flat" padding="md" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-sm font-semibold text-charcoal">
            {comment.authorNickname}
            {isMine ? ' (You)' : ''}
          </span>
          {comment.authorVerified && <VerificationBadge status="verified" />}
        </div>
        <p className="text-xs tabular-nums text-charcoal-subtle">
          {formatRelativeTime(comment.createdAtMs)}
        </p>
      </div>

      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-charcoal">
        {comment.comment}
      </p>
    </Card>
  );
}
