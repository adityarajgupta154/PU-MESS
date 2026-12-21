import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Flag,
  MessageSquareText,
  ShieldAlert,
  Star,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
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
  useToast,
} from '@/components/ui';
import { PageMotion } from '@/components/motion/PageMotion';
import { db } from '@/lib/firebase';
import { env } from '@/lib/env';
import { callFreeApi } from '@/lib/apiClient';
import { ROUTES } from '@/lib/constants';
import { useAuth } from '@/features/auth/AuthContext';
import { toSafeAuthError } from '@/features/auth/validators';
import { resolveHostelName } from '@/features/hostels/useHostels';
import { MEAL_LABELS } from '@/features/menu/istTime';
import { computeMealVerdict } from '@/features/menu/verdict';
import { ReportModal } from './ReportModal';
import { ReviewCard } from './ReviewCard';
import { ReviewForm } from './ReviewForm';
import { flagMealStatusFn, useMealDetail } from './useMealDetail';

function SubRatingBar({ label, value }: { label: string; value: number }) {
  const ratio = Math.max(0, Math.min(1, value / 5));
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-charcoal-muted">{label}</span>
        <span className="font-semibold tabular-nums text-charcoal">
          {value > 0 ? value.toFixed(1) : '—'}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-cream-deep">
        <div
          className="h-full origin-left rounded-full bg-amber transition-transform duration-300 ease-editorial"
          style={{ transform: `scaleX(${ratio})` }}
          aria-hidden="true"
        />
      </div>
    </div>
  );
}

