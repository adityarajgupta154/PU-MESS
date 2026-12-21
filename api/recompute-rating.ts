import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from './_lib/firebaseAdmin.js';
import {
  hasProfanity,
  parseBody,
  parseMenuId,
  sendJson,
  verifyStudentRequest,
  type ApiRequest,
  type ApiResponse,
} from './_lib/auth.js';

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

/**
 * Transaction-safe, idempotent rating & helpful-vote aggregator (free Vercel serverless route).
 * Never trusts client-computed averages — recomputes everything from authoritative Firestore docs.
 */
export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const body = parseBody<{ menuId?: string; reviewId?: string }>(req);
    const menuId = String(body.menuId ?? '');
    const parsed = parseMenuId(menuId);
    if (!parsed) {
      return sendJson(res, 400, { error: 'Invalid meal identifier.' });
    }

    const authResult = await verifyStudentRequest(req, parsed.hostelId);
    if (!authResult.ok) {
      return sendJson(res, authResult.status, { error: authResult.error });
    }

    const db = getAdminDb();
    // Optional: recompute helpfulCount on a specific review
    let helpfulCount: number | undefined;
    if (typeof body.reviewId === 'string' && body.reviewId.length > 0) {
      const reviewRef = db.collection('foodReviews').doc(body.reviewId);
      const votesQuery = db.collection('reviewVotes').where('reviewId', '==', body.reviewId);
      await db.runTransaction(async (tx) => {
        const [reviewSnap, votesSnap] = await Promise.all([tx.get(reviewRef), tx.get(votesQuery)]);
        if (!reviewSnap.exists) return;
        if (reviewSnap.data()?.hostelId !== parsed.hostelId) return;
        helpfulCount = votesSnap.size;
        if (Number(reviewSnap.data()?.helpfulCount ?? 0) !== helpfulCount) {
          tx.update(reviewRef, { helpfulCount });
        }
      });
    }

    // Recompute menu rating aggregates inside a Firestore transaction
    const menuRef = db.collection('dailyMenus').doc(menuId);
    const reviewsQuery = db
      .collection('foodReviews')
      .where('menuId', '==', menuId)
      .where('status', '==', 'visible');

    const aggregates = await db.runTransaction(async (tx) => {
      const [menuSnap, reviewsSnap] = await Promise.all([tx.get(menuRef), tx.get(reviewsQuery)]);
      if (!menuSnap.exists) return null;
      const targetHostelId = String(menuSnap.data()?.hostelId ?? '');

      let count = 0;
      let tasteSum = 0;
      let appearanceSum = 0;
      let freshnessSum = 0;
      let overallSum = 0;

      for (const docSnap of reviewsSnap.docs) {
        const d = docSnap.data();
        if (d.hostelId !== targetHostelId) continue;

        // Server-side profanity defense-in-depth
        if (hasProfanity(d.comment)) {
          tx.update(docSnap.ref, {
            status: 'hidden',
            moderationReason: 'auto_profanity',
            updatedAt: FieldValue.serverTimestamp(),
          });
          continue;
        }

        const t = Number(d.taste ?? 0);
        const a = Number(d.appearance ?? 0);
        const f = Number(d.freshness ?? 0);
        if (t < 1 || t > 5 || a < 1 || a > 5 || f < 1 || f > 5) continue;

        count += 1;
        tasteSum += t;
        appearanceSum += a;
        freshnessSum += f;
        overallSum += (t + a + f) / 3;
      }

      const next =
        count === 0
          ? { ratingAvg: 0, ratingCount: 0, tasteAvg: 0, appearanceAvg: 0, freshnessAvg: 0 }
          : {
              ratingAvg: round2(overallSum / count),
              ratingCount: count,
              tasteAvg: round2(tasteSum / count),
              appearanceAvg: round2(appearanceSum / count),
              freshnessAvg: round2(freshnessSum / count),
            };

      tx.update(menuRef, {
        ...next,
        aggregatesUpdatedAt: FieldValue.serverTimestamp(),
      });
      return next;
    });

    return sendJson(res, 200, { ok: true, aggregates, ...(helpfulCount !== undefined ? { helpfulCount } : {}) });
  } catch (err) {
    console.error('[api/recompute-rating]', err);
    return sendJson(res, 500, { error: 'Could not refresh meal rating.' });
  }
}
