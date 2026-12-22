import { BarChart3 } from 'lucide-react';
import { Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';

interface VoteReactionBarProps {
  likeCount: number;
  dislikeCount: number;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onOpenStats?: () => void;
  compact?: boolean;
  className?: string;
}

/**
 * Compact horizontal "Like vs Dislike" split bar.
 * Colors: sage green (#52745A) for likes, burgundy (#812F35) for dislikes.
 * Uses transform: scaleX() + opacity only, honoring prefers-reduced-motion.
 */
export function VoteReactionBar({
  likeCount,
  dislikeCount,
  loading = false,
  error = null,
  onRetry,
  onOpenStats,
  compact = false,
  className,
}: VoteReactionBarProps) {
  const likes = Math.max(0, Math.round(likeCount));
  const dislikes = Math.max(0, Math.round(dislikeCount));
  const total = likes + dislikes;
  const likeRatio = total > 0 ? likes / total : 0;
  const dislikeRatio = total > 0 ? dislikes / total : 0;
  const likePercent = total > 0 ? Math.round(likeRatio * 100) : 0;

  if (loading) {
    return (
      <div className={cn('space-y-1.5', className)} role="status" aria-label="Loading votes">
        <Skeleton className={compact ? 'h-2 w-full rounded-full' : 'h-3 w-full rounded-full'} />
        {!compact && <Skeleton className="h-3.5 w-40" />}
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className={cn(
          'flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger-text',
          className,
        )}
      >
        <span>{error}</span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[36px] rounded-lg px-2.5 font-semibold underline hover:opacity-80"
          >
            Retry
          </button>
        )}
      </div>
    );
  }

  const ariaSummary =
    total === 0
      ? 'No votes yet, be the first'
      : `${likePercent}% liked, ${likes} likes and ${dislikes} dislikes, ${total} total votes`;

  const bar = (
    <div
      className={cn(
        'relative w-full overflow-hidden rounded-full bg-cream-deep',
        compact ? 'h-2' : 'h-3',
      )}
      role="img"
      aria-label={ariaSummary}
    >
      {total > 0 && (
        <>
          <div
            className="absolute inset-y-0 left-0 w-full origin-left bg-sage transition-transform duration-300 ease-editorial motion-reduce:transition-none"
            style={{ transform: `scaleX(${likeRatio})` }}
          />
          <div
            className="absolute inset-y-0 right-0 w-full origin-right bg-burgundy transition-transform duration-300 ease-editorial motion-reduce:transition-none"
            style={{ transform: `scaleX(${dislikeRatio})` }}
          />
        </>
      )}
    </div>
  );

  if (compact) {
    return (
      <div className={cn('space-y-1', className)}>
        {bar}
        <p className="text-[11px] font-medium tabular-nums text-charcoal-muted">
          {total === 0 ? 'No votes yet' : `${likePercent}% liked, ${total} vote${total === 1 ? '' : 's'}`}
        </p>
      </div>
    );
  }

  return (
    <div className={cn('space-y-2', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-charcoal-muted">
            Like vs Dislike
          </p>
          <p className="text-sm font-medium tabular-nums text-charcoal">
            {total === 0 ? (
              'No votes yet, be the first'
            ) : (
              <>
                <span className="font-semibold text-sage-text">{likePercent}% liked</span>,{' '}
                {total} vote{total === 1 ? '' : 's'}
              </>
            )}
          </p>
        </div>

        {onOpenStats && (
          <button
            type="button"
            onClick={onOpenStats}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-cream-border bg-white px-3 text-xs font-semibold text-charcoal transition-colors hover:border-burgundy/60 hover:text-burgundy"
          >
            <BarChart3 className="h-4 w-4 text-burgundy" aria-hidden="true" />
            <span>See stats</span>
          </button>
        )}
      </div>

      {onOpenStats ? (
        <button
          type="button"
          onClick={onOpenStats}
          aria-label={`Open reaction stats. ${ariaSummary}`}
          className="block w-full rounded-full py-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-burgundy"
        >
          {bar}
        </button>
      ) : (
        bar
      )}

      {total > 0 && (
        <div className="flex items-center justify-between text-xs tabular-nums text-charcoal-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-sage" aria-hidden="true" />
            Likes: <strong className="text-charcoal">{likes}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            Dislikes: <strong className="text-charcoal">{dislikes}</strong>
            <span className="h-2.5 w-2.5 rounded-full bg-burgundy" aria-hidden="true" />
          </span>
        </div>
      )}
    </div>
  );
}