export function MealDetailPage() {
  const { mealId } = useParams<{ mealId: string }>();
  const { profile } = useAuth();
  const { showToast } = useToast();

  const {
    menu,
    wrongHostel,
    images,
    reviews,
    myReview,
    votedIds,
    setVotedIds,
    loading,
    error,
    reload,
  } = useMealDetail(mealId, profile?.uid, profile?.hostelId);

  const [reportTarget, setReportTarget] = useState<{ type: 'review' | 'image'; id: string } | null>(
    null,
  );
  const [flaggingStatus, setFlaggingStatus] = useState<'finished' | 'changed' | null>(null);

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
          description="Reviews and photos are strictly hostel-specific. You can only view meals for your assigned hostel."
          action={
            <Link to={ROUTES.dashboard}>
              <Button variant="primary">Back to your dashboard</Button>
            </Link>
          }
        />
      </PageMotion>
    );
  }

  if (error) {
    return (
      <PageMotion className="py-8">
        <ErrorState description={error} onRetry={() => void reload()} />
      </PageMotion>
    );
  }

  if (!menu) {
    return (
      <PageMotion className="py-8">
        <EmptyState
          title="Meal not published yet"
          description="No dishes or photos have been posted for this meal yet. Check back closer to serving time."
          action={
            <Link to={ROUTES.dashboard}>
              <Button variant="secondary">Back to dashboard</Button>
            </Link>
          }
        />
      </PageMotion>
    );
  }

  const verdict = computeMealVerdict(menu);
  const hostelName = resolveHostelName(menu.hostelId);
  const mealLabel = MEAL_LABELS[menu.mealType];

  async function handleToggleHelpful(reviewId: string) {
    if (!profile) return;
    const voteId = `${reviewId}_${profile.uid}`;
    const alreadyVoted = votedIds.has(reviewId);

    // Optimistic local toggle
    setVotedIds((prev) => {
      const next = new Set(prev);
      if (alreadyVoted) next.delete(reviewId);
      else next.add(reviewId);
      return next;
    });

    try {
      if (alreadyVoted) {
        await deleteDoc(doc(db, 'reviewVotes', voteId));
      } else {
        await setDoc(doc(db, 'reviewVotes', voteId), {
          reviewId,
          uid: profile.uid,
          createdAt: serverTimestamp(),
        });
      }
      if (!env.useFunctionsHostel) {
        await callFreeApi('/api/recompute-rating', { menuId: menu?.id, reviewId }).catch(
          () => undefined,
        );
      }
      await reload();
    } catch (err) {
      // Revert optimistic toggle
      setVotedIds((prev) => {
        const next = new Set(prev);
        if (alreadyVoted) next.add(reviewId);
        else next.delete(reviewId);
        return next;
      });
      showToast({
        tone: 'error',
        title: 'Could not update vote',
        description: toSafeAuthError(err),
      });
    }
  }

  async function handleFlagStatus(status: 'finished' | 'changed') {
    if (!menu) return;
    setFlaggingStatus(status);
    try {
      const resData = env.useFunctionsHostel
        ? (await flagMealStatusFn({ menuId: menu.id, status })).data
        : await callFreeApi<{
            status: string;
            flagCount: number;
            quorum: number;
            updated: boolean;
          }>('/api/flag-meal-status', { menuId: menu.id, status });
      showToast({
        tone: resData.updated ? 'success' : 'info',
        title: resData.updated
          ? status === 'finished'
            ? 'Meal marked Finished'
            : 'Meal marked Menu changed'
          : 'Status flag recorded',
        description: resData.updated
          ? 'Updated for everyone in your hostel.'
          : `${resData.flagCount}/${resData.quorum} student confirmations needed to switch status.`,
      });
      await reload();
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Could not flag status',
        description: toSafeAuthError(err),
      });
    } finally {
      setFlaggingStatus(null);
    }
  }

  return (
    <PageMotion className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to={ROUTES.dashboard}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-charcoal-muted transition-colors hover:text-burgundy"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to dashboard
        </Link>
        <Link
          to={`/reviews/${menu.id}`}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-xs font-semibold text-burgundy hover:underline"
        >
          <MessageSquareText className="h-4 w-4" aria-hidden="true" />
          Reviews only
        </Link>
      </div>

      {/* Heading & dishes */}
      <header className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-serif text-3xl font-semibold tracking-[-0.02em] text-charcoal sm:text-4xl">
            {mealLabel}
          </h1>
          <MealStatusBadge status={menu.status} />
          <StatusBadge tone={verdict.tone}>{verdict.label}</StatusBadge>
        </div>
        <p className="text-sm text-charcoal-muted">
          {hostelName} · <span className="tabular-nums">{menu.date}</span>
        </p>
        {menu.foodItems.length > 0 && (
          <p className="text-base leading-relaxed text-charcoal">{menu.foodItems.join(' · ')}</p>
        )}
      </header>

      {/* Non-expired approved photo carousel */}
      <div className="space-y-2">
        <ImageCarousel
          images={images}
          emptyLabel="No fresh student photos yet. Uploaded photos appear here and auto-delete after 72 hours."
        />
        {images.some((img) => img.id !== 'official') && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                const studentPhoto = images.find((img) => img.id !== 'official');
                if (studentPhoto) setReportTarget({ type: 'image', id: studentPhoto.id });
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-charcoal-muted transition-colors hover:bg-danger-soft hover:text-danger-text"
            >
              <Flag className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Report photo</span>
            </button>
          </div>
        )}
      </div>

      {/* Action strip */}
      <div className="flex flex-wrap gap-2.5">
        <Link to={`${ROUTES.upload}?mealId=${menu.id}`}>
          <Button variant="primary" leftIcon={<Camera className="h-4 w-4" />}>
            Upload photo
          </Button>
        </Link>
        <Button
          variant="outline"
          loading={flaggingStatus === 'finished'}
          leftIcon={<CheckCircle2 className="h-4 w-4" />}
          onClick={() => void handleFlagStatus('finished')}
        >
          Mark Finished
        </Button>
        <Button
          variant="outline"
          loading={flaggingStatus === 'changed'}
          leftIcon={<AlertTriangle className="h-4 w-4" />}
          onClick={() => void handleFlagStatus('changed')}
        >
          Menu changed
        </Button>
      </div>

      {/* Stored aggregates summary card */}
      <Card>
        <div className="grid gap-6 sm:grid-cols-[auto_1fr] sm:items-center">
          <div className="flex flex-col items-start gap-1 sm:items-center sm:pr-4">
            <div className="flex items-center gap-1.5">
              <Star className="h-6 w-6 fill-amber text-amber" aria-hidden="true" />
              <span className="font-serif text-4xl font-semibold tabular-nums text-charcoal">
                {menu.ratingCount > 0 ? menu.ratingAvg.toFixed(1) : '—'}
              </span>
            </div>
            <p className="text-xs tabular-nums text-charcoal-muted">
              {menu.ratingCount} verified review{menu.ratingCount === 1 ? '' : 's'}
            </p>
          </div>

          <div className="space-y-3 sm:border-l sm:border-cream-border sm:pl-6">
            <SubRatingBar label="Taste" value={menu.tasteAvg} />
            <SubRatingBar label="Appearance" value={menu.appearanceAvg} />
            <SubRatingBar label="Freshness" value={menu.freshnessAvg} />
          </div>
        </div>
      </Card>

      {/* Review form (enforces ${uid}_${menuId} & 30-min edit window) */}
      {profile && (
        <ReviewForm
          menuId={menu.id}
          hostelId={menu.hostelId}
          mealType={menu.mealType}
          userUid={profile.uid}
          nickname={profile.nickname}
          existingReview={myReview}
          onSaved={reload}
        />
      )}

      {/* Hostel-specific reviews list */}
      <section aria-label="Student reviews" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-serif text-2xl font-semibold text-charcoal">Student reviews</h2>
          <span className="inline-flex items-center gap-1 text-xs text-charcoal-muted">
            <ShieldAlert className="h-3.5 w-3.5 text-sage" aria-hidden="true" />
            Hostel-specific only
          </span>
        </div>

        {reviews.length === 0 ? (
          <EmptyState
            title="No reviews yet"
            description={`Be the first student from ${hostelName} to review ${mealLabel.toLowerCase()} today.`}
          />
        ) : (
          <div className="space-y-3">
            {reviews.map((review) => (
              <ReviewCard
                key={review.id}
                review={review}
                isMine={review.uid === profile?.uid}
                hasVotedHelpful={votedIds.has(review.id)}
                onToggleHelpful={(id) => void handleToggleHelpful(id)}
                onReport={(id) => setReportTarget({ type: 'review', id })}
              />
            ))}
          </div>
        )}
      </section>

      {profile && reportTarget && (
        <ReportModal
          open={Boolean(reportTarget)}
          onClose={() => setReportTarget(null)}
          reporterUid={profile.uid}
          hostelId={menu.hostelId}
          targetType={reportTarget.type}
          targetId={reportTarget.id}
        />
      )}
    </PageMotion>
  );
}
