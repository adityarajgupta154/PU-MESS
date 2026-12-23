import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from './_lib/firebaseAdmin.js';
import {
  assertRateLimit,
  enforceAllowedOrigin,
  isPlainObject,
  isSafeDocId,
  parseBody,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/auth.js';

const ENROLLMENT_UPPER_REGEX = /^26UG\d{6}$/;

async function logAudit(
  actorUid: string,
  action: string,
  targetType: string,
  targetId: string,
  summary: string,
) {
  await getAdminDb()
    .collection('auditLogs')
    .add({
      actorUid,
      actorRole: 'super_admin',
      action,
      targetType,
      targetId,
      summary,
      timestamp: FieldValue.serverTimestamp(),
    })
    .catch(() => undefined);
}

/**
 * Super Admin only API for:
 * - pending_queue (pending first-year accounts + duplicate enrollment alerts)
 * - approve / bulk_approve / reject
 * - edit_enrollment (with required reason + auditLogs)
 * - get_settings / save_settings (settings/auth.firstYearApprovalMode)
 * - upload_allowlist (CSV rows: enrollmentNumber, optional name)
 */
export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (!enforceAllowedOrigin(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const authHeader = req.headers.authorization;
    const rawToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
    if (!rawToken) return sendJson(res, 401, { error: 'Missing Authorization token.' });

    const auth = getAdminAuth();
    let decoded;
    try {
      decoded = await auth.verifyIdToken(rawToken, true);
    } catch {
      return sendJson(res, 401, { error: 'Invalid or expired admin session.' });
    }
    if (decoded.role !== 'super_admin') {
      return sendJson(res, 403, { error: 'Super Admin privileges required.' });
    }

    const allowed = await assertRateLimit('admin_approvals_uid', decoded.uid, 60, 3600);
    if (!allowed) {
      return sendJson(res, 429, { error: 'Too many admin requests. Please slow down.' });
    }

    const db = getAdminDb();
    const actorUid = decoded.uid;
    const body = parseBody<{
      action?: string;
      uids?: string[];
      uid?: string;
      reason?: string;
      enrollmentNumber?: string;
      firstYearApprovalMode?: 'allowlist_or_manual' | 'manual_only' | 'auto_approve';
      rows?: { enrollmentNumber: string; name?: string }[];
    }>(req);

    const action = String(body.action ?? '');

    if (action === 'pending_queue') {
      const [pendingSnap, alertsSnap] = await Promise.all([
        db.collection('users').where('verificationStatus', '==', 'pending').limit(200).get(),
        db
          .collection('adminAlerts')
          .where('type', '==', 'duplicate_enrollment_attempt')
          .where('status', '==', 'open')
          .limit(50)
          .get(),
      ]);

      const dupEnrollments = new Set(
        alertsSnap.docs.map((d) => String(d.data().enrollmentNumber ?? '')),
      );

      const pending = pendingSnap.docs.map((d) => {
        const u = d.data();
        const enroll = String(u.enrollmentNumber ?? '');
        return {
          uid: d.id,
          fullName: String(u.fullName ?? ''),
          nickname: String(u.nickname ?? 'Student'),
          email: String(u.email ?? ''),
          enrollmentNumber: enroll,
          hostelId: String(u.hostelId ?? ''),
          isDuplicateFlagged: enroll ? dupEnrollments.has(enroll) : false,
        };
      });

      const alerts = alertsSnap.docs.map((d) => ({
        id: d.id,
        enrollmentNumber: String(d.data().enrollmentNumber ?? ''),
        attemptedByUid: String(d.data().attemptedByUid ?? ''),
        existingOwnerUid: String(d.data().existingOwnerUid ?? ''),
      }));

      await logAudit(
        actorUid,
        'read_pending_approvals',
        'users',
        'pending',
        `Viewed ${pending.length} pending approvals.`,
      );
      return sendJson(res, 200, { pending, alerts });
    }

    if (action === 'approve' || action === 'bulk_approve') {
      const targetUids = Array.isArray(body.uids)
        ? body.uids.map(String).filter((id) => isSafeDocId(id)).slice(0, 100)
        : isSafeDocId(body.uid)
          ? [body.uid]
          : [];
      if (targetUids.length === 0) return sendJson(res, 400, { error: 'No students selected.' });

      for (const targetUid of targetUids) {
        const uRec = await auth.getUser(targetUid).catch(() => null);
        if (uRec) {
          await auth.setCustomUserClaims(targetUid, {
            ...(uRec.customClaims ?? {}),
            verificationStatus: 'verified',
            verificationLevel: 'admin_approved',
          });
          // Do NOT revoke refresh tokens on approval — students stay signed in and
          // their client listener refreshes the ID token live in place.
        }
        await db.collection('users').doc(targetUid).set(
          {
            verificationStatus: 'verified',
            verificationLevel: 'admin_approved',
            approvedBy: actorUid,
            approvedAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      }

      await logAudit(
        actorUid,
        'approve_students',
        'users',
        targetUids.join(',').slice(0, 120),
        `Approved ${targetUids.length} pending first-year account(s).`,
      );
      return sendJson(res, 200, { approved: targetUids.length });
    }

    if (action === 'reject') {
      const targetUid = String(body.uid ?? '').trim();
      const reason = String(body.reason ?? '').trim().slice(0, 200);
      if (!isSafeDocId(targetUid)) return sendJson(res, 400, { error: 'Invalid student uid.' });

      const uRec = await auth.getUser(targetUid).catch(() => null);
      if (uRec) {
        await auth.setCustomUserClaims(targetUid, {
          ...(uRec.customClaims ?? {}),
          verificationStatus: 'incomplete',
        });
        await auth.revokeRefreshTokens(targetUid);
      }
      await db.collection('users').doc(targetUid).set(
        {
          verificationStatus: 'incomplete',
          rejectionReason: reason || 'Enrollment could not be verified.',
          enrollmentNumber: FieldValue.delete(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );

      await logAudit(
        actorUid,
        'reject_student',
        'user',
        targetUid,
        `Rejected enrollment for ${targetUid}: ${reason || 'no reason'}.`,
      );
      return sendJson(res, 200, { ok: true });
    }

    if (action === 'edit_enrollment') {
      const targetUid = String(body.uid ?? '').trim();
      const nextEnroll = String(body.enrollmentNumber ?? '').trim().toUpperCase();
      const reason = String(body.reason ?? '').trim().slice(0, 200);

      if (!isSafeDocId(targetUid) || !ENROLLMENT_UPPER_REGEX.test(nextEnroll) || reason.length < 3) {
        return sendJson(res, 400, {
          error: 'Provide valid UID, enrollment (^26UG\\d{6}$), and reason.',
        });
      }

      const userRef = db.collection('users').doc(targetUid);
      const newLinkRef = db.collection('enrollmentLinks').doc(nextEnroll);
      const outcome = await db.runTransaction(async (tx) => {
        const [uSnap, nSnap] = await Promise.all([tx.get(userRef), tx.get(newLinkRef)]);
        if (!uSnap.exists) return { ok: false as const, error: 'Student not found.' };
        if (nSnap.exists && nSnap.data()?.uid !== targetUid) {
          return { ok: false as const, error: 'That enrollment is already linked to another user.' };
        }
        const prevEnroll = String(uSnap.data()?.enrollmentNumber ?? '');
        if (prevEnroll && prevEnroll !== nextEnroll) {
          tx.delete(db.collection('enrollmentLinks').doc(prevEnroll));
        }
        tx.set(newLinkRef, {
          enrollmentNumber: nextEnroll,
          uid: targetUid,
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.update(userRef, {
          enrollmentNumber: nextEnroll,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return { ok: true as const, prevEnroll };
      });

      if (!outcome.ok) return sendJson(res, 409, { error: outcome.error });
      await logAudit(
        actorUid,
        'edit_enrollment',
        'user',
        targetUid,
        `Changed enrollment ${outcome.prevEnroll || 'none'} -> ${nextEnroll}. Reason: ${reason}`,
      );
      return sendJson(res, 200, { ok: true, enrollmentNumber: nextEnroll });
    }

    if (action === 'get_settings') {
      const snap = await db.collection('settings').doc('auth').get();
      return sendJson(res, 200, {
        firstYearApprovalMode: String(
          snap.data()?.firstYearApprovalMode ?? 'allowlist_or_manual',
        ),
      });
    }

    if (action === 'save_settings') {
      const mode = body.firstYearApprovalMode;
      if (!mode || !['allowlist_or_manual', 'manual_only', 'auto_approve'].includes(mode)) {
        return sendJson(res, 400, { error: 'Invalid approval mode.' });
      }
      await db.collection('settings').doc('auth').set(
        {
          firstYearApprovalMode: mode,
          updatedBy: actorUid,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      await logAudit(
        actorUid,
        'update_auth_settings',
        'settings',
        'auth',
        `Set firstYearApprovalMode = ${mode}.`,
      );
      return sendJson(res, 200, { ok: true, firstYearApprovalMode: mode });
    }

    if (action === 'upload_allowlist') {
      const rows = Array.isArray(body.rows) ? body.rows.slice(0, 500) : [];
      let added = 0;
      const batch = db.batch();
      for (const row of rows) {
        if (!isPlainObject(row)) continue;
        const enroll = String(row.enrollmentNumber ?? '').trim().toUpperCase();
        if (!ENROLLMENT_UPPER_REGEX.test(enroll)) continue;
        batch.set(
          db.collection('enrollmentAllowlist').doc(enroll),
          {
            enrollmentNumber: enroll,
            // Without a name, one that was uploaded earlier stays.
            ...(typeof row.name === 'string' && row.name.trim()
              ? { name: row.name.trim().slice(0, 80) }
              : {}),
            uploadedBy: actorUid,
            uploadedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
        added += 1;
      }
      await batch.commit();
      await logAudit(
        actorUid,
        'upload_allowlist',
        'enrollmentAllowlist',
        'csv',
        `Uploaded ${added} enrollment allowlist entries.`,
      );
      return sendJson(res, 200, { added });
    }

    return sendJson(res, 400, { error: `Unknown approvals action: ${action}` });
  } catch (err) {
    console.error('[api/admin-approvals]', err);
    return sendJson(res, 500, { error: 'Admin approvals request failed.' });
  }
}
