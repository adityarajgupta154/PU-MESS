import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db, ENFORCE_APP_CHECK, FUNCTIONS_REGION } from '../lib/firebaseAdmin';
import { assertRateLimit } from '../lib/rateLimit';
import { RATE_LIMIT_SALT } from '../lib/validators';
import {
  ALLOWED_IMAGE_FORMATS,
  CLOUDINARY_API_KEY,
  CLOUDINARY_API_SECRET,
  CLOUDINARY_CLOUD_NAME,
  MAX_IMAGE_BYTES,
  deleteCloudinaryResources,
  getCloudinaryConfig,
  getImageTtlMinutes,
  getOrphanCutoffHours,
  listCloudinaryAssetsByPrefix,
  signCloudinaryParams,
  tagCloudinaryAsset,
  verifyCloudinaryAsset,
} from './cloudinary';
import {
  computeExpiresAtMs,
  formatExpiryTag,
  isEligibleForRetry,
  processExpiredImageBatch,
  type ExpiredImageRecord,
} from './cleanupLogic';

const MENU_ID_REGEX = /^(\d{4}-\d{2}-\d{2})_([a-z0-9-]+)_(breakfast|lunch|evening_snacks|dinner)$/;
const DAILY_UPLOAD_LIMIT = 5;

function getIstDateKey(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  return `${parts.find((p) => p.type === 'year')!.value}-${parts.find((p) => p.type === 'month')!.value}-${parts.find((p) => p.type === 'day')!.value}`;
}

async function assertVerifiedHostelUser(uid: string | undefined, menuId: string) {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Please sign in first.');
  }
  const match = menuId.match(MENU_ID_REGEX);
  if (!match) {
    throw new HttpsError('invalid-argument', 'Invalid meal identifier.');
  }
  const [, date, hostelId, mealType] = match;

  const [userSnap, menuSnap] = await Promise.all([
    db.collection('users').doc(uid).get(),
    db.collection('dailyMenus').doc(menuId).get(),
  ]);

  if (!userSnap.exists) {
    throw new HttpsError('not-found', 'User profile not found.');
  }
  const user = userSnap.data()!;
  if (user.verificationStatus === 'suspended') {
    throw new HttpsError('permission-denied', 'Suspended accounts cannot upload photos.');
  }
  if (user.verificationStatus !== 'verified') {
    throw new HttpsError('permission-denied', 'Verify your account before uploading photos.');
  }
  if (user.hostelId !== hostelId) {
    throw new HttpsError('permission-denied', 'You can only upload photos for your own hostel.');
  }
  if (!menuSnap.exists) {
    throw new HttpsError('not-found', 'This meal has not been published yet.');
  }

  return { user, date, hostelId, mealType };
}

/**
 * Callable 1: Issues a short-lived signed Cloudinary upload payload locked to
 * `pu-mess/{hostelId}/{date}`, allowed formats (jpg/png/webp), and max 5 MB.
 * API secret never leaves the server.
 */
export const getUploadSignature = onCall<{ menuId?: string }>(
  {
    region: FUNCTIONS_REGION,
    enforceAppCheck: ENFORCE_APP_CHECK,
    secrets: [CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, RATE_LIMIT_SALT],
  },
  async (request) => {
    const uid = request.auth?.uid;
    const menuId = String(request.data?.menuId ?? '');
    const { date, hostelId } = await assertVerifiedHostelUser(uid, menuId);

    const todayKey = getIstDateKey();
    await assertRateLimit({
      scope: `upload_day_${todayKey}`,
      identifier: uid!,
      maxAttempts: DAILY_UPLOAD_LIMIT,
      windowSeconds: 86400,
      salt: process.env.RATE_LIMIT_SALT,
    });

    const config = getCloudinaryConfig();
    const folder = `pu-mess/${hostelId}/${date}`;
    const timestamp = Math.floor(Date.now() / 1000);
    const allowedFormats = ALLOWED_IMAGE_FORMATS.join(',');
    const uploadPreset = process.env.CLOUDINARY_UPLOAD_PRESET?.trim();

    const paramsToSign: Record<string, string | number> = {
      allowed_formats: allowedFormats,
      folder,
      timestamp,
      ...(uploadPreset ? { upload_preset: uploadPreset } : {}),
    };

    const signature = signCloudinaryParams(paramsToSign, config.apiSecret);

    return {
      cloudName: config.cloudName,
      apiKey: config.apiKey, // required by Cloudinary upload endpoint; secret stays server-side
      folder,
      timestamp,
      signature,
      allowedFormats: [...ALLOWED_IMAGE_FORMATS],
      maxBytes: MAX_IMAGE_BYTES,
      ...(uploadPreset ? { uploadPreset } : {}),
    };
  },
);

interface RegisterImageInput {
  menuId?: string;
  publicId?: string;
  reviewId?: string;
  sha256?: string;
  dHash?: string;
}

