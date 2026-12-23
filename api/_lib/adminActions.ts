import { randomUUID } from 'node:crypto';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from './firebaseAdmin.js';
import { isPlainObject, isSafeDocId } from './auth.js';
import { buildSlotId, isValidMealType, parseTimeToMinutes } from './mealWindow.js';
import { buildUploaderReviewSummary } from './review.js';

/**
 * Admin actions of `/api/admin-activity` that change menus, meal times, hostels, reports, and
 * roles. They live here because the Vercel Hobby plan allows no further file in `api/`.
 */
export interface AdminActor {
  uid: string;
  role: string;
  /** Hostels a hostel_admin may manage, from the signed token. */
  hostelIds: string[];
}

export interface ActionResult {
  status: number;
  body: Record<string, unknown>;
}

type ActionBody = Record<string, unknown>;
type ModerationMode = 'hide' | 'restore' | 'delete';

const HOSTEL_ID_REGEX = /^[a-z0-9-]{1,64}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const MEAL_STATUSES = ['scheduled', 'available', 'finished', 'changed', 'not_served'];
const ROLES = ['student', 'moderator', 'hostel_admin', 'super_admin'];
const MAX_HOSTELS_PER_REQUEST = 60;

const ok = (body: Record<string, unknown>): ActionResult => ({ status: 200, body });
const fail = (status: number, error: string): ActionResult => ({ status, body: { error } });

function auditEntry(
  actor: AdminActor,
  action: string,
  targetType: string,
  targetId: string,
  summary: string,
) {
  return {
    actorUid: actor.uid,
    actorRole: actor.role,
    action,
    targetType,
    targetId,
    summary: summary.slice(0, 400),
    timestamp: FieldValue.serverTimestamp(),
  };
}

const newAuditRef = (db: Firestore) => db.collection('auditLogs').doc();

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

/** Returns null when any entry is not a hostel id, so a typo is never silently dropped. */
function readHostelIds(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const ids = Array.from(new Set(value));
  const valid = ids.every((id) => typeof id === 'string' && HOSTEL_ID_REGEX.test(id));
  return valid && ids.length <= MAX_HOSTELS_PER_REQUEST ? (ids as string[]) : null;
}

function refuseOtherHostels(actor: AdminActor, hostelIds: string[]): ActionResult | null {
  if (actor.role === 'super_admin') return null;
  const other = hostelIds.find((id) => !actor.hostelIds.includes(id));
  return other ? fail(403, `You are not assigned to manage "${other}".`) : null;
}

function readMenuTarget(body: ActionBody, actor: AdminActor) {
  const date = String(body.date ?? '');
  const mealType = body.mealType;
  const hostelIds = readHostelIds(body.hostelIds);
  if (!isRealDate(date) || !isValidMealType(mealType) || !hostelIds?.length) {
    return { error: fail(400, 'Choose a date, a meal, and at least one hostel.') };
  }
  const refused = refuseOtherHostels(actor, hostelIds);
  return refused ? { error: refused } : { date, mealType, hostelIds };
}

