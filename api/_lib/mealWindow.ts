import type { Firestore } from 'firebase-admin/firestore';

export type MealType = 'breakfast' | 'lunch' | 'evening_snacks' | 'dinner';

export const MEAL_ORDER: readonly MealType[] = [
  'breakfast',
  'lunch',
  'evening_snacks',
  'dinner',
] as const;

export const MEAL_LABELS: Record<MealType, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  evening_snacks: 'Evening Snacks',
  dinner: 'Dinner',
};

export const DEFAULT_MEAL_TIMES: Record<MealType, { startTime: string; endTime: string }> = {
  breakfast: { startTime: '07:00', endTime: '09:00' },
  lunch: { startTime: '12:00', endTime: '14:00' },
  evening_snacks: { startTime: '17:00', endTime: '18:00' },
  dinner: { startTime: '19:00', endTime: '21:00' },
};

export interface MealWindowConfig {
  startTime: string;
  endTime: string;
  enabled: boolean;
}

export type MealConfigsMap = Record<MealType, MealWindowConfig>;

/**
 * Testing-only bypass flag. MUST remain unset or 'false' in production.
 * Never exposed to the frontend.
 */
export function isBypassMealWindowEnabled(): boolean {
  return process.env.BYPASS_MEAL_WINDOW === 'true';
}

export function getIstDateKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  return `${parts.find((p) => p.type === 'year')!.value}-${parts.find((p) => p.type === 'month')!.value}-${parts.find((p) => p.type === 'day')!.value}`;
}

export function getIstMinutesSinceMidnight(date: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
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

export function buildSlotId(dateKey: string, hostelId: string, mealType: MealType): string {
  return `${dateKey}_${hostelId}_${mealType}`;
}

export function isValidMealType(value: unknown): value is MealType {
  return typeof value === 'string' && MEAL_ORDER.includes(value as MealType);
}

export async function resolveHostelMealConfigs(
  db: Firestore,
  hostelId: string,
): Promise<MealConfigsMap> {
  const result: MealConfigsMap = {
    breakfast: { ...DEFAULT_MEAL_TIMES.breakfast, enabled: true },
    lunch: { ...DEFAULT_MEAL_TIMES.lunch, enabled: true },
    evening_snacks: { ...DEFAULT_MEAL_TIMES.evening_snacks, enabled: true },
    dinner: { ...DEFAULT_MEAL_TIMES.dinner, enabled: true },
  };

  const snap = await db.collection('mealConfigs').where('hostelId', '==', hostelId).get();
  for (const doc of snap.docs) {
    const data = doc.data();
    if (isValidMealType(data.mealType)) {
      const fallback = DEFAULT_MEAL_TIMES[data.mealType];
      result[data.mealType] = {
        startTime: typeof data.startTime === 'string' ? data.startTime : fallback.startTime,
        endTime: typeof data.endTime === 'string' ? data.endTime : fallback.endTime,
        enabled: data.enabled !== false,
      };
    }
  }
  return result;
}

export function isMealWindowOpen(
  configs: MealConfigsMap,
  mealType: MealType,
  now: Date = new Date(),
): boolean {
  const cfg = configs[mealType];
  if (!cfg || !cfg.enabled) return false;
  const nowMinutes = getIstMinutesSinceMidnight(now);
  const start = parseTimeToMinutes(cfg.startTime);
  const end = parseTimeToMinutes(cfg.endTime);
  return nowMinutes >= start && nowMinutes < end;
}

export function getActiveMealWindow(
  configs: MealConfigsMap,
  now: Date = new Date(),
): { mealType: MealType; startTime: string; endTime: string } | null {
  for (const mealType of MEAL_ORDER) {
    if (isMealWindowOpen(configs, mealType, now)) {
      return {
        mealType,
        startTime: configs[mealType].startTime,
        endTime: configs[mealType].endTime,
      };
    }
  }
  return null;
}

export function formatAllWindowsSummary(configs: MealConfigsMap): string {
  return MEAL_ORDER.filter((m) => configs[m].enabled)
    .map((m) => `${MEAL_LABELS[m]} ${formatTimeWindow(configs[m].startTime, configs[m].endTime)}`)
    .join(', ');
}
