import { randomUUID } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { adminAuth, db, ENFORCE_APP_CHECK, FUNCTIONS_REGION } from '../lib/firebaseAdmin';
import { isValidEnrollment, normalizeEnrollment } from '../lib/validators';

type AdminRole = 'moderator' | 'hostel_admin' | 'super_admin';

function getClaims(auth: { token?: Record<string, unknown> } | undefined) {
  const token = auth?.token ?? {};
  return {
    role: String(token.role ?? 'student'),
    hostelIds: Array.isArray(token.hostelIds) ? token.hostelIds.map(String) : [],
  };
}

function assertSuperAdmin(auth: { uid?: string; token?: Record<string, unknown> } | undefined) {
  if (!auth?.uid) throw new HttpsError('unauthenticated', 'Please sign in first.');
  const { role } = getClaims(auth);
  if (role !== 'super_admin') {
    throw new HttpsError('permission-denied', 'Super Admin access required.');
  }
  return { uid: auth.uid, role };
}

function assertModeratorOrSuper(auth: { uid?: string; token?: Record<string, unknown> } | undefined) {
  if (!auth?.uid) throw new HttpsError('unauthenticated', 'Please sign in first.');
  const { role } = getClaims(auth);
  if (role !== 'moderator' && role !== 'super_admin') {
    throw new HttpsError('permission-denied', 'Moderator or Super Admin access required.');
  }
  return { uid: auth.uid, role };
}

function assertHostelAdminFor(
  auth: { uid?: string; token?: Record<string, unknown> } | undefined,
  targetHostelIds: string[],
) {
  if (!auth?.uid) throw new HttpsError('unauthenticated', 'Please sign in first.');
  const { role, hostelIds } = getClaims(auth);
  if (role === 'super_admin') return { uid: auth.uid, role };
  if (role !== 'hostel_admin') {
    throw new HttpsError('permission-denied', 'Hostel Admin or Super Admin access required.');
  }
  for (const hId of targetHostelIds) {
    if (!hostelIds.includes(hId)) {
      throw new HttpsError('permission-denied', `Not assigned to manage hostel "${hId}".`);
    }
  }
  return { uid: auth.uid, role };
}

async function writeAuditLog(
  actorUid: string,
  actorRole: string,
  action: string,
  targetType: string,
  targetId: string,
  summary: string,
) {
  await db.collection('auditLogs').add({
    actorUid,
    actorRole,
    action,
    targetType,
    targetId,
    summary: summary.slice(0, 400),
    timestamp: FieldValue.serverTimestamp(),
  });
}

/**
 * Pure CSV enrollment parser used by `adminUploadAllowlistCsv` and unit tests.
 */
