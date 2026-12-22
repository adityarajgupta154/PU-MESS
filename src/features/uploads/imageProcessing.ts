export const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'] as const;
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB max uploaded (compressed) JPEG
export const MAX_RAW_INPUT_BYTES = 20 * 1024 * 1024; // 20 MB max raw phone camera photo before compression
export const MAX_LONG_SIDE_PX = 1200;

export interface ProcessedImage {
  blob: Blob;
  previewUrl: string;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
  sha256: string;
  dHash: string;
}

export function validateImageFile(file: File): string | null {
  const mime = (file.type || '').toLowerCase();
  const hasAllowedExt = /\.(jpe?g|png|webp)$/i.test(file.name || '');
  // Some mobile camera intents return an empty MIME type; canvas decoding still
  // validates that the file is a real image and re-encodes it cleanly to JPEG.
  if (mime) {
    if (!ALLOWED_MIME_TYPES.includes(mime as (typeof ALLOWED_MIME_TYPES)[number])) {
      return 'Choose a JPG, PNG, or WEBP photo.';
    }
  } else if (!hasAllowedExt) {
    return 'Choose a JPG, PNG, or WEBP photo.';
  }
  if (file.size > MAX_RAW_INPUT_BYTES) {
    return 'Photo must be 20 MB or smaller before compression.';
  }
  return null;
}

async function computeSha256Hex(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Lightweight 64-bit difference hash (dHash) computed on a 9×8 grayscale canvas. */
function computeDHash(sourceCanvas: HTMLCanvasElement): string {
  const small = document.createElement('canvas');
  small.width = 9;
  small.height = 8;
  const ctx = small.getContext('2d');
  if (!ctx) return '';

  ctx.drawImage(sourceCanvas, 0, 0, 9, 8);
  const { data } = ctx.getImageData(0, 0, 9, 8);

  const gray = (x: number, y: number) => {
    const idx = (y * 9 + x) * 4;
    return 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
  };

  let bits = '';
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      bits += gray(x, y) < gray(x + 1, y) ? '1' : '0';
    }
  }

  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }
  return hex;
}

/**
 * Compresses an image client-side to <= 1200 px on the long side and re-encodes via canvas,
 * which strips ALL EXIF/GPS location metadata and cuts upload size/time on campus networks.
 */
export async function compressAndHashImage(file: File): Promise<ProcessedImage> {
  const validationError = validateImageFile(file);
  if (validationError) throw new Error(validationError);

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_LONG_SIDE_PX / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Could not initialize image compressor.');
  }

  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const dHash = computeDHash(canvas);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error('Image compression failed.'));
      },
      'image/jpeg',
      0.76,
    );
  });

  if (blob.size > MAX_UPLOAD_BYTES) {
    throw new Error('Compressed photo is still larger than 5 MB. Try another photo.');
  }

  const sha256 = await computeSha256Hex(blob);
  const previewUrl = URL.createObjectURL(blob);

  return {
    blob,
    previewUrl,
    originalBytes: file.size,
    compressedBytes: blob.size,
    width,
    height,
    sha256,
    dHash,
  };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
