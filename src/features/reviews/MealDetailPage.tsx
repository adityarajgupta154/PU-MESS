import { lazy, Suspense, useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Camera,
  Clock,
  Flag,
  ShieldAlert,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  ImageCarousel,
  MealStatusBadge,
  ReviewSkeleton,
  Skeleton,
  StatusBadge,
  VerificationBadge,
  useToast,
} from '@/components/ui';
import { PageMotion } from '@/components/motion/PageMotion';
import { callFreeApi } from '@/lib/apiClient';
import { db } from '@/lib/firestore';
import { env } from '@/lib/env';
import { cn } from '@/lib/cn';
import { ROUTES } from '@/lib/constants';
import { useAuth } from '@/features/auth/AuthContext';
import { toSafeAuthError } from '@/features/auth/validators';
import { resolveHostelName } from '@/features/hostels/useHostels';
import {
  MEAL_LABELS,
  formatTimeWindow,
  getIstDateKey,
  isMealWindowOpenNow,
} from '@/features/menu/istTime';
import { useMinuteClock } from '@/features/menu/useMinuteClock';
import { aggregateMealReaction, computeMealVerdict } from '@/features/menu/verdict';
import { formatRelativeTime } from './helpers';
import { ReportModal } from './ReportModal';
import { ReviewCard } from './ReviewCard';
import { ReviewForm } from './ReviewForm';
import { VoteReactionBar } from './VoteReactionBar';
import { useMealDetail } from './useMealDetail';

const VoteStatsSheet = lazy(() =>
  import('./VoteStatsSheet').then((m) => ({ default: m.VoteStatsSheet })),
);

const USE_DIRECT_IMAGE_VOTES = import.meta.env.VITE_USE_DIRECT_IMAGE_VOTES === 'true';

export function MealDetailPage() {
  const { mealId } = useParams<{ mealId: string }>();
  return <MealDetail key={mealId} mealId={mealId} />;
}

