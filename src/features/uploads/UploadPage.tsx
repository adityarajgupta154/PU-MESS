import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Timestamp, collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import {
  Camera,
  CheckCircle2,
  Clock,
  ImagePlus,
  ShieldCheck,
  Trash2,
  Upload as UploadIcon,
} from 'lucide-react';
import { Button, Card, Chip, StatusBadge, useToast } from '@/components/ui';
import { PageMotion } from '@/components/motion/PageMotion';
import { db } from '@/lib/firebase';
import { env } from '@/lib/env';
import { callFreeApi } from '@/lib/apiClient';
import { ROUTES } from '@/lib/constants';
import { useAuth } from '@/features/auth/AuthContext';
import { toSafeAuthError } from '@/features/auth/validators';
import { resolveHostelName } from '@/features/hostels/useHostels';
import {
  MEAL_LABELS,
  MEAL_ORDER,
  buildMenuId,
  formatTimeWindow,
  getIstDateKey,
  getServingMealInfo,
  isImageVisibleNow,
  isMealWindowOpenNow,
  parseMenuId,
  resolveMealTimes,
} from '@/features/menu/istTime';
import type { MealConfig, MealType } from '@/types/domain';
import { compressAndHashImage, formatFileSize, type ProcessedImage } from './imageProcessing';

interface SignatureResponse {
  cloudName: string;
  apiKey: string;
  folder: string;
  timestamp: number;
  signature: string;
  allowedFormats: string[];
  maxBytes: number;
  slotId: string;
  mealType: MealType;
  uploadPreset?: string;
}

interface RegisterResponse {
  imageId: string;
  slotId: string;
  imageUrl: string;
  expiresAtMs: number;
  ttlMinutes: number;
}

type UploadStage = 'idle' | 'compressing' | 'signing' | 'uploading' | 'registering' | 'done';

