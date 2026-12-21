import { getAdminDb } from './_lib/firebaseAdmin.js';
import {
  assertRateLimit,
  getIstDateKey,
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
  getCloudinaryConfig,
  signCloudinaryParams,
} from './_lib/cloudinary.js';

const DAILY_UPLOAD_LIMIT = 5;

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const body = parseBody<{ menuId?: string }>(req);
    const menuId = String(body.menuId ?? '');
    const parsed = parseMenuId(menuId);
    if (!parsed) {
      return sendJson(res, 400, { error: 'Invalid meal identifier.' });
    }

    const authResult = await verifyStudentRequest(req, parsed.hostelId);
    if (!authResult.ok) {
      return sendJson(res, authResult.status, { error: authResult.error });
    }

    const menuSnap = await getAdminDb().collection('dailyMenus').doc(menuId).get();
    if (!menuSnap.exists) {
      return sendJson(res, 404, { error: 'This meal has not been published yet.' });
    }

    const todayKey = getIstDateKey();
    const allowed = await assertRateLimit(
      `upload_day_${todayKey}`,
      authResult.caller.uid,
      DAILY_UPLOAD_LIMIT,
      86400,
    );
    if (!allowed) {
      return sendJson(res, 429, {
        error: 'Daily photo upload limit reached (5 photos per day). Try again tomorrow.',
      });
    }

    const config = getCloudinaryConfig();
    const folder = `pu-mess/${parsed.hostelId}/${parsed.date}`;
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

    return sendJson(res, 200, {
      cloudName: config.cloudName,
      apiKey: config.apiKey,
      folder,
      timestamp,
      signature,
      allowedFormats: [...ALLOWED_IMAGE_FORMATS],
      maxBytes: MAX_IMAGE_BYTES,
      ...(uploadPreset ? { uploadPreset } : {}),
    });
  } catch (err) {
    console.error('[api/sign-upload]', err);
    return sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Could not authorize photo upload.',
    });
  }
}