function MealDetail({ mealId }: { mealId: string | undefined }) {
  useMinuteClock();
  const { profile, isPending } = useAuth();
  const { showToast } = useToast();

  const {
    menu,
    wrongHostel,
    activePhoto,
    setActivePhoto,
    shardTotals,
    shardsLoading,
    shardsError,
    retryShards,
    pinnedComments,
    regularComments,
    comments,
    commentsLoading,
    commentsError,
    hasMoreComments,
    showMoreComments,
    retryComments,
    myComment,
    myVote,
    setMyVote,
    mealTimes,
    isBannedFromSlot,
    loading,
    error,
    reload,
  } = useMealDetail(mealId, profile?.uid, profile?.hostelId);

  const [reportOpen, setReportOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [voting, setVoting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [optimisticDelta, setOptimisticDelta] = useState<{ likes: number; dislikes: number }>({
    likes: 0,
    dislikes: 0,
  });

  const scrollToCommentForm = useCallback(() => {
    document.getElementById('comment-form')?.scrollIntoView({ behavior: 'auto', block: 'center' });
  }, []);

  if (loading) {
    return (
      <div className="space-y-5" role="status" aria-label="Loading meal details">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="aspect-[16/10] w-full rounded-card" />
        <Skeleton className="h-28 w-full rounded-card" />
        <ReviewSkeleton />
      </div>
    );
  }

  if (wrongHostel) {
    return (
      <PageMotion className="py-8">
        <ErrorState
          title="Different hostel meal"
          description="Photos, votes, and comments are strictly hostel-specific. You can only view meals for your assigned hostel."
          action={
            <Link to={ROUTES.dashboard}>
              <Button variant="primary">Back to your dashboard</Button>
            </Link>
          }
        />
      </PageMotion>
    );
  }

  if (error || !menu) {
    return (
      <PageMotion className="py-8">
        <ErrorState
          description={error ?? 'Could not load this meal.'}
          onRetry={() => void reload()}
        />
      </PageMotion>
    );
  }

  const hostelName = resolveHostelName(menu.hostelId);
  const mealLabel = MEAL_LABELS[menu.mealType];
  const windowOpen =
    menu.date === getIstDateKey() &&
    (env.bypassMealWindow || isMealWindowOpenNow({ [menu.mealType]: mealTimes }, menu.mealType));
  const isUploader = Boolean(activePhoto && profile && activePhoto.uploadedBy === profile.uid);

  // Prefer live distributed shard sum when present; otherwise use summary doc counts + optimistic delta
  const baseLikes = shardTotals.hasShards ? shardTotals.likeCount : (activePhoto?.likeCount ?? 0);
  const baseDislikes = shardTotals.hasShards
    ? shardTotals.dislikeCount
    : (activePhoto?.dislikeCount ?? 0);
  const liveLikes = Math.max(0, baseLikes + optimisticDelta.likes);
  const liveDislikes = Math.max(0, baseDislikes + optimisticDelta.dislikes);

  const mealReaction = aggregateMealReaction(
    activePhoto ? [{ likeCount: liveLikes, dislikeCount: liveDislikes }] : [],
  );
  const verdict = computeMealVerdict({
    likeCount: mealReaction.likeCount,
    dislikeCount: mealReaction.dislikeCount,
    status: menu.status,
  });

  async function handleVote(choice: 'like' | 'dislike') {
    if (!activePhoto || !profile || isUploader || isPending || voting) return;
    setVoting(true);

    const prevVote = myVote;
    const nextAction = prevVote === choice ? 'remove' : choice;
    const nextVote: 'like' | 'dislike' | null = nextAction === 'remove' ? null : choice;

    const likesDelta = (nextVote === 'like' ? 1 : 0) - (prevVote === 'like' ? 1 : 0);
    const dislikesDelta = (nextVote === 'dislike' ? 1 : 0) - (prevVote === 'dislike' ? 1 : 0);

    // Immediate optimistic update
    setMyVote(nextVote);
    setOptimisticDelta({ likes: likesDelta, dislikes: dislikesDelta });

    try {
      if (USE_DIRECT_IMAGE_VOTES) {
        const voteRef = doc(db, 'imageVotes', `${activePhoto.id}_${profile.uid}`);
        if (nextVote === null) {
          await deleteDoc(voteRef);
        } else if (prevVote === null) {
          await setDoc(voteRef, {
            imageId: activePhoto.id,
            slotId: activePhoto.slotId,
            hostelId: activePhoto.hostelId,
            uid: profile.uid,
            value: nextVote === 'like' ? 1 : -1,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(voteRef, {
            value: nextVote === 'like' ? 1 : -1,
            updatedAt: serverTimestamp(),
          });
        }
        // Shard listener updates live totals shortly after trigger runs
        setOptimisticDelta({ likes: 0, dislikes: 0 });
      } else {
        const res = await callFreeApi<{
          userVote: 'like' | 'dislike' | null;
          likeCount: number;
          dislikeCount: number;
        }>('/api/vote-photo', {
          imageId: activePhoto.id,
          photoId: activePhoto.id,
          vote: nextAction,
        });
        setMyVote(res.userVote);
        setActivePhoto((prev) =>
          prev
            ? {
                ...prev,
                likeCount: res.likeCount,
                dislikeCount: res.dislikeCount,
              }
            : prev,
        );
        setOptimisticDelta({ likes: 0, dislikes: 0 });
      }
    } catch (err) {
      // Revert optimistic update cleanly on failure
      setMyVote(prevVote);
      setOptimisticDelta({ likes: 0, dislikes: 0 });
      showToast({
        tone: 'error',
        title: 'Could not save vote',
        description: toSafeAuthError(err),
      });
    } finally {
      setVoting(false);
    }
  }

  async function handleDeleteOwnPhoto() {
    if (!activePhoto || deleting) return;
    setDeleting(true);
    try {
      await callFreeApi('/api/delete-photo', {
        photoId: activePhoto.id,
        mode: 'self',
      });
      showToast({
        tone: 'success',
        title: 'Photo deleted',
        description: 'The meal slot is open again.',
      });
      await reload();
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Could not delete photo',
        description: toSafeAuthError(err),
      });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <PageMotion className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between gap-2">
        <Link
          to={ROUTES.dashboard}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-charcoal-muted hover:text-burgundy"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to dashboard
        </Link>
        <span className="inline-flex items-center gap-1 text-xs tabular-nums text-charcoal-muted">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          {formatTimeWindow(mealTimes.startTime, mealTimes.endTime)} IST
        </span>
      </div>

      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-serif text-3xl font-semibold tracking-[-0.02em] text-charcoal sm:text-4xl">
            {mealLabel}
          </h1>
          {menu.status !== 'scheduled' && <MealStatusBadge status={menu.status} />}
          <StatusBadge tone={verdict.tone}>{verdict.label}</StatusBadge>
        </div>
        <p className="text-sm text-charcoal-muted">
          {hostelName} · <span className="tabular-nums">{menu.date}</span>
        </p>
        {menu.foodItems.length > 0 && (
          <p className="text-sm leading-relaxed text-charcoal">{menu.foodItems.join(' · ')}</p>
        )}
      </header>

      {/* Meal-level Food reaction summary feeding "Should I go?" verdict */}
      {activePhoto && (
        <Card variant="flat" padding="md" className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-charcoal-muted">
              Food reaction · Should I go?
            </h2>
            <StatusBadge tone={verdict.tone}>{verdict.label}</StatusBadge>
          </div>
          <p className="font-serif text-xl font-semibold text-charcoal">{verdict.headline}</p>
          <p className="text-xs text-charcoal-muted">{verdict.detail}</p>
        </Card>
      )}

      {isPending && (
        <div
          role="status"
          className="rounded-xl border border-warning-border bg-warning-soft px-4 py-3 text-xs font-medium text-warning-text"
        >
          Waiting for admin approval — browse only. Voting, commenting, uploading, and reporting
          unlock once approved.
        </div>
      )}

      {/* Empty slot vs Filled slot */}
      {!activePhoto ? (
        <Card className="space-y-4 py-10 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-burgundy-soft text-burgundy">
            <Camera className="h-7 w-7" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2 className="font-serif text-2xl font-semibold text-charcoal">
              No photo yet. Be the first to upload.
            </h2>
            <p className="mx-auto max-w-md text-sm text-charcoal-muted">
              {isBannedFromSlot
                ? 'Your previous photo for this meal was hidden, so you cannot upload again for this slot.'
                : windowOpen
                  ? 'Upload window is open right now — the first valid photo claims this meal slot.'
                  : `Upload window is closed. Allowed time: ${formatTimeWindow(mealTimes.startTime, mealTimes.endTime)} IST.`}
            </p>
          </div>
          {!isBannedFromSlot && (
            <div className="flex justify-center">
              {windowOpen ? (
                <Link to={`${ROUTES.upload}?mealId=${menu.id}`}>
                  <Button variant="primary" size="lg" leftIcon={<Camera className="h-4 w-4" />}>
                    Upload food photo
                  </Button>
                </Link>
              ) : (
                <Button
                  variant="secondary"
                  size="lg"
                  disabled
                  leftIcon={<Clock className="h-4 w-4" />}
                >
                  Opens {formatTimeWindow(mealTimes.startTime, mealTimes.endTime)} IST
                </Button>
              )}
            </div>
          )}
        </Card>
      ) : (
        <>
          <Card padding="none" className="overflow-hidden">
            <ImageCarousel
              className="rounded-none shadow-none"
              images={[
                {
                  id: activePhoto.id,
                  url: activePhoto.imageUrl,
                  alt: `${mealLabel} photo uploaded by ${activePhoto.authorNickname}`,
                },
              ]}
            />

            <div className="space-y-4 p-4 sm:p-5">
              {/* Uploader attribution + actions */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-charcoal">
                      {activePhoto.authorNickname}
                      {isUploader ? ' (You)' : ''}
                    </span>
                    {activePhoto.authorVerified && <VerificationBadge status="verified" />}
                  </div>
                  <p className="text-xs tabular-nums text-charcoal-subtle">
                    Uploaded {formatRelativeTime(activePhoto.uploadedAtMs)} · Auto-deletes after 72h
                  </p>
                </div>

                {isUploader ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!windowOpen}
                    loading={deleting}
                    leftIcon={<Trash2 className="h-4 w-4" />}
                    onClick={() => void handleDeleteOwnPhoto()}
                  >
                    {windowOpen ? 'Delete photo' : 'Delete closed'}
                  </Button>
                ) : (
                  !isPending && (
                    <button
                      type="button"
                      onClick={() => setReportOpen(true)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-charcoal-muted hover:bg-danger-soft hover:text-danger-text"
                    >
                      <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Report wrong photo</span>
                    </button>
                  )
                )}
              </div>

              {/* Live Like vs Dislike split bar + See stats trigger */}
              <div className="border-t border-cream-border pt-4">
                <VoteReactionBar
                  likeCount={liveLikes}
                  dislikeCount={liveDislikes}
                  loading={
                    shardsLoading &&
                    !shardTotals.hasShards &&
                    activePhoto.likeCount + activePhoto.dislikeCount === 0
                  }
                  error={shardsError}
                  onRetry={retryShards}
                  onOpenStats={() => setStatsOpen(true)}
                />
              </div>

              {/* Vote buttons OR own-photo disabled message */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                {isUploader ? (
                  <p className="text-xs font-medium text-charcoal-muted">
                    You uploaded this photo, voting is disabled.
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={isPending || voting}
                      aria-pressed={myVote === 'like'}
                      onClick={() => void handleVote('like')}
                      className={cn(
                        'inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60',
                        myVote === 'like'
                          ? 'border-sage bg-sage text-white'
                          : 'border-cream-border bg-cream text-charcoal hover:border-sage hover:text-sage-text',
                      )}
                    >
                      <ThumbsUp className="h-4 w-4" aria-hidden="true" />
                      <span>Like</span>
                      <span className="tabular-nums">({liveLikes})</span>
                    </button>

                    <button
                      type="button"
                      disabled={isPending || voting}
                      aria-pressed={myVote === 'dislike'}
                      onClick={() => void handleVote('dislike')}
                      className={cn(
                        'inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60',
                        myVote === 'dislike'
                          ? 'border-burgundy bg-burgundy text-white'
                          : 'border-cream-border bg-cream text-charcoal hover:border-burgundy hover:text-burgundy',
                      )}
                    >
                      <ThumbsDown className="h-4 w-4" aria-hidden="true" />
                      <span>Dislike</span>
                      <span className="tabular-nums">({liveDislikes})</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </Card>

          {/* Gentle optional prompt for uploader when they haven't added a review yet */}
          {isUploader && !myComment && !isPending && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-border bg-amber-soft px-4 py-3 text-sm text-amber-text">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>Add your review below so others know how the food was.</p>
            </div>
          )}

          {/* Optional single comment form (hidden while pending approval) */}
          {!isPending && (
            <div id="comment-form">
              <ReviewForm
                photoId={activePhoto.id}
                isUploader={isUploader}
                existingComment={myComment}
                onSaved={reload}
              />
            </div>
          )}

          {/* Hostel-specific real-time comments list (pinned uploader reviews first, then rest) */}
          <section aria-label="Student comments" className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-2xl font-semibold text-charcoal">
                Comments (
                {commentsLoading
                  ? '…'
                  : commentsError
                    ? '—'
                    : hasMoreComments
                      ? `${comments.length}+`
                      : comments.length}
                )
              </h2>
              <span className="inline-flex items-center gap-1 text-xs text-charcoal-muted">
                <ShieldAlert className="h-3.5 w-3.5 text-sage" aria-hidden="true" />
                Hostel-specific only
              </span>
            </div>

            {commentsLoading ? (
              <div className="space-y-3" role="status" aria-label="Loading comments">
                <ReviewSkeleton />
                <ReviewSkeleton />
              </div>
            ) : commentsError ? (
              <ErrorState
                title="Could not load comments"
                description={commentsError}
                onRetry={retryComments}
              />
            ) : comments.length === 0 ? (
              <EmptyState
                title="No comments yet"
                description={`Share a quick note about today’s ${mealLabel.toLowerCase()} for ${hostelName}.`}
              />
            ) : (
              <div className="long-list space-y-3">
                {pinnedComments.map((comment) => (
                  <ReviewCard
                    key={comment.id}
                    comment={comment}
                    isMine={comment.uid === profile?.uid}
                    isPinned
                    thumbnailUrl={
                      comment.photoThumbnailUrl ??
                      (comment.photoId === activePhoto.id ? activePhoto.imageUrl : null)
                    }
                    onEdit={scrollToCommentForm}
                  />
                ))}
                {regularComments.map((comment) => (
                  <ReviewCard
                    key={comment.id}
                    comment={comment}
                    isMine={comment.uid === profile?.uid}
                    onEdit={scrollToCommentForm}
                  />
                ))}
                {hasMoreComments && (
                  <div className="flex justify-center pt-1">
                    <Button variant="outline" onClick={showMoreComments}>
                      Show more comments
                    </Button>
                  </div>
                )}
              </div>
            )}
          </section>

          {statsOpen && (
            <Suspense fallback={null}>
              <VoteStatsSheet
                open={statsOpen}
                onClose={() => setStatsOpen(false)}
                imageId={activePhoto.id}
                likeCount={liveLikes}
                dislikeCount={liveDislikes}
                uploadedAtMs={activePhoto.uploadedAtMs}
              />
            </Suspense>
          )}

          <ReportModal
            open={reportOpen}
            onClose={() => setReportOpen(false)}
            photoId={activePhoto.id}
            onReported={async () => {
              await reload();
            }}
          />
        </>
      )}
    </PageMotion>
  );
}
