import { lazy, type ComponentType } from 'react';

const RELOAD_GUARD_KEY = 'pumess_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 30_000;

export function isChunkLoadError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
        ? error
        : '';
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError/i.test(
    message,
  );
}

/**
 * Guarded single reload after a stale deploy invalidates an old lazy-loaded chunk.
 * Uses a 30-second cooldown in sessionStorage so it can never cause a reload loop.
 * Returns true if a reload was initiated.
 */
export function tryRecoverFromStaleChunk(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const lastReload = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) ?? '0');
    const now = Date.now();
    if (Number.isFinite(lastReload) && now - lastReload < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
  } catch {
    // If sessionStorage is blocked, avoid automatic reload to prevent loops.
    return false;
  }
  window.location.reload();
  return true;
}

/**
 * Drop-in replacement for React.lazy() that transparently recovers once when a
 * newly deployed build replaces hashed JS chunks while a user's tab or PWA is open.
 */
export function lazyWithRetry<T extends ComponentType<object>>(
  importer: () => Promise<{ default: T }>,
) {
  return lazy(async () => {
    try {
      return await importer();
    } catch (error) {
      if (isChunkLoadError(error) && tryRecoverFromStaleChunk()) {
        // Keep Suspense pending while the browser reloads the fresh app shell.
        return new Promise<{ default: T }>(() => undefined);
      }
      throw error;
    }
  });
}
