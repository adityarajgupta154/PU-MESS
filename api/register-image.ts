import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from './_lib/firebaseAdmin.js';
import {
  enforceAllowedOrigin,
  parseBody,
  sendJson,
  verifyStudentRequest,
  type ApiRequest,
  type ApiResponse,
} from './_lib/auth.js';
import {
  ALLOWED_IMAGE_FORMATS,
  MAX_IMAGE_BYTES,
  deleteCloudinaryResources,
  getCloudinaryConfig,
  getImageTtlMinutes,
  tagCloudinaryAsset,
  verifyCloudinaryAsset,
} from './_lib/cloudinary.js';
import {
  MEAL_LABELS,
  buildSlotId,
  formatAllWindowsSummary,
  formatTimeWindow,
  getActiveMealWindow,
  getIstDateKey,
  isBypassMealWindowEnabled,
  isMealWindowOpen,
  isValidMealType,
  resolveHostelMealConfigs,
  type MealType,
} from './_lib/mealWindow.js';

const SLOT_TAKEN_MESSAGE = 'A photo for this meal was just uploaded. You can vote on it.';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!enforceAllowedOrigin(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  let uploadedPublicId = '';
  let cloudinaryConfig: ReturnType<typeof getCloudinaryConfig> | null = null;

  try {
    const authResult = await verifyStudentRequest(req);
    if (!authResult.ok) {
      return sendJson(res, authResult.status, { error: authResult.error });
    }

    const body = parseBody<{
      publicId?: string;
      mealType?: string;
      sha256?: string;
      dHash?: string;
    }>(req);

    const publicId = String(body.publicId ?? '').trim();
    uploadedPublicId = publicId;
    const sha256 = typeof body.sha256 === 'string' ? body.sha256.trim() : '';
    const dHash = typeof body.dHash === 'string' ? body.dHash.trim() : '';

    const db = getAdminDb();
    const hostelId = authResult.caller.hostelId;
    const dateKey = getIstDateKey();
    const expectedPrefix = `pu-mess/${hostelId}/${dateKey}/`;
    const publicIdSuffix = publicId.startsWith(expectedPrefix)
      ? publicId.slice(expectedPrefix.length)
      : '';

    if (
      !publicIdSuffix ||
      publicIdSuffix.includes('..') ||
      publicIdSuffix.includes('/') ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(publicIdSuffix)
    ) {
      return sendJson(res, 403, { error: 'Invalid image path for this hostel and date.' });
    }

    const config = getCloudinaryConfig();
    cloudinaryConfig = config;

    const cleanupOrphanAsset = async () => {
      await deleteCloudinaryResources(config, [publicId]).catch(() => undefined);
    };

    // Derive mealType strictly on the server (allow override ONLY when BYPASS_MEAL_WINDOW=true)
    const configs = await resolveHostelMealConfigs(db, hostelId);
    const bypass = isBypassMealWindowEnabled();
    const activeWindow = getActiveMealWindow(configs);

    let mealType: MealType;
    if (bypass) {
      if (isValidMealType(body.mealType)) {
        mealType = body.mealType;
      } else if (activeWindow) {
        mealType = activeWindow.mealType;
      } else {
        await cleanupOrphanAsset();
        return sendJson(res, 400, { error: 'Specify a valid meal type.' });
      }
    } else {
      if (!activeWindow) {
        await cleanupOrphanAsset();
        return sendJson(res, 403, {
          error: `Uploads are only open during meal times (IST): ${formatAllWindowsSummary(configs)}.`,
        });
      }
      if (isValidMealType(body.mealType) && body.mealType !== activeWindow.mealType) {
        await cleanupOrphanAsset();
        const cfg = configs[body.mealType];
        return sendJson(res, 403, {
          error: `${MEAL_LABELS[body.mealType]} uploads are only allowed ${formatTimeWindow(cfg.startTime, cfg.endTime)} IST.`,
        });
      }
      mealType = activeWindow.mealType;
    }

    if (!bypass && !isMealWindowOpen(configs, mealType)) {
      await cleanupOrphanAsset();
      const cfg = configs[mealType];
      return sendJson(res, 403, {
        error: `${MEAL_LABELS[mealType]} uploads are only allowed ${formatTimeWindow(cfg.startTime, cfg.endTime)} IST.`,
      });
    }

    let asset;
    try {
      asset = await verifyCloudinaryAsset(config, publicId);
    } catch {
      return sendJson(res, 404, { error: 'Uploaded photo could not be verified on Cloudinary.' });
    }

    const formatLower = (asset.format ?? '').toLowerCase();
    const isFormatValid = ALLOWED_IMAGE_FORMATS.includes(
      formatLower as (typeof ALLOWED_IMAGE_FORMATS)[number],
    );
    if (!isFormatValid || asset.bytes > MAX_IMAGE_BYTES) {
      await cleanupOrphanAsset();
      return sendJson(res, 400, { error: 'Only JPG, PNG, or WEBP photos up to 5 MB are allowed.' });
    }

    const slotId = buildSlotId(dateKey, hostelId, mealType);
    const ttlMinutes = getImageTtlMinutes();
    const nowMs = Date.now();
    const expiresAtDate = new Date(nowMs + ttlMinutes * 60 * 1000);
    const expiryTag = `expires:${expiresAtDate.toISOString()}`;
    const newPhotoRef = db.collection('foodImages').doc();
    const slotRef = db.collection('photoSlots').doc(slotId);
    const menuRef = db.collection('dailyMenus').doc(slotId);

    // Atomic first-upload-wins transaction
    const txOutcome = await db.runTransaction(async (tx) => {
      const [slotSnap, menuSnap] = await Promise.all([tx.get(slotRef), tx.get(menuRef)]);

      const existingHidden = slotSnap.exists && Array.isArray(slotSnap.data()?.hiddenUploaderUids)
        ? (slotSnap.data()!.hiddenUploaderUids as string[])
        : [];
      const menuHidden = menuSnap.exists && Array.isArray(menuSnap.data()?.hiddenUploaderUids)
        ? (menuSnap.data()!.hiddenUploaderUids as string[])
        : [];
      const hiddenUploaderUids = Array.from(new Set([...existingHidden, ...menuHidden]));

      if (hiddenUploaderUids.includes(authResult.caller.uid)) {
        return { ok: false as const, reason: 'banned' as const };
      }

      const activePhotoId =
        slotSnap.exists && typeof slotSnap.data()?.activePhotoId === 'string'
          ? (slotSnap.data()!.activePhotoId as string)
          : null;

      if (activePhotoId) {
        const activePhotoSnap = await tx.get(db.collection('foodImages').doc(activePhotoId));
        if (activePhotoSnap.exists) {
          const p = activePhotoSnap.data()!;
          const expiresAtMs =
            typeof p.expiresAt?.toMillis === 'function' ? p.expiresAt.toMillis() : 0;
          if (p.status === 'active' && expiresAtMs > nowMs) {
            return { ok: false as const, reason: 'slot_taken' as const, activePhotoId };
          }
        }
      }

      // All reads complete — claim slot, create foodImages doc, ensure dailyMenus doc exists
      tx.set(newPhotoRef, {
        slotId,
        menuId: slotId,
        hostelId,
        date: dateKey,
        mealType,
        cloudinaryPublicId: publicId,
        imageUrl: asset.secure_url,
        uploadedBy: authResult.caller.uid,
        authorNickname: authResult.caller.nickname,
        authorVerified: true,
        uploadedAt: FieldValue.serverTimestamp(),
        expiresAt: Timestamp.fromDate(expiresAtDate), // server-set only (72h prod)
        expiryTag,
        status: 'active',
        likeCount: 0,
        dislikeCount: 0,
        commentCount: 0,
        reportCount: 0,
        deleteAttempts: 0,
        sha256: sha256 || null,
        dHash: dHash || null,
        bytes: asset.bytes,
        format: formatLower,
      });

      tx.set(
        slotRef,
        {
          slotId,
          hostelId,
          date: dateKey,
          mealType,
          activePhotoId: newPhotoRef.id,
          status: 'filled',
          hiddenUploaderUids,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );

      const snapshotFields = {
        activePhotoId: newPhotoRef.id,
        activePhotoUrl: asset.secure_url,
        activePhotoUploaderUid: authResult.caller.uid,
        activePhotoUploaderNickname: authResult.caller.nickname,
        activePhotoUploadedAt: FieldValue.serverTimestamp(),
        activePhotoExpiresAt: Timestamp.fromDate(expiresAtDate),
        likeCount: 0,
        dislikeCount: 0,
        commentCount: 0,
        hiddenUploaderUids,
        updatedAt: FieldValue.serverTimestamp(),
      };

      if (!menuSnap.exists) {
        tx.set(menuRef, {
          hostelId,
          date: dateKey,
          mealType,
          foodItems: [],
          status: 'available',
          createdBy: 'system_first_upload',
          ratingAvg: 0,
          ratingCount: 0,
          tasteAvg: 0,
          appearanceAvg: 0,
          freshnessAvg: 0,
          ...snapshotFields,
        });
      } else {
        tx.set(menuRef, snapshotFields, { merge: true });
      }

      return { ok: true as const };
    });

    if (!txOutcome.ok) {
      await cleanupOrphanAsset();
      if (txOutcome.reason === 'banned') {
        return sendJson(res, 403, {
          error:
            'Your previous photo for this meal was hidden, so you cannot upload again for this slot.',
        });
      }
      return sendJson(res, 409, {
        error: SLOT_TAKEN_MESSAGE,
        slotId,
        activePhotoId: txOutcome.activePhotoId,
      });
    }

    await Promise.race([
      tagCloudinaryAsset(config, publicId, expiryTag),
      new Promise<void>((resolve) => setTimeout(resolve, 1500)),
    ]).catch(() => undefined);

    return sendJson(res, 200, {
      imageId: newPhotoRef.id,
      slotId,
      mealType,
      date: dateKey,
      hostelId,
      imageUrl: asset.secure_url,
      expiresAtMs: expiresAtDate.getTime(),
      ttlMinutes,
    });
  } catch (err) {
    console.error('[api/register-image]', err);
    if (uploadedPublicId && cloudinaryConfig) {
      await deleteCloudinaryResources(cloudinaryConfig, [uploadedPublicId]).catch(() => undefined);
    }
    return sendJson(res, 500, {
      error: 'Could not register uploaded photo. Please try again later.',
    });
  }
}
