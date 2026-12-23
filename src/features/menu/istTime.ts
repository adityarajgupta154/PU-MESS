import { TIME_ZONE } from '@/lib/constants';
import { getServerNowMs, isServerTimeSynced } from '@/lib/serverTime';
import type { MealConfig, MealType } from '@/types/domain';

export const MEAL_ORDER: readonly MealType[] = ['breakfast', 'lunch', 'dinner'] as const;

export const MEAL_LABELS: Record<MealType, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
};

export const DEFAULT_MEAL_TIMES: Record<MealType, { startTime: string; endTime: string }> = {
  breakfast: { startTime: '07:00', endTime: '08:00' },
  lunch: { startTime: '11:00', endTime: '13:30' },
  dinner: { startTime: '19:00', endTime: '20:00' },
};

/** Returns `YYYY-MM-DD` in Asia/Kolkata (rolls over at 00:00 IST). */
export function getIstDateKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/** Returns friendly date header in IST, e.g. "Monday, 21 December". */
export function getIstDisplayDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: TIME_ZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date);
}

/** Minutes elapsed since 00:00 IST (0–1439). */
export function getIstMinutesSinceMidnight(date: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const rawHour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return hour * 60 + minute;
}

export function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

/** Format 24h `HH:mm` to crisp 12h string, e.g. "7:00 AM", "12:30 PM". */
export function formatTime12h(hhmm: string): string {
  const total = parseTimeToMinutes(hhmm);
  const hour24 = Math.floor(total / 60) % 24;
  const minute = total % 60;
  const suffix = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

export function formatTimeWindow(startTime: string, endTime: string): string {
  return `${formatTime12h(startTime)} – ${formatTime12h(endTime)}`;
}

/** Canonical document ID: `${YYYY-MM-DD}_${hostelId}_${mealType}` (PRD Section 6). */
export function buildMenuId(dateKey: string, hostelId: string, mealType: MealType): string {
  return `${dateKey}_${hostelId}_${mealType}`;
}

/** Parse menuId back into components safely. */
export function parseMenuId(
  menuId: string,
): { date: string; hostelId: string; mealType: MealType } | null {
  const match = menuId.match(/^(\d{4}-\d{2}-\d{2})_([a-z0-9-]+)_(breakfast|lunch|dinner)$/);
  if (!match) return null;
  return {
    date: match[1],
    hostelId: match[2],
    mealType: match[3] as MealType,
  };
}

export function resolveMealTimes(
  configs: Partial<Record<MealType, Pick<MealConfig, 'startTime' | 'endTime' | 'enabled'>>>,
  mealType: MealType,
): { startTime: string; endTime: string; enabled: boolean } {
  const cfg = configs[mealType];
  const fallback = DEFAULT_MEAL_TIMES[mealType];
  return {
    // Missing times are stored as empty strings, so `||` is intended.
    startTime: cfg?.startTime || fallback.startTime,
    endTime: cfg?.endTime || fallback.endTime,
    enabled: cfg?.enabled ?? true,
  };
}

/**
 * Determine which meal is currently serving right now in IST, and which meal is next up.
 */
export function getServingMealInfo(
  configs: Partial<Record<MealType, Pick<MealConfig, 'startTime' | 'endTime' | 'enabled'>>>,
  now: Date = new Date(),
): { currentMeal: MealType | null; nextMeal: MealType | null } {
  const nowMinutes = getIstMinutesSinceMidnight(now);
  let currentMeal: MealType | null = null;
  let nextMeal: MealType | null = null;

  for (const mealType of MEAL_ORDER) {
    const { startTime, endTime, enabled } = resolveMealTimes(configs, mealType);
    if (!enabled) continue;
    const start = parseTimeToMinutes(startTime);
    const end = parseTimeToMinutes(endTime);

    if (nowMinutes >= start && nowMinutes < end) {
      currentMeal = mealType;
    } else if (nowMinutes < start && nextMeal === null) {
      nextMeal = mealType;
    }
  }

  return { currentMeal, nextMeal };
}

/** Meal to preselect: the one being served, else the next one, else today's last meal. */
export function getDefaultMeal(
  configs: Parameters<typeof getServingMealInfo>[0],
  now: Date = new Date(),
): MealType {
  const { currentMeal, nextMeal } = getServingMealInfo(configs, now);
  return currentMeal ?? nextMeal ?? 'dinner';
}

export function isMealWindowOpenNow(
  configs: Partial<Record<MealType, Pick<MealConfig, 'startTime' | 'endTime' | 'enabled'>>>,
  mealType: MealType,
  now: Date = new Date(),
): boolean {
  const { startTime, endTime, enabled } = resolveMealTimes(configs, mealType);
  if (!enabled) return false;
  const nowMinutes = getIstMinutesSinceMidnight(now);
  return nowMinutes >= parseTimeToMinutes(startTime) && nowMinutes < parseTimeToMinutes(endTime);
}

/** Client-side 72h expiry guard with 5-minute grace margin (PRD Section 8).
 * Compares against server time when calibrated so skewed phone clocks never hide valid photos.
 */
export const IMAGE_EXPIRY_GRACE_MS = 5 * 60 * 1000;

export function isImageVisibleNow(expiresAtMs: number | null | undefined, nowMs?: number): boolean {
  if (!expiresAtMs || !Number.isFinite(expiresAtMs)) return false;
  if (typeof nowMs === 'number') {
    return expiresAtMs > nowMs + IMAGE_EXPIRY_GRACE_MS;
  }
  // Never hide a photo solely from an uncalibrated device clock — trust server status until synced.
  if (!isServerTimeSynced()) {
    return true;
  }
  return expiresAtMs > getServerNowMs() + IMAGE_EXPIRY_GRACE_MS;
}
