import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { X } from 'lucide-react';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { db } from '@/lib/firestore';
import type { VoteBucket } from '@/types/domain';

interface VoteStatsSheetProps {
  open: boolean;
  onClose: () => void;
  imageId: string;
  likeCount: number;
  dislikeCount: number;
  uploadedAtMs: number;
}

function formatHourLabel(ms: number): string {
  return new Date(ms).toLocaleTimeString('en-IN', {
    hour: 'numeric',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

/**
 * Responsive reaction stats sheet:
 * - Bottom sheet on mobile
 * - Side panel on desktop
 * Hand-written lightweight SVG donut + hourly vote bars (zero extra chart bundle).
 */
export function VoteStatsSheet({
  open,
  onClose,
  imageId,
  likeCount,
  dislikeCount,
  uploadedAtMs,
}: VoteStatsSheetProps) {
  const [buckets, setBuckets] = useState<VoteBucket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !imageId) return;
    setLoading(true);
    setError(null);

    const q = query(
      collection(db, 'foodImages', imageId, 'voteBuckets'),
      orderBy('hourStartMs', 'asc'),
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              hourStartMs: Number(data.hourStartMs ?? 0),
              likes: Math.max(0, Math.round(Number(data.likes ?? 0))),
              dislikes: Math.max(0, Math.round(Number(data.dislikes ?? 0))),
            };
          })
          .filter((b) => b.likes > 0 || b.dislikes > 0);
        setBuckets(list);
        setError(null);
        setLoading(false);
      },
      (err) => {
        if (import.meta.env.DEV) {
          console.error('[voteBuckets listener]', err);
        }
        setError('Could not load hourly reaction trend right now.');
        setLoading(false);
      },
    );

    return () => unsub();
  }, [open, imageId, retryKey]);

  if (!open) return null;

  const likes = Math.max(0, Math.round(likeCount));
  const dislikes = Math.max(0, Math.round(dislikeCount));
  const total = likes + dislikes;
  const likePercent = total > 0 ? Math.round((likes / total) * 100) : 0;

  // SVG Donut geometry
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const likeStroke = total > 0 ? (likes / total) * circumference : 0;
  const dislikeStroke = total > 0 ? (dislikes / total) * circumference : 0;

  const maxBucketTotal = Math.max(1, ...buckets.map((b) => b.likes + b.dislikes));

  // Drawn directly in <body>: inside the page, the bottom navigation would cover it.
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center lg:items-stretch lg:justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vote-stats-title"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close reaction stats"
        onClick={onClose}
        className="fixed inset-0 bg-charcoal/50"
      />

      {/* Bottom sheet (mobile) / Side panel (desktop) */}
      <div className="relative z-10 flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-cream-border bg-cream lg:h-full lg:max-h-none lg:w-[400px] lg:rounded-none lg:rounded-l-3xl">
        <div className="mx-auto mt-2.5 h-1.5 w-12 rounded-full bg-cream-border lg:hidden" />

        <header className="flex items-center justify-between border-b border-cream-border px-5 py-4">
          <div>
            <h2 id="vote-stats-title" className="font-serif text-xl font-semibold text-charcoal">
              Reaction stats
            </h2>
            <p className="text-xs text-charcoal-muted">
              Live breakdown since upload ({formatHourLabel(uploadedAtMs)})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-[44px] w-[44px] items-center justify-center rounded-xl text-charcoal-muted hover:bg-cream-deep hover:text-charcoal"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          {/* Donut summary */}
          <section className="rounded-card border border-cream-border bg-white p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-charcoal-muted">
              Likes vs Dislikes
            </h3>

            {total === 0 ? (
              <div className="py-4">
                <EmptyState
                  title="No votes yet, be the first"
                  description="Like or Dislike this photo to kick off the reaction chart."
                />
              </div>
            ) : (
              <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row sm:justify-around">
                <svg
                  width="148"
                  height="148"
                  viewBox="0 0 148 148"
                  role="img"
                  aria-label={`${likePercent}% liked, ${likes} likes and ${dislikes} dislikes out of ${total} votes`}
                  className="shrink-0"
                >
                  <circle
                    cx="74"
                    cy="74"
                    r={radius}
                    fill="none"
                    stroke="#ECE8DF"
                    strokeWidth="18"
                  />
                  {/* Dislikes segment (#812F35) */}
                  <circle
                    cx="74"
                    cy="74"
                    r={radius}
                    fill="none"
                    stroke="#812F35"
                    strokeWidth="18"
                    strokeDasharray={`${dislikeStroke} ${circumference}`}
                    strokeDashoffset={-likeStroke}
                    transform="rotate(-90 74 74)"
                  />
                  {/* Likes segment (#52745A) */}
                  <circle
                    cx="74"
                    cy="74"
                    r={radius}
                    fill="none"
                    stroke="#52745A"
                    strokeWidth="18"
                    strokeDasharray={`${likeStroke} ${circumference}`}
                    transform="rotate(-90 74 74)"
                  />
                  <text
                    x="74"
                    y="70"
                    textAnchor="middle"
                    className="fill-charcoal font-serif text-2xl font-semibold"
                  >
                    {likePercent}%
                  </text>
                  <text
                    x="74"
                    y="89"
                    textAnchor="middle"
                    className="fill-charcoal-muted text-[11px] font-medium"
                  >
                    {total} vote{total === 1 ? '' : 's'}
                  </text>
                </svg>

                <div className="w-full space-y-2.5 sm:w-auto">
                  <div className="flex items-center justify-between gap-4 rounded-xl bg-sage-soft px-3.5 py-2">
                    <span className="inline-flex items-center gap-2 text-sm font-medium text-sage-text">
                      <span className="h-2.5 w-2.5 rounded-full bg-sage" />
                      Likes
                    </span>
                    <span className="font-semibold tabular-nums text-sage-text">{likes}</span>
                  </div>
                  <div className="flex items-center justify-between gap-4 rounded-xl bg-burgundy-soft px-3.5 py-2">
                    <span className="inline-flex items-center gap-2 text-sm font-medium text-burgundy">
                      <span className="h-2.5 w-2.5 rounded-full bg-burgundy" />
                      Dislikes
                    </span>
                    <span className="font-semibold tabular-nums text-burgundy">{dislikes}</span>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Votes over time (hourly buckets) */}
          <section className="rounded-card border border-cream-border bg-white p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-charcoal-muted">
              Votes over time (per hour)
            </h3>

            {loading ? (
              <Skeleton className="mt-4 h-36 w-full rounded-xl" />
            ) : error ? (
              <div className="mt-3">
                <ErrorState
                  title="Trend unavailable"
                  description={error}
                  onRetry={() => setRetryKey((k) => k + 1)}
                />
              </div>
            ) : buckets.length === 0 ? (
              <p className="mt-3 text-sm text-charcoal-muted">
                No hourly activity recorded yet. Votes appear here by hour as students react.
              </p>
            ) : (
              <div className="mt-4 flex items-end gap-2.5 overflow-x-auto pb-1">
                {buckets.map((b) => {
                  const bucketTotal = b.likes + b.dislikes;
                  const heightPct = Math.max(8, Math.round((bucketTotal / maxBucketTotal) * 100));
                  const likesPct = bucketTotal > 0 ? Math.round((b.likes / bucketTotal) * 100) : 0;
                  const dislikesPct = 100 - likesPct;
                  return (
                    <div
                      key={b.id}
                      className="flex min-w-[44px] flex-1 flex-col items-center gap-1.5"
                      aria-label={`${formatHourLabel(b.hourStartMs)}: ${b.likes} likes, ${b.dislikes} dislikes`}
                    >
                      <span className="text-[11px] font-medium tabular-nums text-charcoal-muted">
                        {bucketTotal}
                      </span>
                      <div className="flex h-28 w-7 flex-col justify-end overflow-hidden rounded-t-lg bg-cream-deep">
                        <div
                          className="flex w-full flex-col overflow-hidden rounded-t-lg"
                          style={{ height: `${heightPct}%` }}
                        >
                          {b.dislikes > 0 && (
                            <div
                              className="w-full bg-burgundy"
                              style={{ height: `${dislikesPct}%` }}
                            />
                          )}
                          {b.likes > 0 && (
                            <div className="w-full bg-sage" style={{ height: `${likesPct}%` }} />
                          )}
                        </div>
                      </div>
                      <span className="whitespace-nowrap text-[10px] tabular-nums text-charcoal-subtle">
                        {formatHourLabel(b.hourStartMs)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>,
    document.body,
  );
}
