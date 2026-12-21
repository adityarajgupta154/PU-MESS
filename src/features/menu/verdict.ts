import type { BadgeTone } from '@/components/ui';
import type { DailyMenu } from '@/types/domain';

export type VerdictKey = 'great' | 'okay' | 'skip' | 'not_enough' | 'finished' | 'not_served';

export interface MealVerdict {
  key: VerdictKey;
  label: string;
  headline: string;
  detail: string;
  tone: BadgeTone;
  ratingAvg: number;
  ratingCount: number;
}

/**
 * Computes the "Should I go?" verdict strictly from stored server aggregates
 * (`ratingAvg`, `ratingCount`) and meal status (PRD Section 4.3).
 */
export function computeMealVerdict(
  menu: Pick<DailyMenu, 'ratingAvg' | 'ratingCount' | 'status'> | null | undefined,
): MealVerdict {
  if (!menu) {
    return {
      key: 'not_enough',
      label: 'No menu yet',
      headline: 'Waiting for today’s menu',
      detail: 'No dishes or ratings published for this meal yet.',
      tone: 'neutral',
      ratingAvg: 0,
      ratingCount: 0,
    };
  }

  const count = Math.max(0, Math.floor(Number(menu.ratingCount ?? 0)));
  const avg = Number(menu.ratingAvg ?? 0);

  if (menu.status === 'not_served') {
    return {
      key: 'not_served',
      label: 'Not served',
      headline: 'Not served today',
      detail: 'This meal is marked unavailable for your hostel today.',
      tone: 'danger',
      ratingAvg: avg,
      ratingCount: count,
    };
  }

  if (menu.status === 'finished') {
    return {
      key: 'finished',
      label: 'Finished',
      headline: 'Meal finished',
      detail: count > 0 ? `Rated ${avg.toFixed(1)} across ${count} reviews.` : 'Serving has ended.',
      tone: 'neutral',
      ratingAvg: avg,
      ratingCount: count,
    };
  }

  if (count < 3) {
    return {
      key: 'not_enough',
      label: 'Not enough reviews',
      headline: 'Not enough reviews yet',
      detail:
        count === 0
          ? 'Be the first verified student to rate today’s meal.'
          : `${count} review${count === 1 ? '' : 's'} so far — need at least 3 for a verdict.`,
      tone: 'neutral',
      ratingAvg: avg,
      ratingCount: count,
    };
  }

  if (avg >= 4.0) {
    return {
      key: 'great',
      label: 'Great',
      headline: 'Worth the walk',
      detail: `Students rate this ${avg.toFixed(1)} / 5 across ${count} reviews.`,
      tone: 'sage',
      ratingAvg: avg,
      ratingCount: count,
    };
  }

  if (avg >= 3.0) {
    return {
      key: 'okay',
      label: 'Okay',
      headline: 'Decent, depends on taste',
      detail: `Average ${avg.toFixed(1)} / 5 across ${count} reviews. Check the photos first.`,
      tone: 'amber',
      ratingAvg: avg,
      ratingCount: count,
    };
  }

  return {
    key: 'skip',
    label: 'Skip',
    headline: 'Maybe skip this one',
    detail: `Rated ${avg.toFixed(1)} / 5 across ${count} reviews today.`,
    tone: 'danger',
    ratingAvg: avg,
    ratingCount: count,
  };
}
