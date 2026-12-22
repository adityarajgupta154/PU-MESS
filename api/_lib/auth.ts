import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Timestamp } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from './firebaseAdmin.js';

export interface ApiRequest extends IncomingMessage {
  method?: string;
  body?: unknown;
  headers: Record<string, string | string[] | undefined>;
}

export interface ApiResponse extends ServerResponse {
  status: (code: number) => ApiResponse;
  json: (data: unknown) => void;
}

const DEFAULT_ALLOWED_ORIGINS = ['https://pu-mess-today.vercel.app'];
const DOC_ID_REGEX = /^[A-Za-z0-9_-]{1,128}$/;

function getAllowedOrigins(): Set<string> {
  const allowed = new Set<string>(DEFAULT_ALLOWED_ORIGINS);
  const extra = process.env.ALLOWED_ORIGINS ?? '';
  for (const item of extra.split(',')) {
    const trimmed = item.trim().replace(/\/+$/, '');
    if (trimmed) allowed.add(trimmed);
  }
  if (process.env.VERCEL_ENV !== 'production') {
    allowed.add('http://localhost:5173');
    allowed.add('http://127.0.0.1:5173');
  }
  return allowed;
}

/**
 * Enforces an exact Origin allow-list (never wildcard `*`).
 * Handles OPTIONS preflight and blocks disallowed cross-origin browser requests.
 * Returns `false` when the response has already been sent.
 */
export function enforceAllowedOrigin(req: ApiRequest, res: ApiResponse): boolean {
  res.setHeader('Vary', 'Origin');
  const rawOrigin = req.headers.origin;
  const origin = typeof rawOrigin === 'string' ? rawOrigin.trim().replace(/\/+$/, '') : '';
  const allowed = getAllowedOrigins();

  if (origin) {
    if (!allowed.has(origin)) {
      sendJson(res, 403, { error: 'Origin not allowed.' });
      return false;
    }
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  }

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return false;
  }

  return true;
}

/**
 * Reads client IP strictly from Vercel's trusted proxy header (never client-spoofable
 * first entry of X-Forwarded-For). Falls back to socket address only when absent.
 */
export function getTrustedClientIp(req: ApiRequest): string {
  const vercelIp = req.headers['x-vercel-forwarded-for'];
  if (typeof vercelIp === 'string' && vercelIp.trim()) {
    const parts = vercelIp.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) return realIp.trim();
  const socketIp = (req.socket as { remoteAddress?: string } | undefined)?.remoteAddress;
  return socketIp?.trim() || 'unknown';
}

export function isSafeDocId(value: unknown): value is string {
  return typeof value === 'string' && DOC_ID_REGEX.test(value);
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function sendJson(res: ApiResponse, statusCode: number, payload: unknown): void {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    res.status(statusCode).json(payload);
    return;
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(payload));
}

export function parseBody<T>(req: ApiRequest): T {
  if (isPlainObject(req.body)) return req.body as T;
  if (typeof req.body === 'string' && req.body.length > 0 && req.body.length <= 100_000) {
    try {
      const parsed: unknown = JSON.parse(req.body);
      return isPlainObject(parsed) ? (parsed as T) : ({} as T);
    } catch {
      return {} as T;
    }
  }
  return {} as T;
}

export interface VerifiedCaller {
  uid: string;
  nickname: string;
  hostelId: string;
  verificationStatus: string;
  verificationLevel: string;
}

const MENU_ID_REGEX = /^(\d{4}-\d{2}-\d{2})_([a-z0-9-]+)_(breakfast|lunch|dinner)$/;

export function parseMenuId(menuId: string) {
  const match = menuId.match(MENU_ID_REGEX);
  if (!match) return null;
  return { date: match[1], hostelId: match[2], mealType: match[3] };
}

export function getIstDateKey(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  return `${parts.find((p) => p.type === 'year')!.value}-${parts.find((p) => p.type === 'month')!.value}-${parts.find((p) => p.type === 'day')!.value}`;
}

