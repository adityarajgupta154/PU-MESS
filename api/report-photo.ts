import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from './_lib/firebaseAdmin.js';
import {
  assertRateLimit,
  enforceAllowedOrigin,
  isSafeDocId,
  parseBody,
  sendJson,
  verifyStudentRequest,
  type ApiRequest,
  type ApiResponse,
} from './_lib/auth.js';
import { deleteCloudinaryResources, getCloudinaryConfig } from './_lib/cloudinary.js';

export const AUTO_HIDE_REPORT_THRESHOLD = 3;

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!enforceAllowedOrigin(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const authResult = await verifyStudentRequest(req);
    if (!authResult.ok) {
      return sendJson(res, authResult.status, { error: authResult.error });
    }

    const body = parseBody<{ photoId?: string; reason?: string; note?: string }>(req);
    const photoId = String(body.photoId ?? '').trim();
    const reason = String(body.reason ?? 'Wrong photo').trim().slice(0, 100);
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '';

    if (!isSafeDocId(photoId)) {
      return sendJson(res, 400, { error: 'Invalid photo identifier.' });
    }

    const allowed = await assertRateLimit('report_uid', authResult.caller.uid, 10, 3600);
    if (!allowed) {
      return sendJson(res, 429, { error: 'Too many reports submitted. Please wait before trying again.' });
    }

    const db = getAdminDb();
    const photoRef = db.collection('foodImages').doc(photoId);
    const reportId = `${photoId}_${authResult.caller.uid}`;
    const photoReportRef = db.collection('photoReports').doc(reportId);

    const outcome = await db.runTransaction(async (tx) => {
      const [photoSnap, existingReportSnap] = await Promise.all([
        tx.get(photoRef),
        tx.get(photoReportRef),
      ]);
      if (!photoSnap.exists) {
        return { ok: false as const, status: 404, error: 'Photo not found.' };
      }

      const photo = photoSnap.data()!;
      if (photo.hostelId !== authResult.caller.hostelId) {
        return {
          ok: false as const,
          status: 403,
          error: 'You can only report photos from your own hostel.',
        };
      }
      if (photo.uploadedBy === authResult.caller.uid) {
        return {
          ok: false as const,
          status: 400,
          error: 'Use Delete to remove your own photo during the meal window.',
        };
      }
      if (photo.status !== 'active') {
        return { ok: false as const, status: 410, error: 'This photo has already been removed.' };
      }
      if (existingReportSnap.exists) {
        return { ok: false as const, status: 409, error: 'You already reported this photo.' };
      }

      const slotId = String(photo.slotId ?? photo.menuId ?? '');
      const slotRef = slotId ? db.collection('photoSlots').doc(slotId) : null;
      const menuRef = slotId ? db.collection('dailyMenus').doc(slotId) : null;
      const slotSnap = slotRef ? await tx.get(slotRef) : null;

      const reportCount = Math.max(0, Number(photo.reportCount ?? 0)) + 1;
      const shouldHide = reportCount >= AUTO_HIDE_REPORT_THRESHOLD;
      const uploaderUid = String(photo.uploadedBy ?? '');
      const publicId = String(photo.cloudinaryPublicId ?? '');

      tx.set(photoReportRef, {
        photoId,
        slotId,
        hostelId: photo.hostelId,
        reporterUid: authResult.caller.uid,
        reason,
        note,
        createdAt: FieldValue.serverTimestamp(),
      });

      // Mirror to admin moderation queue
      tx.set(db.collection('reports').doc(`photo_${reportId}`), {
        reporterUid: authResult.caller.uid,
        hostelId: photo.hostelId,
        targetType: 'image',
        targetId: photoId,
        reason,
        note,
        status: shouldHide ? 'resolved_auto_hidden' : 'open',
        createdAt: FieldValue.serverTimestamp(),
      });

      if (shouldHide) {
        tx.update(photoRef, {
          reportCount,
          status: 'hidden',
          hiddenReason: 'auto_3_reports',
          hiddenAt: FieldValue.serverTimestamp(),
        });

        if (slotRef && slotSnap?.exists && slotSnap.data()?.activePhotoId === photoId) {
          tx.set(
            slotRef,
            {
              activePhotoId: null,
              status: 'open',
              hiddenUploaderUids: FieldValue.arrayUnion(uploaderUid),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true },
          );
        }

        if (menuRef && slotSnap?.exists && slotSnap.data()?.activePhotoId === photoId) {
          tx.set(
            menuRef,
            {
              activePhotoId: null,
              activePhotoUrl: null,
              activePhotoUploaderUid: null,
              activePhotoUploaderNickname: null,
              activePhotoUploadedAt: null,
              activePhotoExpiresAt: null,
              uploaderReview: null,
              likeCount: 0,
              dislikeCount: 0,
              commentCount: 0,
              hiddenUploaderUids: FieldValue.arrayUnion(uploaderUid),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true },
          );
        }
      } else {
        tx.update(photoRef, {
          reportCount,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      return {
        ok: true as const,
        hidden: shouldHide,
        reportCount,
        reopened: shouldHide,
        publicId,
      };
    });

    if (!outcome.ok) {
      return sendJson(res, outcome.status, { error: outcome.error });
    }

    if (outcome.hidden && outcome.publicId) {
      try {
        const config = getCloudinaryConfig();
        await deleteCloudinaryResources(config, [outcome.publicId]);
      } catch (err) {
        await photoRef
          .update({
            status: 'delete_failed',
            deleteAttempts: 1,
            lastError: err instanceof Error ? err.message.slice(0, 300) : 'Cloudinary delete failed',
            lastAttemptAt: FieldValue.serverTimestamp(),
          })
          .catch(() => undefined);
      }
    }

    return sendJson(res, 200, {
      photoId,
      reportCount: outcome.reportCount,
      hidden: outcome.hidden,
      reopened: outcome.reopened,
      threshold: AUTO_HIDE_REPORT_THRESHOLD,
    });
  } catch (err) {
    console.error('[api/report-photo]', err);
    return sendJson(res, 500, { error: 'Could not submit report.' });
  }
}
