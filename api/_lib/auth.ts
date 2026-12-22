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
  if (req.body && typeof req.body === 'object') return req.body as T;
  if (typeof req.body === 'string' && req.body.length > 0) return JSON.parse(req.body) as T;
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
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('FIREBASE_SERVICE_ACCOUNT_JSON')) {
      return { ok: false, status: 503, error: msg };
    }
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
