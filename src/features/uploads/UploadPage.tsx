import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import {
  Camera,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Trash2,
  Upload as UploadIcon,
} from 'lucide-react';
import { Button, Card, Chip, StatusBadge, useToast } from '@/components/ui';
import { PageMotion } from '@/components/motion/PageMotion';
import { functions } from '@/lib/firebase';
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
  getIstDateKey,
  getServingMealInfo,
  parseMenuId,
} from '@/features/menu/istTime';
import type { MealType } from '@/types/domain';
import { compressAndHashImage, formatFileSize, type ProcessedImage } from './imageProcessing';

interface SignatureResponse {
  cloudName: string;
  apiKey: string;
  folder: string;
  timestamp: number;
  signature: string;
  allowedFormats: string[];
  maxBytes: number;
  uploadPreset?: string;
}

interface RegisterResponse {
  imageId: string;
  imageUrl: string;
  expiresAtMs: number;
  ttlMinutes: number;
}

const getUploadSignatureFn = httpsCallable<{ menuId: string }, SignatureResponse>(
  functions,
  'getUploadSignature',
);
const registerImageFn = httpsCallable<
  { menuId: string; publicId: string; sha256: string; dHash: string },
  RegisterResponse
>(functions, 'registerImage');

type UploadStage = 'idle' | 'compressing' | 'signing' | 'uploading' | 'registering' | 'done';

export function UploadPage() {
  const [searchParams] = useSearchParams();
  const { profile } = useAuth();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const dateKey = getIstDateKey();
  const hostelId = profile?.hostelId ?? '';
  const hostelName = resolveHostelName(hostelId);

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

  useEffect(() => {
    return () => {
      if (processed?.previewUrl) URL.revokeObjectURL(processed.previewUrl);
    };
  }, [processed]);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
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
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleUpload() {
    if (!processed || !hostelId) return;
    setError(null);

    try {
      // Step 1: Request short-lived signature locked to pu-mess/{hostelId}/{date}
      setStage('signing');
      const sig = env.useFunctionsHostel
        ? (await getUploadSignatureFn({ menuId: activeMenuId })).data
        : await callFreeApi<SignatureResponse>('/api/sign-upload', { menuId: activeMenuId });

      // Step 2: Direct upload to Cloudinary (API secret never leaves the server)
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
        const body = await uploadRes.text().catch(() => '');
        throw new Error(`Upload failed (${uploadRes.status}). ${body.slice(0, 120)}`);
      }

      const uploadedJson = (await uploadRes.json()) as { public_id?: string };
      if (!uploadedJson.public_id) {
        throw new Error('Cloudinary did not return an asset ID.');
      }

      // Step 3: Register & verify server-side (sets server uploadedAt & expiresAt + 72h)
      setStage('registering');
      if (env.useFunctionsHostel) {
        await registerImageFn({
          menuId: activeMenuId,
          publicId: uploadedJson.public_id,
          sha256: processed.sha256,
          dHash: processed.dHash,
        });
      } else {
        await callFreeApi<RegisterResponse>('/api/register-image', {
          menuId: activeMenuId,
          publicId: uploadedJson.public_id,
          sha256: processed.sha256,
          dHash: processed.dHash,
        });
      }

      setStage('done');
      setUploadedMenuId(activeMenuId);
      showToast({
        tone: 'success',
        title: 'Photo uploaded',
        description: 'It will be removed automatically after 72 hours.',
      });
    } catch (err) {
      setStage('idle');
      setError(toSafeAuthError(err, 'Could not upload photo. Please try again.'));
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
    signing: 'Authorizing upload…',
    uploading: 'Uploading photo…',
    registering: 'Verifying & setting 72h expiry…',
    done: 'Uploaded!',
  };

  return (
    <PageMotion className="mx-auto max-w-2xl space-y-6">
      <header className="space-y-1.5">
        <h1 className="font-serif text-3xl font-semibold tracking-[-0.02em] text-charcoal sm:text-4xl">
          Upload food photo
        </h1>
        <p className="text-sm text-charcoal-muted">
          Sharing for <strong className="text-charcoal">{hostelName}</strong> ·{' '}
          <span className="tabular-nums">{dateKey}</span>
        </p>
      </header>

      {/* Meal selector */}
      <Card variant="flat" className="space-y-3">
        <p className="text-sm font-medium text-charcoal">Which meal is this?</p>
        <div className="flex flex-wrap gap-2">
          {MEAL_ORDER.map((m) => (
            <Chip
              key={m}
              selected={mealType === m}
              disabled={isBusy}
              onClick={() => setMealType(m)}
            >
              {MEAL_LABELS[m]}
            </Chip>
          ))}
        </div>
      </Card>

      {/* Photo rules (required by PRD Section 4.5 & Task 8) */}
      <Card variant="tinted" className="space-y-2.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-charcoal">
          <Clock className="h-4 w-4 text-burgundy" aria-hidden="true" />
          <span>Photo guidelines</span>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-charcoal-muted">
          <li>Real photo of today’s mess food only — no downloaded or stock images.</li>
          <li>No photos of people or faces.</li>
          <li>JPG, PNG, or WEBP up to 5 MB (compressed to ~1600 px, EXIF location stripped).</li>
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
            Your plate photo is now live for {hostelName} and scheduled for automatic deletion in 72
            hours.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link to={`/menu/${uploadedMenuId}`}>
              <Button variant="primary">View meal page</Button>
            </Link>
            <Button
              variant="outline"
              onClick={() => {
                clearPhoto();
                setUploadedMenuId(null);
              }}
            >
              Upload another
            </Button>
          </div>
        </Card>
      ) : (
        <Card className="space-y-5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => void handleFileChange(e)}
            className="sr-only"
            id="food-photo-input"
          />

          {!processed ? (
            <label
              htmlFor="food-photo-input"
              className="flex min-h-[200px] cursor-pointer flex-col items-center justify-center rounded-card border-2 border-dashed border-charcoal-border bg-cream/60 px-6 py-10 text-center transition-colors hover:border-burgundy/60 hover:bg-burgundy-soft/30"
            >
              <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-burgundy-soft text-burgundy">
                <Camera className="h-6 w-6" aria-hidden="true" />
              </span>
              <span className="font-serif text-lg font-semibold text-charcoal">
                {stage === 'compressing' ? 'Preparing photo…' : 'Take or choose a photo'}
              </span>
              <span className="mt-1 text-xs text-charcoal-muted">JPG, PNG, or WEBP · Max 5 MB</span>
            </label>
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

                <Button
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
            disabled={!processed}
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
