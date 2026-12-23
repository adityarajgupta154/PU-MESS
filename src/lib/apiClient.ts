import { auth } from './firebase';
import { markScreensStale } from './screenCache';
import { syncServerTimeFromHeader } from './serverTime';

/** Calls that change nothing another screen shows. */
const READ_ONLY_PATHS = new Set(['/api/auth-sync', '/api/sign-upload']);

/**
 * Authenticated fetch wrapper for free Vercel Serverless `/api/*` routes.
 * Sends the real Firebase ID token so the server verifies identity & hostel scope.
 */
export async function callFreeApi<T>(path: string, body: unknown): Promise<T> {
  // A returning student's screens are drawn before Firebase has restored the session.
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw Object.assign(new Error('Please sign in first.'), { code: 'functions/unauthenticated' });
  }

  const idToken = await user.getIdToken();
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 15000);
  let res: Response;
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    syncServerTimeFromHeader(res.headers.get('date'));
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      throw Object.assign(new Error('Request timed out. Check your connection and try again.'), {
        code: 'functions/deadline-exceeded',
      });
    }
    throw err;
  } finally {
    globalThis.clearTimeout(timeoutId);
  }

  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    const msg =
      res.status >= 500
        ? 'The server had a problem. Please try again in a moment.'
        : 'This action is not available right now. Please try again later.';
    if (import.meta.env.DEV) console.error(`[api] ${path} returned ${res.status} without JSON`);
    throw Object.assign(new Error(msg), {
      code: res.status >= 500 ? 'functions/internal' : 'functions/not-found',
    });
  }

  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    const code =
      res.status === 401
        ? 'functions/unauthenticated'
        : res.status === 403
          ? 'functions/permission-denied'
          : res.status === 404
            ? 'functions/not-found'
            : res.status === 409
              ? 'functions/already-exists'
              : res.status === 429
                ? 'functions/resource-exhausted'
                : 'functions/internal';
    throw Object.assign(new Error(data.error ?? `Request failed (${res.status})`), { code });
  }

  if (!READ_ONLY_PATHS.has(path)) markScreensStale();
  return data;
}