/**
 * Callable 2: Verifies the uploaded asset via Cloudinary Admin API, rejects duplicates
 * or policy violations (deleting invalid assets immediately), sets server-side
 * `uploadedAt` and `expiresAt = uploadedAt + TTL` (72h prod), and tags `expires:<ISO>`.
 */
export const registerImage = onCall<RegisterImageInput>(
  {
    region: FUNCTIONS_REGION,
    enforceAppCheck: ENFORCE_APP_CHECK,
    secrets: [CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET],
  },
  async (request) => {
    const uid = request.auth?.uid;
    const menuId = String(request.data?.menuId ?? '');
    const publicId = String(request.data?.publicId ?? '').trim();
    const sha256 = typeof request.data?.sha256 === 'string' ? request.data.sha256.trim() : '';
    const dHash = typeof request.data?.dHash === 'string' ? request.data.dHash.trim() : '';

    const { user, date, hostelId } = await assertVerifiedHostelUser(uid, menuId);
    const expectedPrefix = `pu-mess/${hostelId}/${date}/`;
    if (!publicId.startsWith(expectedPrefix)) {
      throw new HttpsError('permission-denied', 'Invalid image path for this hostel and date.');
    }

    const config = getCloudinaryConfig();

    // Verify asset exists and meets format + size policy via Admin API.
    let asset;
    try {
      asset = await verifyCloudinaryAsset(config, publicId);
    } catch {
      throw new HttpsError('not-found', 'Uploaded photo could not be verified on Cloudinary.');
    }

    const formatLower = (asset.format ?? '').toLowerCase();
    const isFormatValid = ALLOWED_IMAGE_FORMATS.includes(
      formatLower as (typeof ALLOWED_IMAGE_FORMATS)[number],
    );
    if (!isFormatValid || asset.bytes > MAX_IMAGE_BYTES) {
      await deleteCloudinaryResources(config, [publicId]).catch(() => undefined);
      throw new HttpsError('invalid-argument', 'Only JPG, PNG, or WEBP photos up to 5 MB are allowed.');
    }

    // Duplicate detection (SHA-256 or perceptual dHash) within same meal.
    if (sha256 || dHash) {
      const existingSnap = await db
        .collection('foodImages')
        .where('menuId', '==', menuId)
        .where('status', '==', 'active')
        .get();

      const isDuplicate = existingSnap.docs.some((docSnap) => {
        const d = docSnap.data();
        return (sha256 && d.sha256 === sha256) || (dHash && d.dHash === dHash);
      });

      if (isDuplicate) {
        await deleteCloudinaryResources(config, [publicId]).catch(() => undefined);
        throw new HttpsError(
          'already-exists',
          'This photo looks identical to one already uploaded for this meal.',
        );
      }
    }

    const ttlMinutes = getImageTtlMinutes();
    const nowMs = Date.now();
    const expiresAtDate = new Date(computeExpiresAtMs(nowMs, ttlMinutes));
    const expiryTag = formatExpiryTag(expiresAtDate);

    // Best-effort backup tag on Cloudinary asset.
    await tagCloudinaryAsset(config, publicId, expiryTag).catch(() => undefined);

    const docRef = db.collection('foodImages').doc();
    await docRef.set({
      menuId,
      hostelId,
      reviewId: typeof request.data?.reviewId === 'string' ? request.data.reviewId : null,
      cloudinaryPublicId: publicId,
      imageUrl: asset.secure_url,
      uploadedBy: uid,
      authorNickname: String(user.nickname ?? 'Student'),
      authorVerified: true,
      uploadedAt: FieldValue.serverTimestamp(),
      expiresAt: Timestamp.fromDate(expiresAtDate), // server-set only
      expiryTag,
      status: 'active',
      deleteAttempts: 0,
      sha256: sha256 || null,
      dHash: dHash || null,
      bytes: asset.bytes,
      format: formatLower,
    });

    return {
      imageId: docRef.id,
      imageUrl: asset.secure_url,
      expiresAtMs: expiresAtDate.getTime(),
      ttlMinutes,
    };
  },
);

/**
 * Scheduled every hour: deletes expired Cloudinary images (`invalidate: true`) in batches
 * of up to 100, retries failed deletions with exponential backoff, raises admin alert
 * after 5 failures, and records every run in `cleanupLogs`.
 */
