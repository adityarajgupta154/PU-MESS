import { FieldValue } from 'firebase-admin/firestore';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { db, FUNCTIONS_REGION } from '../lib/firebaseAdmin';
import { hasProfanity } from '../lib/profanity';
import { aggregatesEqual, computeMenuAggregates, type ReviewNumericFields } from './aggregation';

/**
 * Transaction-safe, idempotent recomputation of dailyMenus/{menuId} rating aggregates.
 */
async function recomputeMenuAggregatesTx(menuId: string): Promise<void> {
  const menuRef = db.collection('dailyMenus').doc(menuId);
  const reviewsQuery = db
    .collection('foodReviews')
    .where('menuId', '==', menuId)
    .where('status', '==', 'visible');

  await db.runTransaction(async (tx) => {
    const [menuSnap, reviewsSnap] = await Promise.all([tx.get(menuRef), tx.get(reviewsQuery)]);
    if (!menuSnap.exists) return;

    const menuData = menuSnap.data()!;
    const targetHostelId = String(menuData.hostelId ?? '');

    const rows: ReviewNumericFields[] = reviewsSnap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        hostelId: String(d.hostelId ?? ''),
        status: String(d.status ?? ''),
        taste: Number(d.taste ?? 0),
        appearance: Number(d.appearance ?? 0),
        freshness: Number(d.freshness ?? 0),
      };
    });

    const next = computeMenuAggregates(rows, targetHostelId);
    const current = {
      ratingAvg: Number(menuData.ratingAvg ?? 0),
      ratingCount: Number(menuData.ratingCount ?? 0),
      tasteAvg: Number(menuData.tasteAvg ?? 0),
      appearanceAvg: Number(menuData.appearanceAvg ?? 0),
      freshnessAvg: Number(menuData.freshnessAvg ?? 0),
    };

    // Idempotency guard: skip write when values already match.
    if (aggregatesEqual(current, next)) return;

    tx.update(menuRef, {
      ratingAvg: next.ratingAvg,
      ratingCount: next.ratingCount,
      tasteAvg: next.tasteAvg,
      appearanceAvg: next.appearanceAvg,
      freshnessAvg: next.freshnessAvg,
      aggregatesUpdatedAt: FieldValue.serverTimestamp(),
    });
  });
}

/**
 * Trigger: fires on foodReviews create, edit, hide/unhide, and delete.
 * 1. Mirrors profanity check server-side (auto-hides bypassing abusive text).
 * 2. Recomputes exact ratingAvg, ratingCount, tasteAvg, appearanceAvg, freshnessAvg
 *    inside a Firestore transaction.
 */
export const onFoodReviewWritten = onDocumentWritten(
  {
    document: 'foodReviews/{reviewId}',
    region: FUNCTIONS_REGION,
  },
  async (event) => {
    const beforeData = event.data?.before?.data();
    const afterSnap = event.data?.after;
    const afterData = afterSnap?.data();

    // Server-side profanity defense-in-depth (prevents UI bypass).
    if (
      afterSnap?.exists &&
      afterData &&
      afterData.status === 'visible' &&
      hasProfanity(afterData.comment)
    ) {
      await afterSnap.ref.update({
        status: 'hidden',
        moderationReason: 'auto_profanity',
        updatedAt: FieldValue.serverTimestamp(),
      });
      return; // Next trigger invocation for status='hidden' recomputes aggregates cleanly.
    }

    const menuIds = new Set<string>();
    if (typeof beforeData?.menuId === 'string') menuIds.add(beforeData.menuId);
    if (typeof afterData?.menuId === 'string') menuIds.add(afterData.menuId);

    for (const menuId of menuIds) {
      await recomputeMenuAggregatesTx(menuId);
    }
  },
);

/**
 * Trigger: keeps foodReviews/{reviewId}.helpfulCount strictly server-computed
 * and transaction-safe whenever a reviewVote is added or removed.
 */
export const onReviewVoteWritten = onDocumentWritten(
  {
    document: 'reviewVotes/{voteId}',
    region: FUNCTIONS_REGION,
  },
  async (event) => {
    const beforeData = event.data?.before?.data();
    const afterData = event.data?.after?.data();

    const reviewIds = new Set<string>();
    if (typeof beforeData?.reviewId === 'string') reviewIds.add(beforeData.reviewId);
    if (typeof afterData?.reviewId === 'string') reviewIds.add(afterData.reviewId);

    for (const reviewId of reviewIds) {
      const reviewRef = db.collection('foodReviews').doc(reviewId);
      const votesQuery = db.collection('reviewVotes').where('reviewId', '==', reviewId);

      await db.runTransaction(async (tx) => {
        const [reviewSnap, votesSnap] = await Promise.all([tx.get(reviewRef), tx.get(votesQuery)]);
        if (!reviewSnap.exists) return;

        const nextCount = votesSnap.size;
        const currentCount = Number(reviewSnap.data()?.helpfulCount ?? 0);
        if (currentCount === nextCount) return;

        tx.update(reviewRef, { helpfulCount: nextCount });
      });
    }
  },
);
