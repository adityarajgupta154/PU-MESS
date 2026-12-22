export const SHARD_COUNT = 10;

export type VoteNumericValue = 1 | -1 | null;

/**
 * Deterministic 32-bit FNV-1a hash of uid modulo SHARD_COUNT (0..9).
 * Matches identically across Cloud Functions, Vercel API, and unit tests.
 */
export function getShardIndex(uid: string): number {
  let hash = 2166136261;
  for (let i = 0; i < uid.length; i += 1) {
    hash ^= uid.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % SHARD_COUNT;
}

export function normalizeVoteValue(raw: unknown): VoteNumericValue {
  if (raw === 1 || raw === 'like') return 1;
  if (raw === -1 || raw === 'dislike') return -1;
  return null;
}

export function computeVoteDelta(
  prevValue: VoteNumericValue,
  nextValue: VoteNumericValue,
): { likesDelta: number; dislikesDelta: number } {
  let likesDelta = 0;
  let dislikesDelta = 0;

  if (prevValue === 1) likesDelta -= 1;
  if (prevValue === -1) dislikesDelta -= 1;
  if (nextValue === 1) likesDelta += 1;
  if (nextValue === -1) dislikesDelta += 1;

  return { likesDelta, dislikesDelta };
}

export function getHourBucketKey(timestampMs: number): { key: string; hourStartMs: number } {
  const safeMs = Number.isFinite(timestampMs) && timestampMs > 0 ? timestampMs : Date.now();
  const hourStartMs = Math.floor(safeMs / 3_600_000) * 3_600_000;
  const d = new Date(hourStartMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  const key = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}`;
  return { key, hourStartMs };
}

export function computeBucketUpdates(
  prevValue: VoteNumericValue,
  prevTimestampMs: number | null,
  nextValue: VoteNumericValue,
  nextTimestampMs: number | null,
): Array<{ key: string; hourStartMs: number; likesDelta: number; dislikesDelta: number }> {
  const map = new Map<string, { hourStartMs: number; likesDelta: number; dislikesDelta: number }>();

  const apply = (tsMs: number, val: 1 | -1, sign: 1 | -1) => {
    const { key, hourStartMs } = getHourBucketKey(tsMs);
    const cur = map.get(key) ?? { hourStartMs, likesDelta: 0, dislikesDelta: 0 };
    if (val === 1) cur.likesDelta += sign;
    else cur.dislikesDelta += sign;
    map.set(key, cur);
  };

  if (prevValue !== null && prevTimestampMs !== null) {
    apply(prevTimestampMs, prevValue, -1);
  }
  if (nextValue !== null && nextTimestampMs !== null) {
    apply(nextTimestampMs, nextValue, 1);
  }

  return Array.from(map.entries())
    .filter(([, v]) => v.likesDelta !== 0 || v.dislikesDelta !== 0)
    .map(([key, v]) => ({ key, ...v }));
}

export function summarizeShards(
  shards: Array<{ likes?: number; dislikes?: number }>,
): { likeCount: number; dislikeCount: number; totalVotes: number; likePercent: number } {
  let likeCount = 0;
  let dislikeCount = 0;

  for (const s of shards) {
    likeCount += Math.max(0, Number(s.likes ?? 0));
    dislikeCount += Math.max(0, Number(s.dislikes ?? 0));
  }

  likeCount = Math.max(0, Math.round(likeCount));
  dislikeCount = Math.max(0, Math.round(dislikeCount));
  const totalVotes = likeCount + dislikeCount;
  const likePercent = totalVotes > 0 ? Math.round((likeCount / totalVotes) * 100) : 0;

  return { likeCount, dislikeCount, totalVotes, likePercent };
}
