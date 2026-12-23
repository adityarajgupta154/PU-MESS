import { callFreeApi } from '@/lib/apiClient';
import type { ReviewDraft } from '@/features/reviews/ReviewFields';
import type { MealType } from '@/types/domain';
import type { ProcessedImage } from './imageProcessing';

interface SignatureResponse {
  cloudName: string;
  apiKey: string;
  folder: string;
  timestamp: number;
  signature: string;
  allowedFormats: string[];
  mealType: MealType;
  uploadPreset?: string;
}

export type ReviewOutcome =
  { saved: true } | { saved: false; code: 'hidden' | 'locked' | 'retry'; error: string };

export interface PostedPhoto {
  imageId: string;
  slotId: string;
  /** `null` when no review was sent. */
  review: ReviewOutcome | null;
}

/** An upload Cloudinary accepted but our server has not confirmed yet. */
export interface PendingUpload {
  photo: ProcessedImage;
  mealType: MealType;
  publicId: string;
}

export type PostStage = 'signing' | 'uploading' | 'saving';

const UPLOAD_TIMEOUT_MS = 60_000;

async function uploadToCloudinary(photo: ProcessedImage, sig: SignatureResponse): Promise<string> {
  const form = new FormData();
  form.append('file', photo.blob, 'mess-food.jpg');
  form.append('api_key', sig.apiKey);
  form.append('timestamp', String(sig.timestamp));
  form.append('signature', sig.signature);
  form.append('folder', sig.folder);
  form.append('allowed_formats', sig.allowedFormats.join(','));
  if (sig.uploadPreset) form.append('upload_preset', sig.uploadPreset);

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(sig.cloudName)}/image/upload`,
      { method: 'POST', body: form, signal: controller.signal },
    );
    const json = (await res.json().catch(() => ({}))) as { public_id?: string };
    if (res.ok && json.public_id) return json.public_id;
    if (import.meta.env.DEV) console.error('[Cloudinary upload]', res.status, json);
  } catch (err) {
    if (import.meta.env.DEV) console.error('[Cloudinary upload]', err);
    throw Object.assign(new Error('Upload interrupted'), { code: 'functions/unavailable' });
  } finally {
    window.clearTimeout(timeoutId);
  }
  throw Object.assign(
    new Error('The photo could not be uploaded. Try again, or choose another photo.'),
    { code: 'functions/failed-precondition' },
  );
}

/**
 * Uploads the photo and saves it together with the optional review in one server request.
 * `pending` carries an accepted upload between attempts, so a lost response is retried with the
 * same photo instead of uploading a second copy.
 */
export async function postPhoto(options: {
  photo: ProcessedImage;
  mealType: MealType;
  review: ReviewDraft | null;
  pending: { current: PendingUpload | null };
  onStage: (stage: PostStage) => void;
}): Promise<PostedPhoto> {
  const { photo, mealType, review, pending, onStage } = options;

  if (pending.current?.photo !== photo || pending.current.mealType !== mealType) {
    onStage('signing');
    const sig = await callFreeApi<SignatureResponse>('/api/sign-upload', { mealType });
    onStage('uploading');
    const publicId = await uploadToCloudinary(photo, sig);
    pending.current = { photo, mealType: sig.mealType, publicId };
  }

  onStage('saving');
  try {
    const posted = await callFreeApi<PostedPhoto>('/api/register-image', {
      mealType: pending.current.mealType,
      publicId: pending.current.publicId,
      sha256: photo.sha256,
      dHash: photo.dHash,
      ...(review ? { review } : {}),
    });
    pending.current = null;
    return posted;
  } catch (err) {
    // The server removes the upload when it answers with an error, so it cannot be reused.
    const code = (err as { code?: string }).code;
    if (code && code !== 'functions/deadline-exceeded') pending.current = null;
    throw err;
  }
}
