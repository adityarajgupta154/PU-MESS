import { Flag, ThumbsUp } from 'lucide-react';
import { Card, StarRating, VerificationBadge } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatRelativeTime } from './helpers';
import type { FoodReviewItem } from './useMealDetail';

interface ReviewCardProps {
  review: FoodReviewItem;
  isMine: boolean;
  hasVotedHelpful: boolean;
  onToggleHelpful: (reviewId: string) => void;
  onReport: (reviewId: string) => void;
}

/**
 * Renders user review text strictly as React text nodes (never dangerouslySetInnerHTML).
 */
export function ReviewCard({
  review,
  isMine,
  hasVotedHelpful,
  onToggleHelpful,
  onReport,
}: ReviewCardProps) {
  return (
    <Card variant="flat" padding="md" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-semibold text-charcoal">
              {review.authorNickname}
              {isMine ? ' (You)' : ''}
            </span>
            {review.authorVerified && <VerificationBadge status="verified" />}
          </div>
          <p className="text-xs tabular-nums text-charcoal-subtle">
            {formatRelativeTime(review.createdAtMs)}
          </p>
        </div>

        <StarRating label="Overall rating" value={review.overall} readOnly size="sm" />
      </div>

      {/* Sub-rating summary */}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-charcoal-muted">
        <span className="tabular-nums">
          Taste <strong className="text-charcoal">{review.taste}</strong>
        </span>
        <span className="tabular-nums">
          Appearance <strong className="text-charcoal">{review.appearance}</strong>
        </span>
        <span className="tabular-nums">
          Freshness <strong className="text-charcoal">{review.freshness}</strong>
        </span>
      </div>

      {review.comment.trim().length > 0 && (
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-charcoal">
          {review.comment}
        </p>
      )}

      <div className="flex items-center justify-between gap-2 border-t border-cream-border pt-2">
        <button
          type="button"
          onClick={() => onToggleHelpful(review.id)}
          aria-pressed={hasVotedHelpful}
          className={cn(
            'inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-colors',
            hasVotedHelpful
              ? 'bg-sage-soft text-sage-text'
              : 'text-charcoal-muted hover:bg-cream hover:text-charcoal',
          )}
        >
          <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="tabular-nums">
            Helpful{review.helpfulCount > 0 ? ` (${review.helpfulCount})` : ''}
          </span>
        </button>

        {!isMine && (
          <button
            type="button"
            onClick={() => onReport(review.id)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-charcoal-muted transition-colors hover:bg-danger-soft hover:text-danger-text"
          >
            <Flag className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Report</span>
          </button>
        )}
      </div>
    </Card>
  );
}
