/**
 * Tracks a server-clock offset (serverNow - deviceNow) so phones with a wrong
 * clock or timezone never hide valid food photos as "expired".
 */
const MAX_OFFSET_SANITY_MS = 30 * 24 * 60 * 60 * 1000;

let serverOffsetMs = 0;
let synced = false;

export function syncServerTime(serverTimeMs: number): void {
  if (!Number.isFinite(serverTimeMs) || serverTimeMs <= 0) return;
  const offset = serverTimeMs - Date.now();
  if (Math.abs(offset) > MAX_OFFSET_SANITY_MS) return;
  serverOffsetMs = offset;
  synced = true;
}

export function syncServerTimeFromHeader(dateHeader: string | null | undefined): void {
  if (!dateHeader) return;
  const parsed = Date.parse(dateHeader);
  if (Number.isFinite(parsed)) {
    syncServerTime(parsed);
  }
}

export function isServerTimeSynced(): boolean {
  return synced;
}

export function getServerNowMs(): number {
  return Date.now() + serverOffsetMs;
}