export const cleanupExpiredImages = onSchedule(
  {
    schedule: 'every 1 hours',
    region: FUNCTIONS_REGION,
    secrets: [CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET],
  },
  async () => {
    const config = getCloudinaryConfig();
    const nowMs = Date.now();
    const nowTs = Timestamp.fromMillis(nowMs);

    const [activeExpiredSnap, retrySnap] = await Promise.all([
      db
        .collection('foodImages')
        .where('status', '==', 'active')
        .where('expiresAt', '<=', nowTs)
        .limit(100)
        .get(),
      db.collection('foodImages').where('status', '==', 'delete_failed').limit(50).get(),
    ]);

    const candidates: ExpiredImageRecord[] = [];
    for (const dSnap of activeExpiredSnap.docs) {
      const d = dSnap.data();
      candidates.push({
        id: dSnap.id,
        cloudinaryPublicId: String(d.cloudinaryPublicId ?? ''),
        imageUrl: typeof d.imageUrl === 'string' ? d.imageUrl : undefined,
        menuId: typeof d.menuId === 'string' ? d.menuId : undefined,
        deleteAttempts: Number(d.deleteAttempts ?? 0),
      });
    }

    for (const dSnap of retrySnap.docs) {
      const d = dSnap.data();
      const lastAttemptMs =
        d.lastAttemptAt instanceof Timestamp ? d.lastAttemptAt.toMillis() : null;
      const attempts = Number(d.deleteAttempts ?? 0);
      if (isEligibleForRetry('delete_failed', attempts, lastAttemptMs, nowMs)) {
        candidates.push({
          id: dSnap.id,
          cloudinaryPublicId: String(d.cloudinaryPublicId ?? ''),
          imageUrl: typeof d.imageUrl === 'string' ? d.imageUrl : undefined,
          menuId: typeof d.menuId === 'string' ? d.menuId : undefined,
          deleteAttempts: attempts,
        });
      }
    }

    const stats = await processExpiredImageBatch({
      docs: candidates.slice(0, 100),
      deleteResources: (publicIds) => deleteCloudinaryResources(config, publicIds),
      removeDocAndRefs: async (item) => {
        await db.collection('foodImages').doc(item.id).delete();
        // Clean denormalized officialImageUrl if it matches the deleted photo.
        if (item.menuId && item.imageUrl) {
          const menuRef = db.collection('dailyMenus').doc(item.menuId);
          const menuSnap = await menuRef.get();
          if (menuSnap.exists && menuSnap.data()?.officialImageUrl === item.imageUrl) {
            await menuRef.update({ officialImageUrl: FieldValue.delete() });
          }
        }
      },
      markFailed: async (item, attempts, errorMessage) => {
        await db.collection('foodImages').doc(item.id).update({
          status: 'delete_failed',
          deleteAttempts: attempts,
          lastError: errorMessage.slice(0, 400),
          lastAttemptAt: FieldValue.serverTimestamp(),
        });
      },
      raiseAdminAlert: async (item, attempts, errorMessage) => {
        await db.collection('adminAlerts').doc(`img_delete_${item.id}`).set(
          {
            type: 'image_delete_failed',
            imageId: item.id,
            cloudinaryPublicId: item.cloudinaryPublicId,
            deleteAttempts: attempts,
            lastError: errorMessage.slice(0, 400),
            status: 'open',
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      },
    });

    await db.collection('cleanupLogs').add({
      type: 'hourly_expiry',
      ttlMinutes: getImageTtlMinutes(),
      ...stats,
      ranAt: FieldValue.serverTimestamp(),
    });
  },
);

/**
 * Daily backup safety net: deletes orphan assets under `pu-mess/` older than
 * `IMAGE_TTL_MINUTES/60 + 8` hours (80 hours in prod) with no active Firestore record.
 */
export const reconcileOrphanImages = onSchedule(
  {
    schedule: 'every 24 hours',
    region: FUNCTIONS_REGION,
    secrets: [CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET],
  },
  async () => {
    const config = getCloudinaryConfig();
    const cutoffMs = Date.now() - getOrphanCutoffHours() * 60 * 60 * 1000;

    let cursor: string | undefined;
    let scanned = 0;
    let deleted = 0;
    let failed = 0;

    do {
      const page = await listCloudinaryAssetsByPrefix(config, 'pu-mess/', cursor);
      cursor = page.next_cursor;
      const oldAssets = page.resources.filter((r) => Date.parse(r.created_at) <= cutoffMs);
      scanned += page.resources.length;

      const orphans: string[] = [];
      for (const asset of oldAssets) {
        const snap = await db
          .collection('foodImages')
          .where('cloudinaryPublicId', '==', asset.public_id)
          .where('status', '==', 'active')
          .limit(1)
          .get();
        if (snap.empty) {
          orphans.push(asset.public_id);
        }
      }

      if (orphans.length > 0) {
        try {
          const result = await deleteCloudinaryResources(config, orphans);
          for (const id of orphans) {
            if (result.deleted?.[id] === 'deleted' || result.deleted?.[id] === 'not_found') {
              deleted += 1;
            } else {
              failed += 1;
            }
          }
        } catch {
          failed += orphans.length;
        }
      }
    } while (cursor);

    await db.collection('cleanupLogs').add({
      type: 'orphan_reconciliation',
      cutoffHours: getOrphanCutoffHours(),
      scanned,
      deleted,
      failed,
      ranAt: FieldValue.serverTimestamp(),
    });
  },
);
