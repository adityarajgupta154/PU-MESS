export interface ReviewNumericFields {
  hostelId: string;
  status: string;
  taste: number;
  appearance: number;
  freshness: number;
}

export interface MenuAggregates {
  ratingAvg: number;
  ratingCount: number;
  tasteAvg: number;
  appearanceAvg: number;
  freshnessAvg: number;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function isValidStarValue(value: number): boolean {
  return Number.isFinite(value) && value >= 1 && value <= 5;
}

/**
 * Pure, deterministic, idempotent aggregate calculator.
 * - Counts ONLY `status === 'visible'` reviews belonging strictly to `targetHostelId`.
 * - Recomputes overall rating strictly from (taste + appearance + freshness) / 3
 *   so client-supplied `overall` can never skew averages.
 */
export function computeMenuAggregates(
  reviews: ReviewNumericFields[],
  targetHostelId: string,
): MenuAggregates {
  let count = 0;
  let tasteSum = 0;
  let appearanceSum = 0;
  let freshnessSum = 0;
  let overallSum = 0;

  for (const r of reviews) {
    if (r.status !== 'visible') continue;
    if (r.hostelId !== targetHostelId) continue;
    if (
      !isValidStarValue(r.taste) ||
      !isValidStarValue(r.appearance) ||
      !isValidStarValue(r.freshness)
    ) {
      continue;
    }

    count += 1;
    tasteSum += r.taste;
    appearanceSum += r.appearance;
    freshnessSum += r.freshness;
    overallSum += (r.taste + r.appearance + r.freshness) / 3;
  }

  if (count === 0) {
    return {
      ratingAvg: 0,
      ratingCount: 0,
      tasteAvg: 0,
      appearanceAvg: 0,
      freshnessAvg: 0,
    };
  }

  return {
    ratingAvg: round2(overallSum / count),
    ratingCount: count,
    tasteAvg: round2(tasteSum / count),
    appearanceAvg: round2(appearanceSum / count),
    freshnessAvg: round2(freshnessSum / count),
  };
}

export function aggregatesEqual(a: Partial<MenuAggregates>, b: MenuAggregates): boolean {
  return (
    a.ratingAvg === b.ratingAvg &&
    a.ratingCount === b.ratingCount &&
    a.tasteAvg === b.tasteAvg &&
    a.appearanceAvg === b.appearanceAvg &&
    a.freshnessAvg === b.freshnessAvg
  );
}
