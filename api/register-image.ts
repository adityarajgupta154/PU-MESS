import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from './_lib/firebaseAdmin.js';
import {
  parseBody,
  parseMenuId,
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

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const body = parseBody<{
      menuId?: string;
      publicId?: string;
      reviewId?: string;
      sha256?: string;
      dHash?: string;
    }>(req);

    const menuId = String(body.menuId ?? '');
    const publicId = String(body.publicId ?? '').trim();
    const sha256 = typeof body.sha256 === 'string' ? body.sha256.trim() : '';
    const dHash = typeof body.dHash === 'string' ? body.dHash.trim() : '';

    const parsed = parseMenuId(menuId);
    if (!parsed) {
      return sendJson(res, 400, { error: 'Invalid meal identifier.' });
    }

    const authResult = await verifyStudentRequest(req, parsed.hostelId);
    if (!authResult.ok) {
      return sendJson(res, authResult.status, { error: authResult.error });
    }

    const expectedPrefix = `pu-mess/${parsed.hostelId}/${parsed.date}/`;
    if (!publicId.startsWith(expectedPrefix)) {
      return sendJson(res, 403, { error: 'Invalid image path for this hostel and date.' });
    }

    const config = getCloudinaryConfig();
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
      await deleteCloudinaryResources(config, [publicId]).catch(() => undefined);
      return sendJson(res, 400, { error: 'Only JPG, PNG, or WEBP photos up to 5 MB are allowed.' });
    }

    const db = getAdminDb();
    // Duplicate detection within same meal
    if (sha256 || dHash) {
      const existingSnap = await db
        .collection('foodImages')
        .where('menuId', '==', menuId)
        .where('status', '==', 'active')
        .get();

      const isDuplicate = existingSnap.docs.some((d) => {
        const data = d.data();
        return (sha256 && data.sha256 === sha256) || (dHash && data.dHash === dHash);
      });
      if (isDuplicate) {
        await deleteCloudinaryResources(config, [publicId]).catch(() => undefined);
        return sendJson(res, 409, {
          error: 'This photo looks identical to one already uploaded for this meal.',
        });
      }
    }

    const ttlMinutes = getImageTtlMinutes();
    const expiresAtDate = new Date(Date.now() + ttlMinutes * 60 * 1000);
    const expiryTag = `expires:${expiresAtDate.toISOString()}`;

    await tagCloudinaryAsset(config, publicId, expiryTag).catch(() => undefined);

    const docRef = db.collection('foodImages').doc();
    await docRef.set({
      menuId,
      hostelId: parsed.hostelId,
      reviewId: typeof body.reviewId === 'string' ? body.reviewId : null,
      cloudinaryPublicId: publicId,
      imageUrl: asset.secure_url,
      uploadedBy: authResult.caller.uid,
      authorNickname: authResult.caller.nickname,
      authorVerified: true,
      uploadedAt: FieldValue.serverTimestamp(),
      expiresAt: Timestamp.fromDate(expiresAtDate), // server-set only (72h prod)
      expiryTag,
      status: 'active',
      deleteAttempts: 0,
      sha256: sha256 || null,
      dHash: dHash || null,
      bytes: asset.bytes,
      format: formatLower,
    });

    return sendJson(res, 200, {
      imageId: docRef.id,
      imageUrl: asset.secure_url,
      expiresAtMs: expiresAtDate.getTime(),
      ttlMinutes,
    });
  } catch (err) {
    console.error('[api/register-image]', err);
    return sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Could not register uploaded photo.',
    });
  }
}
