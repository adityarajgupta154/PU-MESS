/**
 * What each screen last showed, kept in memory while the app is open. Going back to a screen
 * draws this at once; the screen then refreshes itself in the background if it is out of date.
 */
interface Entry {
  value: unknown;
  savedAt: number;
}

const FRESH_MS = 30_000;
const entries = new Map<string, Entry>();
let changedAt = 0;

export function readScreen<T>(key: string): T | undefined {
  return entries.get(key)?.value as T | undefined;
}

/** `savedAt` is when the value was read from the server. */
export function saveScreen(key: string, value: unknown, savedAt = Date.now()) {
  entries.set(key, { value, savedAt });
}

/** True when the entry is recent and this student has not changed anything since. */
export function isScreenFresh(key: string): boolean {
  const entry = entries.get(key);
  return Boolean(entry && entry.savedAt > changedAt && Date.now() - entry.savedAt < FRESH_MS);
}

/** Call after a vote, comment, upload or delete: every screen refreshes when it is next opened. */
export function markScreensStale() {
  changedAt = Date.now();
}

export function clearScreens() {
  entries.clear();
}
