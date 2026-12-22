/**
 * Optimizes Cloudinary image URLs with f_auto, q_auto, responsive width and c_limit.
 * Leaves non-Cloudinary URLs untouched.
 */
export function buildCloudinaryUrl(rawUrl: string, width: number): string {
  if (!rawUrl || !rawUrl.includes('res.cloudinary.com') || !rawUrl.includes('/upload/')) {
    return rawUrl;
  }
  // Avoid double-inserting transformations if already present
  if (/\/upload\/(f_auto|q_auto|w_\d+)/.test(rawUrl)) {
    return rawUrl;
  }
  return rawUrl.replace('/upload/', `/upload/f_auto,q_auto,w_${width},c_limit/`);
}

export function buildCloudinarySrcSet(rawUrl: string): string | undefined {
  if (!rawUrl || !rawUrl.includes('res.cloudinary.com') || !rawUrl.includes('/upload/')) {
    return undefined;
  }
  return [400, 800, 1200]
    .map((w) => `${buildCloudinaryUrl(rawUrl, w)} ${w}w`)
    .join(', ');
}
