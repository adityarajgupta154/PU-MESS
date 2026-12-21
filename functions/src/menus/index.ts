import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db, ENFORCE_APP_CHECK, FUNCTIONS_REGION } from '../lib/firebaseAdmin';

/** Quorum required before student flags switch a meal's public status (DECISIONS.md D-14). */
const STATUS_FLAG_QUORUM = 3;
const STATUS_FLAG_WINDOW_MS = 30 * 60 * 1000;

interface FlagMealStatusInput {
  menuId?: string;
  status?: 'finished' | 'changed';
}

/**
 * Callable: Verified students flag a meal in their own hostel as "finished" or "changed".
 * Prevents single-user griefing by requiring 3 distinct verified students within 30 minutes.
 */
export const flagMealStatus = onCall<FlagMealStatusInput>(
  {
    region: FUNCTIONS_REGION,
    enforceAppCheck: ENFORCE_APP_CHECK,
  },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError('unauthenticated', 'Please sign in first.');
    }

    const menuId = request.data?.menuId;
    const targetStatus = request.data?.status;
    if (
      typeof menuId !== 'string' ||
      !/^[0-9]{4}-[0-9]{2}-[0-9]{2}_[a-z0-9-]+_(breakfast|lunch|evening_snacks|dinner)$/.test(menuId) ||
      (targetStatus !== 'finished' && targetStatus !== 'changed')
    ) {
      throw new HttpsError('invalid-argument', 'Provide a valid meal and status.');
    }

    const [userSnap, menuSnap] = await Promise.all([
      db.collection('users').doc(uid).get(),
      db.collection('dailyMenus').doc(menuId).get(),
    ]);

    if (!userSnap.exists || !menuSnap.exists) {
      throw new HttpsError('not-found', 'Meal or profile not found.');
    }

    const user = userSnap.data()!;
    const menu = menuSnap.data()!;
    if (user.verificationStatus !== 'verified') {
      throw new HttpsError('permission-denied', 'Verify your account to update meal status.');
    }
    if (user.hostelId !== menu.hostelId) {
      throw new HttpsError('permission-denied', 'You can only flag meals for your own hostel.');
    }

    const flagId = `${menuId}_${uid}_${targetStatus}`;
    const flagRef = db.collection('mealStatusFlags').doc(flagId);
    const nowMs = Date.now();
    await flagRef.set({
      menuId,
      hostelId: menu.hostelId,
      uid,
      status: targetStatus,
      createdAt: Timestamp.fromMillis(nowMs),
    });

    const recentCutoff = Timestamp.fromMillis(nowMs - STATUS_FLAG_WINDOW_MS);
    const flagsSnap = await db
      .collection('mealStatusFlags')
      .where('menuId', '==', menuId)
      .where('status', '==', targetStatus)
      .where('createdAt', '>=', recentCutoff)
      .get();

    const uniqueReporters = new Set<string>();
    for (const docSnap of flagsSnap.docs) {
      const reporter = docSnap.data().uid;
      if (typeof reporter === 'string') uniqueReporters.add(reporter);
    }

    let updated = false;
    if (uniqueReporters.size >= STATUS_FLAG_QUORUM && menu.status !== targetStatus) {
      await db.collection('dailyMenus').doc(menuId).update({
        status: targetStatus,
        updatedAt: FieldValue.serverTimestamp(),
      });
      updated = true;
    }

    return {
      status: updated ? targetStatus : menu.status,
      flagCount: uniqueReporters.size,
      quorum: STATUS_FLAG_QUORUM,
      updated,
    };
  },
);
