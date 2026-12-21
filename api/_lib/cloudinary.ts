import { createHash } from 'node:crypto';

export const ALLOWED_IMAGE_FORMATS = ['jpg', 'png', 'webp'] as const;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export function getImageTtlMinutes(): number {
  const raw = Number(process.env.IMAGE_TTL_MINUTES ?? '4320'); // 72 hours LOCKED default
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 4320;
}

export function getOrphanCutoffHours(): number {
  return getImageTtlMinutes() / 60 + 8; // 80 hours in prod
}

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
    throw new Error('Cloudinary server env vars are not configured on Vercel.');
  }
  return { cloudName, apiKey, apiSecret };
}

function authHeader(apiKey: string, apiSecret: string): string {
  return `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}`;
}

export async function verifyCloudinaryAsset(config: CloudinaryConfig, publicId: string) {
  const encodedId = publicId
    .split('/')
    .map((s) => encodeURIComponent(s))
    .join('/');
  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/resources/image/upload/${encodedId}`,
    { headers: { Authorization: authHeader(config.apiKey, config.apiSecret) } },
  );
  if (!res.ok) {
    throw new Error(`Cloudinary lookup failed (${res.status})`);
  }
  return (await res.json()) as {
    public_id: string;
    secure_url: string;
    format: string;
    bytes: number;
  };
}

export async function tagCloudinaryAsset(config: CloudinaryConfig, publicId: string, tag: string) {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signCloudinaryParams({ command: 'add', tag, timestamp }, config.apiSecret);
  const form = new URLSearchParams();
  form.append('command', 'add');
  form.append('tag', tag);
  form.append('timestamp', String(timestamp));
  form.append('api_key', config.apiKey);
  form.append('signature', signature);
  form.append('public_ids[]', publicId);

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/tags`,
    { method: 'POST', body: form },
  );
  if (!res.ok) throw new Error(`Cloudinary tag failed (${res.status})`);
}

export async function deleteCloudinaryResources(config: CloudinaryConfig, publicIds: string[]) {
  const params = new URLSearchParams();
  for (const id of publicIds) params.append('public_ids[]', id);
  params.append('invalidate', 'true');

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/resources/image/upload?${params.toString()}`,
    {
      method: 'DELETE',
      headers: { Authorization: authHeader(config.apiKey, config.apiSecret) },
    },
  );
  if (!res.ok) throw new Error(`Cloudinary delete failed (${res.status})`);
  return (await res.json()) as { deleted: Record<string, string> };
}
