import { createHash } from 'node:crypto';
import { defineSecret } from 'firebase-functions/params';

export const CLOUDINARY_CLOUD_NAME = defineSecret('CLOUDINARY_CLOUD_NAME');
export const CLOUDINARY_API_KEY = defineSecret('CLOUDINARY_API_KEY');
export const CLOUDINARY_API_SECRET = defineSecret('CLOUDINARY_API_SECRET');

export const ALLOWED_IMAGE_FORMATS = ['jpg', 'png', 'webp'] as const;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Default 4320 min = 72 hours (LOCKED for production per PRD Section 8).
 * Shorten ONLY via server env `IMAGE_TTL_MINUTES` (e.g. 5) during tests.
 */
export function getImageTtlMinutes(): number {
  const raw = Number(process.env.IMAGE_TTL_MINUTES ?? '4320');
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 4320;
}

/** Orphan reconciliation cutoff: TTL + 8 hours (80 hours in production). */
export function getOrphanCutoffHours(): number {
  return getImageTtlMinutes() / 60 + 8;
}

/**
 * Cloudinary SHA-1 signature generator (exact spec: sorted `k=v` joined by `&` + apiSecret).
 */
export function signCloudinaryParams(
  params: Record<string, string | number>,
  apiSecret: string,
): string {
  const sorted = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return createHash('sha1').update(`${sorted}${apiSecret}`).digest('hex');
}

function getBasicAuthHeader(apiKey: string, apiSecret: string): string {
  return `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}`;
}

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

export function getCloudinaryConfig(): CloudinaryConfig {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim() ?? '';
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim() ?? '';
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim() ?? '';

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Cloudinary server secrets are not configured.');
  }
  return { cloudName, apiKey, apiSecret };
}

export interface CloudinaryAssetInfo {
  public_id: string;
  secure_url: string;
  format: string;
  bytes: number;
  width: number;
  height: number;
  created_at: string;
}

export async function verifyCloudinaryAsset(
  config: CloudinaryConfig,
  publicId: string,
): Promise<CloudinaryAssetInfo> {
  const encodedId = publicId
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/resources/image/upload/${encodedId}`;

  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: getBasicAuthHeader(config.apiKey, config.apiSecret) },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Cloudinary asset lookup failed (${res.status}): ${body.slice(0, 200)}`);
  }

  return (await res.json()) as CloudinaryAssetInfo;
}

export async function tagCloudinaryAsset(
  config: CloudinaryConfig,
  publicId: string,
  tag: string,
): Promise<void> {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signCloudinaryParams({ command: 'add', tag, timestamp }, config.apiSecret);

  const form = new URLSearchParams();
  form.append('command', 'add');
  form.append('tag', tag);
  form.append('timestamp', String(timestamp));
  form.append('api_key', config.apiKey);
  form.append('signature', signature);
  form.append('public_ids[]', publicId);

  const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/tags`;
  const res = await fetch(url, { method: 'POST', body: form });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Cloudinary tag failed (${res.status}): ${body.slice(0, 200)}`);
  }
}

export interface DeleteResourcesResult {
  deleted: Record<string, string>;
}

/**
 * Deletes Cloudinary resources with `invalidate: true` so CDN edge caches are purged.
 */
export async function deleteCloudinaryResources(
  config: CloudinaryConfig,
  publicIds: string[],
): Promise<DeleteResourcesResult> {
  const params = new URLSearchParams();
  for (const id of publicIds) {
    params.append('public_ids[]', id);
  }
  params.append('invalidate', 'true');

  const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/resources/image/upload?${params.toString()}`;
  const res = await fetch(url, {
    method: 'DELETE',
    headers: { Authorization: getBasicAuthHeader(config.apiKey, config.apiSecret) },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Cloudinary delete_resources failed (${res.status}): ${body.slice(0, 200)}`);
  }

  return (await res.json()) as DeleteResourcesResult;
}

export async function listCloudinaryAssetsByPrefix(
  config: CloudinaryConfig,
  prefix: string,
  nextCursor?: string,
): Promise<{ resources: CloudinaryAssetInfo[]; next_cursor?: string }> {
  const params = new URLSearchParams({
    prefix,
    type: 'upload',
    max_results: '100',
  });
  if (nextCursor) params.set('next_cursor', nextCursor);

  const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/resources/image/upload?${params.toString()}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: getBasicAuthHeader(config.apiKey, config.apiSecret) },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Cloudinary list failed (${res.status}): ${body.slice(0, 200)}`);
  }

  return (await res.json()) as { resources: CloudinaryAssetInfo[]; next_cursor?: string };
}
