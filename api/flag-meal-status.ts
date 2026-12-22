import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from './_lib/firebaseAdmin.js';
import {
  assertRateLimit,
  enforceAllowedOrigin,
  parseBody,
  parseMenuId,
  sendJson,
  verifyStudentRequest,
  type ApiRequest,
  type ApiResponse,
} from './_lib/auth.js';

const STATUS_FLAG_QUORUM = 3;
const STATUS_FLAG_WINDOW_MS = 30 * 60 * 1000;

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!enforceAllowedOrigin(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const body = parseBody<{ menuId?: string; status?: 'finished' | 'changed' }>(req);
    const menuId = String(body.menuId ?? '');
    const targetStatus = body.status;
    const parsed = parseMenuId(menuId);

    if (!parsed || (targetStatus !== 'finished' && targetStatus !== 'changed')) {
      return sendJson(res, 400, { error: 'Provide a valid meal and status.' });
    }

    const authResult = await verifyStudentRequest(req, parsed.hostelId);
    if (!authResult.ok) {
      return sendJson(res, authResult.status, { error: authResult.error });
    }

    const allowed = await assertRateLimit('flag_status_uid', authResult.caller.uid, 10, 3600);
    if (!allowed) {
      return sendJson(res, 429, { error: 'Too many status flags. Please wait before trying again.' });
    }

    const db = getAdminDb();
    const menuRef = db.collection('dailyMenus').doc(menuId);
    const menuSnap = await menuRef.get();
    if (!menuSnap.exists) {
      return sendJson(res, 404, { error: 'Meal not found.' });
    }

    const nowMs = Date.now();
    const flagId = `${menuId}_${authResult.caller.uid}_${targetStatus}`;
    await db.collection('mealStatusFlags').doc(flagId).set({
      menuId,
      hostelId: parsed.hostelId,
      uid: authResult.caller.uid,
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

    const unique = new Set<string>();
    for (const d of flagsSnap.docs) {
      const uid = d.data().uid;
      if (typeof uid === 'string') unique.add(uid);
    }

    let updated = false;
    const currentStatus = String(menuSnap.data()?.status ?? 'scheduled');
    if (unique.size >= STATUS_FLAG_QUORUM && currentStatus !== targetStatus) {
      await menuRef.update({
        status: targetStatus,
        updatedAt: FieldValue.serverTimestamp(),
      });
      updated = true;
    }

    return sendJson(res, 200, {
      status: updated ? targetStatus : currentStatus,
      flagCount: unique.size,
      quorum: STATUS_FLAG_QUORUM,
      updated,
    });
  } catch (err) {
    console.error('[api/flag-meal-status]', err);
    return sendJson(res, 500, { error: 'Could not flag meal status.' });
  }
}