async function saveMenu(db: Firestore, actor: AdminActor, body: ActionBody): Promise<ActionResult> {
  const target = readMenuTarget(body, actor);
  if (target.error) return target.error;
  const { date, mealType, hostelIds } = target;

  const status = String(body.status ?? 'available');
  if (!MEAL_STATUSES.includes(status)) return fail(400, 'Invalid meal status.');
  const officialImageUrl = String(body.officialImageUrl ?? '').trim();
  if (officialImageUrl && !/^https:\/\/\S{1,500}$/.test(officialImageUrl)) {
    return fail(400, 'The menu photo needs a full https:// address.');
  }
  const foodItems = (Array.isArray(body.foodItems) ? body.foodItems : [])
    .map((item) => String(item).trim().slice(0, 100))
    .filter(Boolean)
    .slice(0, 30);
  const menuGroupId =
    hostelIds.length > 1 ? `group_${date}_${mealType}_${randomUUID().slice(0, 8)}` : null;

  await db.runTransaction(async (tx) => {
    const refs = hostelIds.map((id) =>
      db.collection('dailyMenus').doc(buildSlotId(date, id, mealType)),
    );
    // Read inside the transaction: a photo posted at the same moment must not be overwritten.
    const snaps = await tx.getAll(...refs);
    const fields = {
      foodItems,
      status,
      ...(officialImageUrl ? { officialImageUrl } : {}),
      ...(menuGroupId ? { menuGroupId } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    };
    snaps.forEach((snap, i) => {
      if (snap.exists) {
        tx.update(snap.ref, fields);
        return;
      }
      tx.set(snap.ref, {
        hostelId: hostelIds[i],
        date,
        mealType,
        ratingAvg: 0,
        ratingCount: 0,
        tasteAvg: 0,
        appearanceAvg: 0,
        freshnessAvg: 0,
        createdBy: actor.uid,
        ...fields,
      });
    });
    tx.set(
      newAuditRef(db),
      auditEntry(
        actor,
        menuGroupId ? 'menu_bulk_saved' : 'menu_saved',
        'dailyMenu',
        `${date}_${mealType}`,
        `Saved ${mealType} on ${date} (${status}) for ${hostelIds.join(', ')}.`,
      ),
    );
  });
  return ok({ count: hostelIds.length, menuGroupId });
}

async function deleteMenu(
  db: Firestore,
  actor: AdminActor,
  body: ActionBody,
): Promise<ActionResult> {
  const target = readMenuTarget(body, actor);
  if (target.error) return target.error;
  const { date, mealType, hostelIds } = target;

  const result = await db.runTransaction(async (tx) => {
    const refs = hostelIds.map((id) =>
      db.collection('dailyMenus').doc(buildSlotId(date, id, mealType)),
    );
    const snaps = (await tx.getAll(...refs)).filter((snap) => snap.exists);
    // The menu document also carries the student photo and the list of uploaders a moderator
    // blocked for this meal. Deleting it would hide the photo while its slot stays taken.
    const inUse = snaps.filter(
      (snap) => snap.data()?.activePhotoId || snap.data()?.hiddenUploaderUids?.length,
    );
    for (const snap of snaps) {
      if (inUse.includes(snap)) {
        tx.update(snap.ref, {
          foodItems: [],
          status: 'available',
          officialImageUrl: FieldValue.delete(),
          menuGroupId: FieldValue.delete(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        tx.delete(snap.ref);
      }
    }
    if (snaps.length > 0) {
      tx.set(
        newAuditRef(db),
        auditEntry(
          actor,
          'menu_deleted',
          'dailyMenu',
          `${date}_${mealType}`,
          `Deleted ${mealType} on ${date} for ${hostelIds.join(', ')} (${inUse.length} kept for their photo).`,
        ),
      );
    }
    return {
      count: snaps.length,
      photosKept: inUse.filter((snap) => snap.data()?.activePhotoId).length,
    };
  });
  return result.count > 0 ? ok(result) : fail(404, 'There is no menu for this date and meal.');
}

async function updateMealConfig(
  db: Firestore,
  actor: AdminActor,
  body: ActionBody,
): Promise<ActionResult> {
  const hostelId = String(body.hostelId ?? '');
  const mealType = body.mealType;
  const startTime = String(body.startTime ?? '');
  const endTime = String(body.endTime ?? '');
  const enabled = body.enabled !== false;
  if (
    !HOSTEL_ID_REGEX.test(hostelId) ||
    !isValidMealType(mealType) ||
    !TIME_REGEX.test(startTime) ||
    !TIME_REGEX.test(endTime)
  ) {
    return fail(400, 'Choose a hostel, a meal, and valid times.');
  }
  if (parseTimeToMinutes(startTime) >= parseTimeToMinutes(endTime)) {
    return fail(400, 'The end time must be after the start time.');
  }
  const refused = refuseOtherHostels(actor, [hostelId]);
  if (refused) return refused;

  const id = `${hostelId}_${mealType}`;
  const batch = db.batch();
  batch.set(
    db.collection('mealConfigs').doc(id),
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
  batch.set(
    newAuditRef(db),
    auditEntry(
      actor,
      'meal_config_updated',
      'mealConfig',
      id,
      `${hostelId} ${mealType}: ${startTime}-${endTime} enabled=${enabled}.`,
    ),
  );
  await batch.commit();
  return ok({ id, startTime, endTime, enabled });
}

async function updateHostel(
  db: Firestore,
  actor: AdminActor,
  body: ActionBody,
): Promise<ActionResult> {
  const hostelId = String(body.hostelId ?? '');
  if (!HOSTEL_ID_REGEX.test(hostelId) || typeof body.active !== 'boolean') {
    return fail(400, 'Choose a hostel to switch on or off.');
  }
  const active = body.active;
  const ref = db.collection('hostels').doc(hostelId);
  const found = await db.runTransaction(async (tx) => {
    if (!(await tx.get(ref)).exists) return false;
    tx.update(ref, { active, updatedAt: FieldValue.serverTimestamp() });
    tx.set(
      newAuditRef(db),
      auditEntry(actor, 'hostel_updated', 'hostel', hostelId, `Set active=${active}.`),
    );
    return true;
  });
  return found ? ok({ hostelId, active }) : fail(404, 'Hostel not found.');
}

/** Hides, restores, or deletes a comment, and keeps its review and the counters in step. */
export async function moderateComment(
  db: Firestore,
  commentId: string,
  mode: ModerationMode,
): Promise<boolean> {
  const ref = db.collection('photoComments').doc(commentId);
  const snap = await ref.get();
  if (!snap.exists) return false;
  const data = snap.data()!;
  const photoId = String(data.photoId ?? '');
  const slotId = String(data.slotId ?? '');

  if (mode === 'delete') {
    await ref.delete();
  } else {
    await ref.update({
      status: mode === 'hide' ? 'hidden' : 'visible',
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  // Keep the canonical review and the dashboard summary in step with the comment.
  const reviewId = typeof data.reviewId === 'string' ? data.reviewId : '';
  if (reviewId) {
    await moderateReview(db, reviewId, mode);

    const menuRef = db.collection('dailyMenus').doc(slotId);
    const menuSnap = slotId ? await menuRef.get() : null;
    if (menuSnap?.data()?.activePhotoId === photoId) {
      await menuRef.update({
        uploaderReview:
          mode === 'restore'
            ? buildUploaderReviewSummary({
                taste: Number(data.ratings?.taste ?? 0),
                appearance: Number(data.ratings?.appearance ?? 0),
                freshness: Number(data.ratings?.freshness ?? 0),
                comment: String(data.comment ?? ''),
              })
            : null,
      });
    }
  }

  if (photoId) {
    const visibleSnap = await db
      .collection('photoComments')
      .where('photoId', '==', photoId)
      .where('status', '==', 'visible')
      .get();
    await db
      .collection('foodImages')
      .doc(photoId)
      .update({ commentCount: visibleSnap.size })
      .catch(() => undefined);
    if (slotId) {
      await db
        .collection('dailyMenus')
        .doc(slotId)
        .update({ commentCount: visibleSnap.size })
        .catch(() => undefined);
    }
  }
  return true;
}

async function moderateReview(db: Firestore, reviewId: string, mode: ModerationMode) {
  const ref = db.collection('foodReviews').doc(reviewId);
  if (mode === 'delete') {
    await ref.delete();
    return;
  }
  await ref
    .update({
      status: mode === 'hide' ? 'hidden' : 'visible',
      updatedAt: FieldValue.serverTimestamp(),
    })
    .catch(() => undefined);
}

/** Closes the open reports about something a moderator has just removed. */
export async function closeReportsAbout(
  db: Firestore,
  targetId: string,
  actorUid: string,
  mode: 'hide' | 'delete',
) {
  const snap = await db.collection('reports').where('targetId', '==', targetId).get();
  const open = snap.docs.filter((d) => d.data().status === 'open');
  if (open.length === 0) return;
  const batch = db.batch();
  for (const d of open.slice(0, 500)) {
    batch.update(d.ref, {
      status: 'resolved',
      resolution: `${mode}_target`,
      resolvedBy: actorUid,
      resolvedAt: FieldValue.serverTimestamp(),
    });
  }
  await batch.commit();
}

async function resolveReport(
  db: Firestore,
  actor: AdminActor,
  body: ActionBody,
): Promise<ActionResult> {
  const reportId = body.reportId;
  const resolution = String(body.resolution ?? '');
  if (!isSafeDocId(reportId) || !['dismiss', 'hide_target', 'delete_target'].includes(resolution)) {
    return fail(400, 'Invalid report request.');
  }
  const reportRef = db.collection('reports').doc(reportId);
  const report = (await reportRef.get()).data();
  if (!report) return fail(404, 'Report not found.');
  if (report.status !== 'open') return fail(409, 'This report has already been handled.');

  if (resolution !== 'dismiss') {
    // Photos go through /api/delete-photo, which also frees the meal slot and closes the report.
    if (report.targetType === 'image') return fail(400, 'Remove the photo itself instead.');
    const mode = resolution === 'hide_target' ? 'hide' : 'delete';
    const reviewId = String(report.targetId ?? '');
    if (isSafeDocId(reviewId)) {
      const comments = await db.collection('photoComments').where('reviewId', '==', reviewId).get();
      for (const comment of comments.docs) await moderateComment(db, comment.id, mode);
      if (comments.empty) await moderateReview(db, reviewId, mode);
    }
  }

  const batch = db.batch();
  batch.update(reportRef, {
    status: resolution === 'dismiss' ? 'dismissed' : 'resolved',
    resolution,
    resolvedBy: actor.uid,
    resolvedAt: FieldValue.serverTimestamp(),
  });
  batch.set(
    newAuditRef(db),
    auditEntry(
      actor,
      `report_${resolution}`,
      'report',
      reportId,
      `Resolved report on ${String(report.targetType)} ${String(report.targetId)} with "${resolution}".`,
    ),
  );
  await batch.commit();
  return ok({ reportId, resolution });
}

async function setUserRole(
  db: Firestore,
  actor: AdminActor,
  body: ActionBody,
): Promise<ActionResult> {
  const uid = body.uid;
  const role = String(body.role ?? '');
  if (!isSafeDocId(uid) || !ROLES.includes(role)) return fail(400, 'Enter a valid UID and role.');
  if (uid === actor.uid) {
    return fail(400, 'You cannot change your own role. Ask another Super Admin.');
  }

  let hostelIds: string[] = [];
  if (role === 'hostel_admin') {
    const requested = readHostelIds(body.hostelIds);
    if (!requested?.length) return fail(400, 'Enter at least one valid hostel ID.');
    const snaps = await db.getAll(...requested.map((id) => db.collection('hostels').doc(id)));
    const unknown = snaps.find((snap) => !snap.exists);
    if (unknown) return fail(400, `There is no hostel "${unknown.id}".`);
    hostelIds = requested;
  }

  const auth = getAdminAuth();
  const userRef = db.collection('users').doc(uid);
  const [userRecord, userSnap] = await Promise.all([
    auth.getUser(uid).catch((err: { code?: string }) => {
      if (err.code === 'auth/user-not-found') return null;
      throw err;
    }),
    userRef.get(),
  ]);
  if (!userRecord || !userSnap.exists) return fail(404, 'No user with this UID.');

  try {
    await auth.setCustomUserClaims(uid, { ...(userRecord.customClaims ?? {}), role, hostelIds });
  } catch (err) {
    if ((err as { code?: string }).code === 'auth/claims-too-large') {
      return fail(400, 'Too many hostels for one admin. Choose fewer.');
    }
    throw err;
  }
  // Ends sessions that still carry the old role.
  await auth.revokeRefreshTokens(uid);

  const batch = db.batch();
  batch.update(userRef, { role, updatedAt: FieldValue.serverTimestamp() });
  batch.set(
    newAuditRef(db),
    auditEntry(
      actor,
      'role_updated',
      'user',
      uid,
      `Set role to "${role}"${hostelIds.length ? ` for ${hostelIds.join(', ')}` : ''}.`,
    ),
  );
  await batch.commit();
  return ok({ uid, role, hostelIds });
}

type Action = (db: Firestore, actor: AdminActor, body: ActionBody) => Promise<ActionResult>;

/** Every action here is open to a super_admin, and to the extra roles listed with it. */
const ACTIONS = new Map<string, { run: Action; alsoFor: string[] }>([
  ['save_menu', { run: saveMenu, alsoFor: ['hostel_admin'] }],
  ['delete_menu', { run: deleteMenu, alsoFor: ['hostel_admin'] }],
  ['update_meal_config', { run: updateMealConfig, alsoFor: ['hostel_admin'] }],
  ['resolve_report', { run: resolveReport, alsoFor: ['moderator'] }],
  ['update_hostel', { run: updateHostel, alsoFor: [] }],
  ['set_user_role', { run: setUserRole, alsoFor: [] }],
]);

export function mayRunAdminAction(role: unknown, action: string): boolean {
  return (
    role === 'super_admin' ||
    (typeof role === 'string' && Boolean(ACTIONS.get(action)?.alsoFor.includes(role)))
  );
}

/** Returns null when the action is not one of these. The caller has already checked the role. */
export async function runAdminAction(
  action: string,
  actor: AdminActor,
  body: unknown,
): Promise<ActionResult | null> {
  const entry = ACTIONS.get(action);
  if (!entry) return null;
  return entry.run(getAdminDb(), actor, isPlainObject(body) ? body : {});
}
