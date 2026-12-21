import { createHash } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { db } from './firebaseAdmin';

interface RateLimitOptions {
  scope: string;
  identifier: string;
  maxAttempts: number;
  windowSeconds: number;
  salt?: string;
}

export function hashIdentifier(identifier: string, salt: string): string {
  return createHash('sha256').update(`${salt}:${identifier}`).digest('hex').slice(0, 32);
}

export function extractClientIp(
  headers: Record<string, string | string[] | undefined> | undefined,
  fallbackIp?: string,
): string {
  const forwarded = headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded.length > 0) {
    return forwarded[0].split(',')[0].trim();
  }
  return fallbackIp || 'unknown';
}

/**
 * Firestore-backed transactional fixed-window rate limiter.
 * Stores only salted SHA-256 hashes (never raw IPs or emails).
 */
export async function assertRateLimit({
  scope,
  identifier,
  maxAttempts,
  windowSeconds,
  salt,
}: RateLimitOptions): Promise<void> {
  const effectiveSalt =
    salt && salt.length > 0 ? salt : process.env.RATE_LIMIT_SALT || 'local-emulator-salt';
  const bucketId = `${scope}_${hashIdentifier(identifier, effectiveSalt)}`;
  const ref = db.collection('rateLimits').doc(bucketId);
  const nowMs = Date.now();
  const windowMs = windowSeconds * 1000;

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data() as
      | { count: number; windowStartMs: number; expiresAt: Timestamp }
      | undefined;

    if (!data || nowMs - data.windowStartMs >= windowMs) {
      tx.set(ref, {
        count: 1,
        windowStartMs: nowMs,
        expiresAt: Timestamp.fromMillis(nowMs + windowMs),
        updatedAt: Timestamp.fromMillis(nowMs),
      });
      return;
    }

    if (data.count >= maxAttempts) {
      throw new HttpsError(
        'resource-exhausted',
        'Too many attempts. Please wait a few minutes and try again.',
      );
    }

    tx.update(ref, {
      count: data.count + 1,
      updatedAt: Timestamp.fromMillis(nowMs),
    });
  });
}