export function UploadPage() {
  const [searchParams] = useSearchParams();
  const { profile, isPending } = useAuth();
  const { showToast } = useToast();
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const dateKey = getIstDateKey();
  const hostelId = profile?.hostelId ?? '';
  const hostelName = resolveHostelName(hostelId);

  const [configs, setConfigs] = useState<Partial<Record<MealType, MealConfig>>>({});
  const [slotFilled, setSlotFilled] = useState(false);
  const [slotBanned, setSlotBanned] = useState(false);
  const [checkingSlot, setCheckingSlot] = useState(false);

  const defaultMealType = useMemo<MealType>(() => {
    const paramMealId = searchParams.get('mealId');
    if (paramMealId) {
      const parsed = parseMenuId(paramMealId);
      if (parsed && parsed.hostelId === hostelId) return parsed.mealType;
    }
    const { currentMeal, nextMeal } = getServingMealInfo({});
    return currentMeal ?? nextMeal ?? 'lunch';
  }, [searchParams, hostelId]);

  const [mealType, setMealType] = useState<MealType>(defaultMealType);
  const [processed, setProcessed] = useState<ProcessedImage | null>(null);
  const [stage, setStage] = useState<UploadStage>('idle');
  const [error, setError] = useState<string | null>(null);
  const [uploadedMenuId, setUploadedMenuId] = useState<string | null>(null);

  const activeMenuId = buildMenuId(dateKey, hostelId, mealType);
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
      const hidden = Array.isArray(sd.hiddenUploaderUids)
        ? sd.hiddenUploaderUids.map(String)
        : [];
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
      if (processed?.previewUrl) URL.revokeObjectURL(processed.previewUrl);
      const result = await compressAndHashImage(file);
      setProcessed(result);
      setStage('idle');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not prepare this photo.');
      setStage('idle');
    }
  }

  function clearPhoto() {
    if (processed?.previewUrl) URL.revokeObjectURL(processed.previewUrl);
    setProcessed(null);
    setError(null);
    setStage('idle');
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (galleryInputRef.current) galleryInputRef.current.value = '';
  }

  async function handleUpload() {
    if (!processed || !hostelId) return;
    setError(null);

    try {
      setStage('signing');
      const sig = await callFreeApi<SignatureResponse>('/api/sign-upload', { mealType });

      setStage('uploading');
      const form = new FormData();
      form.append('file', processed.blob, 'mess-food.jpg');
      form.append('api_key', sig.apiKey);
      form.append('timestamp', String(sig.timestamp));
      form.append('signature', sig.signature);
      form.append('folder', sig.folder);
      form.append('allowed_formats', sig.allowedFormats.join(','));
      if (sig.uploadPreset) form.append('upload_preset', sig.uploadPreset);

      const uploadRes = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(sig.cloudName)}/image/upload`,
        { method: 'POST', body: form },
      );

      if (!uploadRes.ok) {
        const bodyText = await uploadRes.text().catch(() => '');
        let detail = bodyText.slice(0, 140);
        try {
          const parsed = JSON.parse(bodyText) as { error?: { message?: string } };
          if (parsed?.error?.message) detail = parsed.error.message;
        } catch {
          // keep short plain text snippet
        }
        throw Object.assign(
          new Error(`Cloudinary upload failed (${uploadRes.status}): ${detail || 'Rejected'}`),
          { code: 'functions/failed-precondition' },
        );
      }

      const uploadedJson = (await uploadRes.json()) as { public_id?: string };
      if (!uploadedJson.public_id) {
        throw Object.assign(new Error('Cloudinary did not return an asset ID.'), {
          code: 'functions/internal',
        });
      }

      setStage('registering');
      const registered = await callFreeApi<RegisterResponse>('/api/register-image', {
        mealType: sig.mealType,
        publicId: uploadedJson.public_id,
        sha256: processed.sha256,
        dHash: processed.dHash,
      });

      setStage('done');
      setUploadedMenuId(registered.slotId);
      setSlotFilled(true);
      showToast({
        tone: 'success',
        title: 'Photo uploaded',
        description: 'It will be removed automatically after 72 hours.',
      });
    } catch (err) {
      setStage('idle');
      const message = toSafeAuthError(err, 'Could not upload photo. Please try again.');
      setError(message);
      if ((err as { code?: string })?.code === 'functions/already-exists') {
        setSlotFilled(true);
      }
    }
  }

  const isBusy =
    stage === 'compressing' ||
    stage === 'signing' ||
    stage === 'uploading' ||
    stage === 'registering';
  const stageLabel: Record<UploadStage, string> = {
    idle: 'Upload food photo',
    compressing: 'Compressing & stripping location…',
    signing: 'Checking meal window & slot…',
    uploading: 'Uploading photo…',
    registering: 'Claiming slot & setting 72h expiry…',
    done: 'Uploaded!',
  };

  if (isPending) {
    return (
      <PageMotion className="mx-auto max-w-2xl space-y-4 py-6">
        <Card className="space-y-3 text-center">
          <h1 className="font-serif text-2xl font-semibold text-charcoal">
            Waiting for admin approval
          </h1>
          <p className="text-sm text-charcoal-muted">
            You can browse menus and photos right now, but uploading photos is locked until an
            admin approves your enrollment number.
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
          Upload food photo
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
              disabled={isBusy}
              onClick={() => {
                setMealType(m);
                setError(null);
              }}
            >
              {MEAL_LABELS[m]}
            </Chip>
          ))}
        </div>
        <p className="text-xs tabular-nums text-charcoal-muted">
          Allowed window: <strong className="text-charcoal">{formatTimeWindow(times.startTime, times.endTime)} IST</strong>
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

      {stage === 'done' && uploadedMenuId ? (
        <Card className="space-y-4 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sage-soft text-sage">
            <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="font-serif text-2xl font-semibold text-charcoal">Photo shared!</h2>
          <p className="text-sm text-charcoal-muted">
            Your plate photo is live for {hostelName}. Students can now vote Like/Dislike and comment.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link to={`/menu/${uploadedMenuId}`}>
              <Button variant="primary">View meal page</Button>
            </Link>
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
          <h2 className="font-serif text-xl font-semibold text-charcoal">Upload disabled for this slot</h2>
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
              className={`flex min-h-[210px] flex-col items-center justify-center rounded-card border-2 border-dashed px-5 py-8 text-center transition-colors ${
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

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger-text"
            >
              {error}
            </div>
          )}

          <Button
            size="lg"
            fullWidth
            disabled={!processed || !windowOpen || slotFilled || slotBanned}
            loading={isBusy}
            leftIcon={<UploadIcon className="h-4 w-4" />}
            onClick={() => void handleUpload()}
          >
            {stageLabel[stage]}
          </Button>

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
