import type { BadgeTone } from '@/components/ui';
import type { DailyMenu } from '@/types/domain';

export type VerdictKey = 'great' | 'okay' | 'skip' | 'not_enough' | 'finished' | 'not_served';

export interface MealVerdict {
  key: VerdictKey;
  label: string;
  headline: string;
  detail: string;
  tone: BadgeTone;
  likePercent: number;
  likeCount: number;
  dislikeCount: number;
  totalVotes: number;
}

export function computeLikePercentage(likeCount: number, dislikeCount: number): number {
  const likes = Math.max(0, Math.floor(Number(likeCount || 0)));
  const dislikes = Math.max(0, Math.floor(Number(dislikeCount || 0)));
  const total = likes + dislikes;
  if (total === 0) return 0;
  return Math.round((likes / total) * 100);
}

/**
 * Computes "Should I go?" strictly from server-authoritative like/dislike counts:
 * - Great: 75%+
 * - Okay: 50–74%
 * - Skip: below 50%
 * - Not enough votes: fewer than 3 votes
 */
export function computeMealVerdict(
  input:
    | Pick<DailyMenu, 'likeCount' | 'dislikeCount' | 'status'>
    | { likeCount: number; dislikeCount: number; status?: DailyMenu['status'] }
    | null
    | undefined,
): MealVerdict {
  const likeCount = Math.max(0, Math.floor(Number(input?.likeCount ?? 0)));
  const dislikeCount = Math.max(0, Math.floor(Number(input?.dislikeCount ?? 0)));
  const totalVotes = likeCount + dislikeCount;
  const likePercent = computeLikePercentage(likeCount, dislikeCount);

  if (input?.status === 'not_served') {
    return {
      key: 'not_served',
      label: 'Not served',
      headline: 'Not served today',
      detail: 'This meal is marked unavailable for your hostel today.',
      tone: 'danger',
      likePercent,
      likeCount,
      dislikeCount,
      totalVotes,
    };
  }

  if (input?.status === 'finished') {
    return {
      key: 'finished',
      label: 'Finished',
      headline: 'Meal finished',
      detail:
        totalVotes > 0
          ? `${likePercent}% liked across ${totalVotes} vote${totalVotes === 1 ? '' : 's'}.`
          : 'Serving has ended.',
      tone: 'neutral',
      likePercent,
      likeCount,
      dislikeCount,
      totalVotes,
    };
  }

  if (totalVotes < 3) {
    return {
      key: 'not_enough',
      label: 'Not enough votes',
      headline: 'Not enough votes yet',
      detail:
        totalVotes === 0
          ? 'Vote Like or Dislike once today’s food photo is up.'
          : `${totalVotes} vote${totalVotes === 1 ? '' : 's'} so far — need at least 3 for a verdict.`,
      tone: 'neutral',
      likePercent,
      likeCount,
      dislikeCount,
      totalVotes,
    };
  }

  if (likePercent >= 75) {
    return {
      key: 'great',
      label: 'Great',
      headline: 'Worth the walk',
      detail: `${likePercent}% liked across ${totalVotes} votes.`,
      tone: 'sage',
      likePercent,
      likeCount,
      dislikeCount,
      totalVotes,
    };
  }

  if (likePercent >= 50) {
    return {
      key: 'okay',
      label: 'Okay',
      headline: 'Decent, depends on taste',
      detail: `${likePercent}% liked across ${totalVotes} votes. Check the photo first.`,
      tone: 'amber',
      likePercent,
      likeCount,
      dislikeCount,
      totalVotes,
    };
  }

  return {
    key: 'skip',
    label: 'Skip',
    headline: 'Maybe skip this one',
    detail: `Only ${likePercent}% liked across ${totalVotes} votes today.`,
    tone: 'danger',
    likePercent,
    likeCount,
    dislikeCount,
    totalVotes,
  };
}
