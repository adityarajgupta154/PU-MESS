import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Timestamp, collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { Camera, Clock, ImagePlus, Lock, RotateCcw, ShieldCheck, Star, Trash2 } from 'lucide-react';
import { Button, Card, Chip, StatusBadge, useToast } from '@/components/ui';
import { PageMotion } from '@/components/motion/PageMotion';
import { db } from '@/lib/firestore';
import { env } from '@/lib/env';
import { callFreeApi } from '@/lib/apiClient';
import { ROUTES } from '@/lib/constants';
import { useAuth } from '@/features/auth/AuthContext';
import { toSafeAuthError } from '@/features/auth/validators';
import { resolveHostelName } from '@/features/hostels/useHostels';
import { ReviewFields, type ReviewDraft } from '@/features/reviews/ReviewFields';
import {
  EMPTY_REVIEW,
  getReviewProblem,
  isReviewStarted,
  loadReviewDraft,
  saveReviewDraft,
} from '@/features/reviews/reviewDraft';
import {
  MEAL_LABELS,
  MEAL_ORDER,
  buildMenuId,
  formatTimeWindow,
  getDefaultMeal,
  getIstDateKey,
  isImageVisibleNow,
  isMealWindowOpenNow,
  parseMenuId,
  resolveMealTimes,
} from '@/features/menu/istTime';
import { readCachedDashboard } from '@/features/menu/useDailyMenus';
import { useMinuteClock } from '@/features/menu/useMinuteClock';
import type { MealConfig, MealType } from '@/types/domain';
import { compressAndHashImage, formatFileSize, type ProcessedImage } from './imageProcessing';
import { postPhoto, type PendingUpload, type PostStage } from './postPhoto';

type UploadStage = 'idle' | 'compressing' | PostStage;

/** The photo is live; what is left is only the review. */
interface PostedState {
  photoId: string;
  menuId: string;
  /** Set when a review was sent but not saved. */
  reviewError: string | null;
  /** False when the server will not accept a review for this meal any more. */
  canRetry: boolean;
}

const STAGE_LABEL: Record<Exclude<UploadStage, 'idle'>, string> = {
  compressing: 'Preparing photo…',
  signing: 'Checking the meal slot…',
  uploading: 'Uploading photo…',
  saving: 'Saving…',
};

function FormError({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger-text"
    >
      {message}
    </div>
  );
}