export async function verifyStudentRequest(
  req: ApiRequest,
  expectedHostelId?: string,
): Promise<{ ok: true; caller: VerifiedCaller } | { ok: false; status: number; error: string }> {
  const authHeader = req.headers.authorization;
  const rawToken =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';

  if (!rawToken) {
    return { ok: false, status: 401, error: 'Missing Authorization token. Please sign in again.' };
  }

  let decoded;
  try {
    decoded = await getAdminAuth().verifyIdToken(rawToken);
  } catch (err) {
    console.error('[verifyStudentRequest] verifyIdToken failed:', err instanceof Error ? err.name : 'unknown');
    return { ok: false, status: 401, error: 'Invalid or expired session. Please sign in again.' };
  }

  if (decoded.verificationStatus === 'suspended') {
    return { ok: false, status: 403, error: 'Your account is suspended.' };
  }

  const email = typeof decoded.email === 'string' ? decoded.email.toLowerCase() : '';
  const isVerifiedParul = decoded.email_verified === true && email.endsWith('@paruluniversity.ac.in');
  const isVerifiedFirstYear =
    decoded.accountType === 'first_year' && decoded.verificationStatus === 'verified';

  if (!isVerifiedParul && !isVerifiedFirstYear) {
    return { ok: false, status: 403, error: 'Verify your @paruluniversity.ac.in account first.' };
  }

  const userSnap = await getAdminDb().collection('users').doc(decoded.uid).get();
  if (!userSnap.exists) {
    return { ok: false, status: 403, error: 'Please select your hostel first.' };
  }
  const user = userSnap.data()!;
  if (user.verificationStatus === 'suspended') {
    return { ok: false, status: 403, error: 'Your account is suspended.' };
  }
  if (user.verificationStatus === 'pending' || user.verificationStatus === 'incomplete') {
    return {
      ok: false,
      status: 403,
      error: 'Your account is pending approval. You can browse menus, but posting is disabled.',
    };
  }

  const hostelId = String(user.hostelId ?? '');
  if (!hostelId) {
    return { ok: false, status: 403, error: 'Select your hostel before continuing.' };
  }
  if (expectedHostelId && hostelId !== expectedHostelId) {
    return { ok: false, status: 403, error: 'You can only act on meals for your own hostel.' };
  }

  return {
    ok: true,
    caller: {
      uid: decoded.uid,
      nickname: String(user.nickname ?? 'Student'),
      hostelId,
      verificationStatus: String(user.verificationStatus ?? 'verified'),
      verificationLevel: String(user.verificationLevel ?? decoded.verificationLevel ?? 'domain_verified'),
    },
  };
}

export async function assertRateLimit(
  scope: string,
  identifier: string,
  maxAttempts: number,
  windowSeconds: number,
): Promise<boolean> {
  const salt = process.env.RATE_LIMIT_SALT || 'pu-mess-default-salt-change-me';
  const db = getAdminDb();
  const bucket = `${scope}_${createHash('sha256').update(`${salt}:${identifier}`).digest('hex').slice(0, 32)}`;
  const ref = db.collection('rateLimits').doc(bucket);
  const nowMs = Date.now();
  const windowMs = windowSeconds * 1000;

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data() as { count: number; windowStartMs: number } | undefined;
    if (!data || nowMs - data.windowStartMs >= windowMs) {
      tx.set(ref, {
        count: 1,
        windowStartMs: nowMs,
        expiresAt: Timestamp.fromMillis(nowMs + windowMs),
      });
      return true;
    }
    if (data.count >= maxAttempts) return false;
    tx.update(ref, { count: data.count + 1 });
    return true;
  });
}

const PROFANITY_TERMS = [
  'fuck',
  'fucking',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'dick',
  'pussy',
  'cunt',
  'retard',
  'motherfucker',
  'bc',
  'mc',
  'bhenchod',
  'behenchod',
  'madarchod',
  'chutiya',
  'chutia',
  'gandu',
  'gaandu',
  'harami',
  'kamina',
  'kamine',
  'kutte',
  'kutta',
  'kutti',
  'randi',
  'saala',
  'sala',
  'bsdk',
  'bhosdike',
  'lodu',
  'laudu',
  'jhatu',
];

export function hasProfanity(raw: unknown): boolean {
  if (typeof raw !== 'string' || !raw.trim()) return false;
  const cleaned = raw
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/([a-z])\1{2,}/g, '$1$1')
    .replace(/[^a-z0-9\s]/g, ' ');
  const words = new Set(cleaned.split(/\s+/).filter(Boolean));
  return PROFANITY_TERMS.some((term) => words.has(term));
}
