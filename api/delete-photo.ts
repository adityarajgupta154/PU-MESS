import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from './_lib/firebaseAdmin.js';
import {
  assertRateLimit,
  enforceAllowedOrigin,
  isSafeDocId,
  parseBody,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/auth.js';
import { closeReportsAbout } from './_lib/adminActions.js';
import { deleteCloudinaryResources, getCloudinaryConfig } from './_lib/cloudinary.js';
import {
  MEAL_LABELS,
  formatTimeWindow,
  isBypassMealWindowEnabled,
  isMealWindowOpen,
  isValidMealType,
  resolveHostelMealConfigs,
} from './_lib/mealWindow.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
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
    if (!rawToken) {
      return sendJson(res, 401, { error: 'Missing Authorization token. Please sign in again.' });
    }

    let decoded;
    try {
      decoded = await getAdminAuth().verifyIdToken(rawToken);
    } catch {
      return sendJson(res, 401, { error: 'Invalid or expired session. Please sign in again.' });
    }

    if (decoded.verificationStatus === 'suspended') {
      return sendJson(res, 403, { error: 'Your account is suspended.' });
    }

    const body = parseBody<{ photoId?: string; mode?: 'self' | 'hide' | 'delete' }>(req);
    const photoId = String(body.photoId ?? '').trim();
    if (!isSafeDocId(photoId)) {
      return sendJson(res, 400, { error: 'Invalid photo identifier.' });
    }

    const allowed = await assertRateLimit('delete_photo_uid', decoded.uid, 10, 3600);
    if (!allowed) {
      return sendJson(res, 429, { error: 'Too many delete requests. Please wait a bit.' });
    }

    const db = getAdminDb();
    const photoRef = db.collection('foodImages').doc(photoId);
    const photoSnap = await photoRef.get();
    if (!photoSnap.exists) {
      return sendJson(res, 404, { error: 'Photo not found.' });
    }
    const photo = photoSnap.data()!;
    const role = typeof decoded.role === 'string' ? decoded.role : 'student';
    const isMod = role === 'moderator' || role === 'super_admin';
    const isUploader = photo.uploadedBy === decoded.uid;

    if (!isMod && !isUploader) {
      return sendJson(res, 403, { error: 'Only the uploader or a moderator can remove this photo.' });
    }

    const hostelId = String(photo.hostelId ?? '');
    const mealType = photo.mealType;
    const shouldBanUploader = isMod && body.mode !== 'delete';

    // Uploaders may delete ONLY during that meal's configured time window (unless bypassed for test)
    if (!isMod && isUploader && !isBypassMealWindowEnabled() && isValidMealType(mealType)) {
      const configs = await resolveHostelMealConfigs(db, hostelId);
      if (!isMealWindowOpen(configs, mealType)) {
        const cfg = configs[mealType];
        return sendJson(res, 403, {
          error: `You can only delete your ${MEAL_LABELS[mealType]} photo during ${formatTimeWindow(cfg.startTime, cfg.endTime)} IST.`,
        });
      }
    }

    const slotId = String(photo.slotId ?? photo.menuId ?? '');
    const publicId = String(photo.cloudinaryPublicId ?? '');
    const uploaderUid = String(photo.uploadedBy ?? '');
    const nextStatus = shouldBanUploader ? 'hidden' : 'deleted';

    await db.runTransaction(async (tx) => {
      const freshPhoto = await tx.get(photoRef);
      if (!freshPhoto.exists) return;

      const slotRef = slotId ? db.collection('photoSlots').doc(slotId) : null;
      const menuRef = slotId ? db.collection('dailyMenus').doc(slotId) : null;
      const slotSnap = slotRef ? await tx.get(slotRef) : null;

      tx.update(photoRef, {
        status: nextStatus,
        hiddenReason: shouldBanUploader ? 'moderator_hidden' : isMod ? 'moderator_deleted' : 'uploader_deleted',
        removedAt: FieldValue.serverTimestamp(),
        removedBy: decoded.uid,
      });

      const isActiveSlotPhoto = slotSnap?.exists && slotSnap.data()?.activePhotoId === photoId;
      if (slotRef && (isActiveSlotPhoto || shouldBanUploader)) {
        const slotUpdate: Record<string, unknown> = {
          updatedAt: FieldValue.serverTimestamp(),
        };
        if (isActiveSlotPhoto) {
          slotUpdate.activePhotoId = null;
          slotUpdate.status = 'open';
        }
        if (shouldBanUploader && uploaderUid) {
          slotUpdate.hiddenUploaderUids = FieldValue.arrayUnion(uploaderUid);
        }
        tx.set(slotRef, slotUpdate, { merge: true });
      }

      if (menuRef && (isActiveSlotPhoto || shouldBanUploader)) {
        const menuUpdate: Record<string, unknown> = {
          updatedAt: FieldValue.serverTimestamp(),
        };
        if (isActiveSlotPhoto) {
          menuUpdate.activePhotoId = null;
          menuUpdate.activePhotoUrl = null;
          menuUpdate.activePhotoUploaderUid = null;
          menuUpdate.activePhotoUploaderNickname = null;
          menuUpdate.activePhotoUploadedAt = null;
          menuUpdate.activePhotoExpiresAt = null;
          menuUpdate.uploaderReview = null;
          menuUpdate.likeCount = 0;
          menuUpdate.dislikeCount = 0;
          menuUpdate.commentCount = 0;
        }
        if (shouldBanUploader && uploaderUid) {
          menuUpdate.hiddenUploaderUids = FieldValue.arrayUnion(uploaderUid);
        }
        tx.set(menuRef, menuUpdate, { merge: true });
      }

      if (isMod) {
        tx.set(db.collection('auditLogs').doc(), {
          actorUid: decoded.uid,
          actorRole: role,
          action: shouldBanUploader ? 'hide_photo' : 'delete_photo',
          targetType: 'image',
          targetId: photoId,
          hostelId,
          slotId,
          createdAt: FieldValue.serverTimestamp(),
        });
      }
    });

    if (isMod) {
      const mode = shouldBanUploader ? 'hide' : 'delete';
      await closeReportsAbout(db, photoId, decoded.uid, mode).catch((err) =>
        console.error('[api/delete-photo] closing reports failed', err),
      );
    }

    if (publicId) {
      try {
        const config = getCloudinaryConfig();
        await deleteCloudinaryResources(config, [publicId]);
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
      status: nextStatus,
      reopened: true,
      uploaderBannedForSlot: shouldBanUploader,
    });
  } catch (err) {
    console.error('[api/delete-photo]', err);
    return sendJson(res, 500, { error: 'Could not remove photo.' });
  }
}