export function UploadPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { profile, isPending } = useAuth();
  const { showToast } = useToast();
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  useMinuteClock();
  const dateKey = getIstDateKey();
  const hostelId = profile?.hostelId ?? '';
  const hostelName = resolveHostelName(hostelId);

  const [configs, setConfigs] = useState<Partial<Record<MealType, MealConfig>>>(
    () => readCachedDashboard(hostelId, dateKey)?.configs ?? {},
  );
  const [slotFilled, setSlotFilled] = useState(false);
  const [slotBanned, setSlotBanned] = useState(false);
  const [checkingSlot, setCheckingSlot] = useState(false);

  const linkedMeal = useMemo<MealType | null>(() => {
    const parsed = parseMenuId(searchParams.get('mealId') ?? '');
    return parsed && parsed.hostelId === hostelId ? parsed.mealType : null;
  }, [searchParams, hostelId]);
  const [pickedMeal, setPickedMeal] = useState<MealType | null>(null);
  const mealType = pickedMeal ?? linkedMeal ?? getDefaultMeal(configs);
  const [processed, setProcessed] = useState<ProcessedImage | null>(null);
  const [stage, setStage] = useState<UploadStage>('idle');
  const [error, setError] = useState<string | null>(null);
  const [posted, setPosted] = useState<PostedState | null>(null);
  const [draft, setDraft] = useState<ReviewDraft>(EMPTY_REVIEW);
  const [reviewLocked, setReviewLocked] = useState(false);
  const pendingUpload = useRef<PendingUpload | null>(null);

  const activeMenuId = posted?.menuId ?? buildMenuId(dateKey, hostelId, mealType);
  const times = resolveMealTimes(configs, mealType);
  const windowOpen = env.bypassMealWindow || isMealWindowOpenNow(configs, mealType);

  useEffect(() => {
    if (!hostelId) return;
    getDocs(query(collection(db, 'mealConfigs'), where('hostelId', '==', hostelId)))
      .then((snap) => {
        const map: Partial<Record<MealType, MealConfig>> = {};
        for (const ds of snap.docs) {
          const d = ds.data();
          const mt = d.mealType as MealType;
          map[mt] = {
            id: ds.id,
            hostelId,
            mealType: mt,
            startTime: String(d.startTime ?? ''),
            endTime: String(d.endTime ?? ''),
            enabled: d.enabled !== false,
          };
        }
        setConfigs(map);
      })
      .catch(() => undefined);
  }, [hostelId]);

  const checkSlotStatus = useCallback(async () => {
    if (!hostelId || !profile?.uid) return;
    setCheckingSlot(true);
    try {
      const slotSnap = await getDoc(doc(db, 'photoSlots', activeMenuId));
      if (!slotSnap.exists()) {
        setSlotFilled(false);
        setSlotBanned(false);
        return;
      }
      const sd = slotSnap.data();
      const hidden = Array.isArray(sd.hiddenUploaderUids) ? sd.hiddenUploaderUids.map(String) : [];
      setSlotBanned(hidden.includes(profile.uid));

      const activePhotoId = typeof sd.activePhotoId === 'string' ? sd.activePhotoId : null;
      if (!activePhotoId) {
        setSlotFilled(false);
        return;
      }
      const pSnap = await getDoc(doc(db, 'foodImages', activePhotoId));
      if (!pSnap.exists()) {
        setSlotFilled(false);
        return;
      }
      const pd = pSnap.data();
      const expiresAtMs =
        pd.expiresAt instanceof Timestamp ? pd.expiresAt.toMillis() : Number(pd.expiresAt ?? 0);
      setSlotFilled(pd.status === 'active' && isImageVisibleNow(expiresAtMs));
    } catch {
      // Server still enforces everything authoritatively on sign/register
      setSlotFilled(false);
      setSlotBanned(false);
    } finally {
      setCheckingSlot(false);
    }
  }, [activeMenuId, hostelId, profile?.uid]);

  useEffect(() => {
    void checkSlotStatus();
  }, [checkSlotStatus]);

  // Bring back an unsent draft, else the review this student already wrote for the meal.
  useEffect(() => {
    const saved = loadReviewDraft(activeMenuId);
    setDraft(saved ?? EMPTY_REVIEW);
    setReviewLocked(false);
    if (!profile?.uid || !hostelId || isPending) return;

    let active = true;
    getDoc(doc(db, 'foodReviews', `${profile.uid}_${activeMenuId}`))
      .then((snap) => {
        if (!active || !snap.exists()) return;
        const d = snap.data();
        const editableUntilMs =
          d.editableUntil instanceof Timestamp ? d.editableUntil.toMillis() : 0;
        if (d.status === 'hidden' || editableUntilMs <= Date.now()) {
          setReviewLocked(true);
          return;
        }
        const existing: ReviewDraft = {
          taste: Number(d.taste ?? 0),
          appearance: Number(d.appearance ?? 0),
          freshness: Number(d.freshness ?? 0),
          comment: String(d.comment ?? ''),
        };
        setDraft((current) => (isReviewStarted(current) ? current : existing));
      })
      // Rules refuse reads of a review that does not exist, which is the usual case here.
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [activeMenuId, hostelId, isPending, profile?.uid]);

  useEffect(() => {
    return () => {
      if (processed?.previewUrl) URL.revokeObjectURL(processed.previewUrl);
    };
  }, [processed]);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Reset input immediately so retaking a photo with the same filename always triggers onChange.
    event.target.value = '';
    if (!file) return;

    setError(null);
    setStage('compressing');
    try {
      const result = await compressAndHashImage(file);
      setProcessed(result);
      setStage('idle');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not prepare this photo.');
      setStage('idle');
    }
  }

  function clearPhoto() {
    setProcessed(null);
    setError(null);
    setStage('idle');
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (galleryInputRef.current) galleryInputRef.current.value = '';
  }

  function updateDraft(next: ReviewDraft) {
    setDraft(next);
    saveReviewDraft(posted?.menuId ?? activeMenuId, next);
  }

  function finish(menuId: string, title: string) {
    saveReviewDraft(menuId, null);
    showToast({
      tone: 'success',
      title,
      description: 'The photo is removed automatically after 72 hours.',
    });
    navigate(`/menu/${menuId}`);
  }

  async function handlePost(withReview: boolean) {
    if (!processed || !hostelId || isBusy) return;
    const problem = withReview ? getReviewProblem(draft) : null;
    setError(problem);
    if (problem) return;

    try {
      const result = await postPhoto({
        photo: processed,
        mealType,
        review: withReview ? draft : null,
        pending: pendingUpload,
        onStage: setStage,
      });
      if (result.review?.saved || (!result.review && reviewLocked)) {
        finish(result.slotId, result.review ? 'Photo and review posted' : 'Photo posted');
        return;
      }
      setPosted({
        photoId: result.imageId,
        menuId: result.slotId,
        reviewError: result.review?.error ?? null,
        canRetry: !result.review || result.review.code === 'retry',
      });
    } catch (err) {
      setError(toSafeAuthError(err, 'Could not post the photo. Please try again.'));
      if ((err as { code?: string })?.code === 'functions/already-exists') {
        void checkSlotStatus();
      }
    } finally {
      setStage('idle');
    }
  }

  async function handleSaveReview() {
    if (!posted || isBusy) return;
    const problem = getReviewProblem(draft);
    setError(problem);
    if (problem) return;

    setStage('saving');
    try {
      await callFreeApi('/api/comment-photo', { photoId: posted.photoId, review: draft });
      finish(posted.menuId, 'Review posted');
    } catch (err) {
      setPosted({
        ...posted,
        reviewError: toSafeAuthError(err, 'Something went wrong. Please try again.'),
      });
    } finally {
      setStage('idle');
    }
  }

  const isBusy = stage !== 'idle';
  const canPost = Boolean(processed) && windowOpen && !slotFilled && !slotBanned;

  if (isPending) {
    return (
      <PageMotion className="mx-auto max-w-2xl space-y-4 py-6">
        <Card className="space-y-3 text-center">
          <h1 className="font-serif text-2xl font-semibold text-charcoal">
            Waiting for admin approval
          </h1>
          <p className="text-sm text-charcoal-muted">
            You can browse menus and photos right now, but uploading photos is locked until an admin
            approves your enrollment number.
          </p>
          <Link to={ROUTES.dashboard}>
            <Button variant="primary">Back to today’s meals</Button>
          </Link>
        </Card>
      </PageMotion>
    );
  }

  return (
    <PageMotion className="mx-auto max-w-2xl space-y-6">
      <header className="space-y-1.5">
        <h1 className="font-serif text-3xl font-semibold tracking-[-0.02em] text-charcoal sm:text-4xl">
          Post food photo and review
        </h1>
        <p className="text-sm text-charcoal-muted">
          One photo per meal for <strong className="text-charcoal">{hostelName}</strong> ·{' '}
          <span className="tabular-nums">{dateKey}</span>
        </p>
      </header>

      <Card variant="flat" className="space-y-3">
        <p className="text-sm font-medium text-charcoal">Meal slot</p>
        <div className="flex flex-wrap gap-2">
          {MEAL_ORDER.map((m) => (
            <Chip
              key={m}
              selected={mealType === m}
              disabled={isBusy || Boolean(posted)}
              onClick={() => {
                setPickedMeal(m);
                setError(null);
              }}
            >
              {MEAL_LABELS[m]}
            </Chip>
          ))}
        </div>
        <p className="text-xs tabular-nums text-charcoal-muted">
          Allowed window:{' '}
          <strong className="text-charcoal">
            {formatTimeWindow(times.startTime, times.endTime)} IST
          </strong>
          {env.bypassMealWindow
            ? ' · Bypassed for testing'
            : windowOpen
              ? ' · Open now'
              : ' · Closed right now'}
        </p>
      </Card>

      <Card variant="tinted" className="space-y-2.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-charcoal">
          <Clock className="h-4 w-4 text-burgundy" aria-hidden="true" />
          <span>Photo guidelines</span>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-charcoal-muted">
          <li>First valid photo wins the meal slot — no admin menu required.</li>
          <li>Real photo of today’s mess food only — no people or downloaded images.</li>
          <li>JPG, PNG, or WEBP up to 5 MB (EXIF location stripped before upload).</li>
          <li>Every uploaded photo is deleted automatically after 72 hours.</li>
        </ul>
      </Card>

      {posted ? (
        <Card className="space-y-4">
          {processed && (
            <img
              src={processed.previewUrl}
              alt="Your posted mess food"
              width={processed.width}
              height={processed.height}
              className="aspect-[16/10] w-full rounded-card bg-cream-deep object-cover"
            />
          )}
          {posted.reviewError ? (
            <div
              role="alert"
              className="space-y-1 rounded-xl border border-warning-border bg-warning-soft px-3.5 py-2.5 text-sm text-warning-text"
            >
              <p className="font-semibold">
                {posted.canRetry
                  ? 'Photo saved. Review not saved, tap Retry.'
                  : 'Photo saved. Review not saved.'}
              </p>
              <p className="text-xs">{posted.reviewError}</p>
            </div>
          ) : (
            <div role="status" className="space-y-1">
              <h2 className="font-serif text-xl font-semibold text-charcoal">Photo posted</h2>
              <p className="text-sm text-charcoal-muted">
                Add your review now, or open the meal page and add it later.
              </p>
            </div>
          )}

          {posted.canRetry && (
            <ReviewFields value={draft} onChange={updateDraft} disabled={isBusy} />
          )}
          {error && <FormError message={error} />}
          <div className="flex flex-col gap-2">
            {posted.canRetry && (
              <Button
                size="lg"
                fullWidth
                loading={isBusy}
                leftIcon={
                  posted.reviewError ? (
                    <RotateCcw className="h-4 w-4" />
                  ) : (
                    <Star className="h-4 w-4" />
                  )
                }
                onClick={() => void handleSaveReview()}
              >
                {posted.reviewError ? 'Retry' : 'Post review'}
              </Button>
            )}
            <Button
              variant={posted.canRetry ? 'ghost' : 'primary'}
              size="lg"
              fullWidth
              disabled={isBusy}
              onClick={() => navigate(`/menu/${posted.menuId}`)}
            >
              Open meal page
            </Button>
          </div>
        </Card>
      ) : slotFilled && !checkingSlot ? (
        <Card className="space-y-4 text-center">
          <h2 className="font-serif text-xl font-semibold text-charcoal">
            A photo for this meal was just uploaded. You can vote on it.
          </h2>
          <p className="text-sm text-charcoal-muted">
            Each meal allows one active photo so everyone votes on the same plate.
          </p>
          <div className="flex justify-center">
            <Link to={`/menu/${activeMenuId}`}>
              <Button variant="primary">Open meal &amp; vote</Button>
            </Link>
          </div>
        </Card>
      ) : slotBanned && !checkingSlot ? (
        <Card className="space-y-3 text-center">
          <h2 className="font-serif text-xl font-semibold text-charcoal">
            Upload disabled for this slot
          </h2>
          <p className="text-sm text-charcoal-muted">
            Your previous photo for this meal was hidden, so you cannot upload again for this slot.
          </p>
        </Card>
      ) : (
        <Card className="space-y-5">
          {!windowOpen && (
            <div
              role="status"
              className="rounded-xl border border-warning-border bg-warning-soft px-3.5 py-2.5 text-xs font-medium text-warning-text"
            >
              Uploads for {MEAL_LABELS[mealType]} are only open between{' '}
              <strong>{formatTimeWindow(times.startTime, times.endTime)} IST</strong>.
            </div>
          )}

          {/* Rear camera capture input (opens camera directly on Android & iOS) */}
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => void handleFileChange(e)}
            disabled={!windowOpen || isBusy}
            className="sr-only"
            id="food-photo-camera-input"
          />

          {/* Gallery / file picker input */}
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => void handleFileChange(e)}
            disabled={!windowOpen || isBusy}
            className="sr-only"
            id="food-photo-gallery-input"
          />

          {!processed ? (
            <div
              className={`flex min-h-[210px] flex-col items-center justify-center rounded-card border-2 border-dashed px-5 py-8 text-center ${
                windowOpen
                  ? 'border-charcoal-border bg-cream/60'
                  : 'border-cream-border bg-cream-deep/60 opacity-70'
              }`}
            >
              <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-burgundy-soft text-burgundy">
                <Camera className="h-6 w-6" aria-hidden="true" />
              </span>
              <span className="font-serif text-lg font-semibold text-charcoal">
                {stage === 'compressing' ? 'Preparing photo…' : 'Take or choose a photo'}
              </span>
              <span className="mt-1 text-xs text-charcoal-muted">
                JPG, PNG, or WEBP · Auto-compressed under 5 MB
              </span>

              <div className="mt-5 flex w-full max-w-sm flex-col gap-2.5 sm:flex-row sm:justify-center">
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  className="min-h-[44px] flex-1"
                  disabled={!windowOpen || isBusy}
                  leftIcon={<Camera className="h-4 w-4" />}
                  onClick={() => cameraInputRef.current?.click()}
                >
                  Take photo
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  className="min-h-[44px] flex-1"
                  disabled={!windowOpen || isBusy}
                  leftIcon={<ImagePlus className="h-4 w-4" />}
                  onClick={() => galleryInputRef.current?.click()}
                >
                  From gallery
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="overflow-hidden rounded-card bg-cream-deep">
                <img
                  src={processed.previewUrl}
                  alt="Preview of your compressed mess food photo"
                  className="aspect-[16/10] w-full object-cover"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-charcoal-muted">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone="sage" icon={<ShieldCheck className="h-3.5 w-3.5" />}>
                    EXIF stripped
                  </StatusBadge>
                  <span className="tabular-nums">
                    {formatFileSize(processed.originalBytes)} →{' '}
                    <strong className="text-charcoal">
                      {formatFileSize(processed.compressedBytes)}
                    </strong>
                  </span>
                  <span className="tabular-nums">
                    ({processed.width}×{processed.height})
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isBusy || !windowOpen}
                    leftIcon={<Camera className="h-4 w-4" />}
                    onClick={() => cameraInputRef.current?.click()}
                  >
                    Retake
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isBusy}
                    leftIcon={<Trash2 className="h-4 w-4" />}
                    onClick={clearPhoto}
                  >
                    Remove
                  </Button>
                </div>
              </div>
            </div>
          )}

          <section
            aria-labelledby="review-heading"
            className="space-y-3 border-t border-cream-border pt-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="review-heading" className="font-serif text-xl font-semibold text-charcoal">
                Your review
              </h2>
              <StatusBadge
                tone="neutral"
                icon={reviewLocked ? <Lock className="h-3.5 w-3.5" /> : undefined}
              >
                {reviewLocked ? 'Already reviewed' : 'Optional'}
              </StatusBadge>
            </div>
            {reviewLocked ? (
              <p className="text-sm text-charcoal-muted">
                You already reviewed this meal. Reviews can only be edited for 30 minutes after
                posting.
              </p>
            ) : (
              <ReviewFields value={draft} onChange={updateDraft} disabled={isBusy} />
            )}
          </section>

          {error && <FormError message={error} />}

          <div className="flex flex-col gap-2">
            <Button
              size="lg"
              fullWidth
              disabled={!canPost}
              loading={isBusy}
              leftIcon={<Camera className="h-4 w-4" />}
              onClick={() => void handlePost(!reviewLocked)}
            >
              {stage !== 'idle'
                ? STAGE_LABEL[stage]
                : reviewLocked
                  ? 'Post photo'
                  : 'Post photo and review'}
            </Button>
            {!reviewLocked && (
              <Button
                variant="ghost"
                size="lg"
                fullWidth
                disabled={!canPost || isBusy}
                onClick={() => void handlePost(false)}
              >
                Skip review for now
              </Button>
            )}
          </div>

          <p className="text-center text-xs text-charcoal-subtle">
            Uploads are signed server-side and rate-limited (5 photos per student per day).
            <br />
            <Link to={ROUTES.rules} className="underline hover:text-burgundy">
              Community rules
            </Link>
          </p>
        </Card>
      )}
    </PageMotion>
  );
}