export function parseEnrollmentCsv(rawCsv: string): { valid: string[]; invalid: string[] } {
  const validSet = new Set<string>();
  const invalid: string[] = [];
  const tokens = rawCsv
    .split(/[\r\n,;]+/)
    .map((t) => t.trim().replace(/^["']|["']$/g, ''))
    .filter(Boolean);

  for (const token of tokens) {
    if (token.toLowerCase() === 'enrollment' || token.toLowerCase() === 'enrollmentnumber') {
      continue;
    }
    if (isValidEnrollment(token)) {
      validSet.add(normalizeEnrollment(token));
    } else {
      invalid.push(token);
    }
  }
  return { valid: Array.from(validSet), invalid };
}

// ------------------------------------------------------------------------------
// 1. Menus & Meal Configs (supports bulk copy with shared menuGroupId)
// ------------------------------------------------------------------------------
interface SaveMenuInput {
  date?: string;
  mealType?: string;
  hostelIds?: string[];
  foodItems?: string[];
  status?: string;
  officialImageUrl?: string;
  action?: 'save' | 'delete';
}

export const adminSaveMenu = onCall<SaveMenuInput>(
  { region: FUNCTIONS_REGION, enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => {
    const date = String(request.data?.date ?? '');
    const mealType = String(request.data?.mealType ?? '');
    const hostelIds = Array.isArray(request.data?.hostelIds)
      ? Array.from(new Set(request.data.hostelIds.map(String).filter(Boolean)))
      : [];

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !['breakfast', 'lunch', 'evening_snacks', 'dinner'].includes(mealType) ||
      hostelIds.length === 0
    ) {
      throw new HttpsError('invalid-argument', 'Provide date, meal type, and at least one hostel.');
    }

    const actor = assertHostelAdminFor(request.auth, hostelIds);
    const batch = db.batch();

    if (request.data?.action === 'delete') {
      for (const hostelId of hostelIds) {
        const menuId = `${date}_${hostelId}_${mealType}`;
        batch.delete(db.collection('dailyMenus').doc(menuId));
      }
      await batch.commit();
      await writeAuditLog(
        actor.uid,
        actor.role,
        'menu_deleted',
        'dailyMenu',
        `${date}_${mealType}`,
        `Deleted ${mealType} on ${date} for ${hostelIds.join(', ')}.`,
      );
      return { count: hostelIds.length, action: 'deleted' };
    }

    const foodItems = Array.isArray(request.data?.foodItems)
      ? request.data.foodItems.map((i) => String(i).trim()).filter(Boolean).slice(0, 30)
      : [];
    const status = String(request.data?.status ?? 'available');
    if (!['scheduled', 'available', 'finished', 'changed', 'not_served'].includes(status)) {
      throw new HttpsError('invalid-argument', 'Invalid meal status.');
    }
    const officialImageUrl =
      typeof request.data?.officialImageUrl === 'string' &&
      request.data.officialImageUrl.trim().startsWith('https://')
        ? request.data.officialImageUrl.trim()
        : undefined;

    const menuGroupId =
      hostelIds.length > 1 ? `group_${date}_${mealType}_${randomUUID().slice(0, 8)}` : undefined;

    for (const hostelId of hostelIds) {
      const menuId = `${date}_${hostelId}_${mealType}`;
      const ref = db.collection('dailyMenus').doc(menuId);
      const snap = await ref.get();

      if (snap.exists) {
        batch.update(ref, {
          foodItems,
          status,
          ...(officialImageUrl !== undefined ? { officialImageUrl } : {}),
          ...(menuGroupId ? { menuGroupId } : {}),
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        batch.set(ref, {
          hostelId,
          date,
          mealType,
          foodItems,
          status,
          ...(officialImageUrl ? { officialImageUrl } : {}),
          ...(menuGroupId ? { menuGroupId } : {}),
          ratingAvg: 0,
          ratingCount: 0,
          tasteAvg: 0,
          appearanceAvg: 0,
          freshnessAvg: 0,
          createdBy: actor.uid,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    }

    await batch.commit();
    await writeAuditLog(
      actor.uid,
      actor.role,
      hostelIds.length > 1 ? 'menu_bulk_saved' : 'menu_saved',
      'dailyMenu',
      `${date}_${mealType}`,
      `Saved ${mealType} on ${date} (${status}) for ${hostelIds.length} hostel(s).`,
    );

    return { count: hostelIds.length, menuGroupId: menuGroupId ?? null };
  },
);

export const adminUpdateMealConfig = onCall<{
  hostelId?: string;
  mealType?: string;
  startTime?: string;
  endTime?: string;
  enabled?: boolean;
}>({ region: FUNCTIONS_REGION, enforceAppCheck: ENFORCE_APP_CHECK }, async (request) => {
  const hostelId = String(request.data?.hostelId ?? '');
  const mealType = String(request.data?.mealType ?? '');
  const startTime = String(request.data?.startTime ?? '');
  const endTime = String(request.data?.endTime ?? '');
  const enabled = request.data?.enabled !== false;

  if (
    !/^[a-z0-9-]+$/.test(hostelId) ||
    !['breakfast', 'lunch', 'evening_snacks', 'dinner'].includes(mealType) ||
    !/^\d{2}:\d{2}$/.test(startTime) ||
    !/^\d{2}:\d{2}$/.test(endTime)
  ) {
    throw new HttpsError('invalid-argument', 'Provide valid hostel, meal, and HH:mm timings.');
  }

  const actor = assertHostelAdminFor(request.auth, [hostelId]);
  const configId = `${hostelId}_${mealType}`;
  await db.collection('mealConfigs').doc(configId).set(
    {
      hostelId,
      mealType,
      startTime,
      endTime,
      enabled,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  await writeAuditLog(
    actor.uid,
    actor.role,
    'meal_config_updated',
    'mealConfig',
    configId,
    `${hostelId} ${mealType}: ${startTime}-${endTime} enabled=${enabled}.`,
  );

  return { id: configId, startTime, endTime, enabled };
});

// ------------------------------------------------------------------------------
// 2. Review & Report Moderation
// ------------------------------------------------------------------------------
export const adminModerateReview = onCall<{
  reviewId?: string;
  action?: 'hide' | 'restore' | 'delete';
  reason?: string;
}>({ region: FUNCTIONS_REGION, enforceAppCheck: ENFORCE_APP_CHECK }, async (request) => {
  const actor = assertModeratorOrSuper(request.auth);
  const reviewId = String(request.data?.reviewId ?? '');
  const action = request.data?.action;
  const reason = String(request.data?.reason ?? '').trim().slice(0, 200);

  if (!reviewId || !['hide', 'restore', 'delete'].includes(String(action))) {
    throw new HttpsError('invalid-argument', 'Invalid review moderation request.');
  }

  const ref = db.collection('foodReviews').doc(reviewId);
  const snap = await ref.get();
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Review not found.');
  }

  if (action === 'delete') {
    await ref.delete();
  } else {
    await ref.update({
      status: action === 'hide' ? 'hidden' : 'visible',
      moderationReason: action === 'hide' ? reason || 'moderator_action' : FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  await writeAuditLog(
    actor.uid,
    actor.role,
    `review_${action}`,
    'foodReview',
    reviewId,
    `Action "${action}" on review ${reviewId}${reason ? ` (${reason})` : ''}.`,
  );

  return { ok: true, action };
});

export const adminResolveReport = onCall<{
  reportId?: string;
  action?: 'dismiss' | 'hide_target' | 'delete_target';
}>({ region: FUNCTIONS_REGION, enforceAppCheck: ENFORCE_APP_CHECK }, async (request) => {
  const actor = assertModeratorOrSuper(request.auth);
  const reportId = String(request.data?.reportId ?? '');
  const action = request.data?.action;

  if (!reportId || !['dismiss', 'hide_target', 'delete_target'].includes(String(action))) {
    throw new HttpsError('invalid-argument', 'Invalid report resolution request.');
  }

  const reportRef = db.collection('reports').doc(reportId);
  const reportSnap = await reportRef.get();
  if (!reportSnap.exists) throw new HttpsError('not-found', 'Report not found.');

  const report = reportSnap.data()!;
  const targetCollection = report.targetType === 'image' ? 'foodImages' : 'foodReviews';
  const targetRef = db.collection(targetCollection).doc(String(report.targetId));

  if (action === 'hide_target') {
    await targetRef.update({ status: 'hidden', updatedAt: FieldValue.serverTimestamp() }).catch(() => undefined);
  } else if (action === 'delete_target') {
    await targetRef.delete().catch(() => undefined);
  }

  await reportRef.update({
    status: action === 'dismiss' ? 'dismissed' : 'resolved',
    resolution: action,
    resolvedBy: actor.uid,
    resolvedAt: FieldValue.serverTimestamp(),
  });

  await writeAuditLog(
    actor.uid,
    actor.role,
    `report_${action}`,
    'report',
    reportId,
    `Resolved report ${reportId} on ${targetCollection}/${String(report.targetId)} with "${action}".`,
  );

  return { ok: true };
});

// ------------------------------------------------------------------------------
// 3. Students, Roles & Allowlist CSV (Super Admin only)
// ------------------------------------------------------------------------------
export const adminUpdateStudentStatus = onCall<{
  uid?: string;
  status?: 'verified' | 'suspended';
}>({ region: FUNCTIONS_REGION, enforceAppCheck: ENFORCE_APP_CHECK }, async (request) => {
  const actor = assertSuperAdmin(request.auth);
  const targetUid = String(request.data?.uid ?? '');
  const status = request.data?.status;

  if (!targetUid || (status !== 'verified' && status !== 'suspended')) {
    throw new HttpsError('invalid-argument', 'Provide valid student UID and status.');
  }

  const userRecord = await adminAuth.getUser(targetUid);
  await adminAuth.setCustomUserClaims(targetUid, {
    ...(userRecord.customClaims ?? {}),
    verificationStatus: status,
  });
  if (status === 'suspended') {
    await adminAuth.revokeRefreshTokens(targetUid);
  }

  await db.collection('users').doc(targetUid).update({
    verificationStatus: status,
    updatedAt: FieldValue.serverTimestamp(),
  });

  await writeAuditLog(
    actor.uid,
    actor.role,
    `student_${status}`,
    'user',
    targetUid,
    `Set verificationStatus to "${status}" for user ${targetUid}.`,
  );

  return { uid: targetUid, status };
});

export const adminSetUserRole = onCall<{
  uid?: string;
  role?: 'student' | AdminRole;
  hostelIds?: string[];
}>({ region: FUNCTIONS_REGION, enforceAppCheck: ENFORCE_APP_CHECK }, async (request) => {
  const actor = assertSuperAdmin(request.auth);
  const targetUid = String(request.data?.uid ?? '');
  const role = String(request.data?.role ?? '');
  const hostelIds = Array.isArray(request.data?.hostelIds)
    ? Array.from(new Set(request.data.hostelIds.map(String).filter(Boolean)))
    : [];

  if (!targetUid || !['student', 'moderator', 'hostel_admin', 'super_admin'].includes(role)) {
    throw new HttpsError('invalid-argument', 'Provide valid UID and role.');
  }

  const userRecord = await adminAuth.getUser(targetUid);
  await adminAuth.setCustomUserClaims(targetUid, {
    ...(userRecord.customClaims ?? {}),
    role,
    hostelIds: role === 'hostel_admin' ? hostelIds : [],
  });
  await adminAuth.revokeRefreshTokens(targetUid);

  await db.collection('users').doc(targetUid).update({
    role,
    updatedAt: FieldValue.serverTimestamp(),
  });

  await writeAuditLog(
    actor.uid,
    actor.role,
    'role_updated',
    'user',
    targetUid,
    `Set role to "${role}"${role === 'hostel_admin' ? ` for hostels [${hostelIds.join(', ')}]` : ''}.`,
  );

  return { uid: targetUid, role, hostelIds };
});

export const adminUploadAllowlistCsv = onCall<{ csvText?: string }>(
  { region: FUNCTIONS_REGION, enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => {
    const actor = assertSuperAdmin(request.auth);
    const csvText = String(request.data?.csvText ?? '');
    if (csvText.length === 0 || csvText.length > 500_000) {
      throw new HttpsError('invalid-argument', 'Provide a valid CSV file (up to 500 KB).');
    }

    const { valid, invalid } = parseEnrollmentCsv(csvText);
    const chunkSize = 400;
    for (let i = 0; i < valid.length; i += chunkSize) {
      const batch = db.batch();
      for (const enrollment of valid.slice(i, i + chunkSize)) {
        batch.set(
          db.collection('enrollmentAllowlist').doc(enrollment),
          { active: true, addedBy: actor.uid, updatedAt: FieldValue.serverTimestamp() },
          { merge: true },
        );
      }
      await batch.commit();
    }

    await writeAuditLog(
      actor.uid,
      actor.role,
      'allowlist_csv_uploaded',
      'enrollmentAllowlist',
      'batch',
      `Upserted ${valid.length} valid 26UG enrollments (${invalid.length} skipped invalid).`,
    );

    return { added: valid.length, invalidCount: invalid.length };
  },
);

export const adminResetFirstYearPassword = onCall<{ uid?: string; tempPassword?: string }>(
  { region: FUNCTIONS_REGION, enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => {
    const actor = assertSuperAdmin(request.auth);
    const targetUid = String(request.data?.uid ?? '');
    const tempPassword = String(request.data?.tempPassword ?? '');
    if (!targetUid || tempPassword.length < 8 || tempPassword.length > 128) {
      throw new HttpsError('invalid-argument', 'Provide UID and a temporary password (8+ chars).');
    }

    await adminAuth.updateUser(targetUid, { password: tempPassword });
    await adminAuth.revokeRefreshTokens(targetUid);

    await writeAuditLog(
      actor.uid,
      actor.role,
      'first_year_password_reset',
      'user',
      targetUid,
      `Admin-assisted password reset completed for ${targetUid}.`,
    );

    return { ok: true };
  },
);

// ------------------------------------------------------------------------------
// 4. Hostel Management (Super Admin only)
// ------------------------------------------------------------------------------
export const adminUpdateHostel = onCall<{
  hostelId?: string;
  name?: string;
  category?: 'boys' | 'girls';
  isPG?: boolean;
  active?: boolean;
}>({ region: FUNCTIONS_REGION, enforceAppCheck: ENFORCE_APP_CHECK }, async (request) => {
  const actor = assertSuperAdmin(request.auth);
  const hostelId = String(request.data?.hostelId ?? '');
  if (!/^[a-z0-9-]+$/.test(hostelId)) {
    throw new HttpsError('invalid-argument', 'Invalid hostel ID.');
  }

  const updates: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
  if (typeof request.data?.name === 'string' && request.data.name.trim().length > 0) {
    updates.name = request.data.name.trim().slice(0, 80);
  }
  if (request.data?.category === 'boys' || request.data?.category === 'girls') {
    updates.category = request.data.category;
  }
  if (typeof request.data?.isPG === 'boolean') updates.isPG = request.data.isPG;
  if (typeof request.data?.active === 'boolean') updates.active = request.data.active;

  await db.collection('hostels').doc(hostelId).update(updates);
  await writeAuditLog(
    actor.uid,
    actor.role,
    'hostel_updated',
    'hostel',
    hostelId,
    `Updated hostel ${hostelId}: ${Object.keys(updates).filter((k) => k !== 'updatedAt').join(', ')}.`,
  );

  return { ok: true, hostelId };
});
