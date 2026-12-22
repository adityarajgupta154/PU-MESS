import { getAdminDb } from './_lib/firebaseAdmin.js';
import {
  assertRateLimit,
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
  getCloudinaryConfig,
  signCloudinaryParams,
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

const DAILY_UPLOAD_LIMIT = 5;
export const SLOT_TAKEN_MESSAGE = 'A photo for this meal was just uploaded. You can vote on it.';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!enforceAllowedOrigin(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    // Verify identity & hostel from server-side auth token and users/{uid}
    const authResult = await verifyStudentRequest(req);
    if (!authResult.ok) {
      return sendJson(res, authResult.status, { error: authResult.error });
    }

    const body = parseBody<{ mealType?: string }>(req);
    const db = getAdminDb();
    const hostelId = authResult.caller.hostelId;
    const dateKey = getIstDateKey();
    const configs = await resolveHostelMealConfigs(db, hostelId);
    const bypass = isBypassMealWindowEnabled();
    const activeWindow = getActiveMealWindow(configs);

    // Derive mealType on the server. Never trust client date or hostelId.
    let mealType: MealType;
    if (bypass) {
      if (isValidMealType(body.mealType)) {
        mealType = body.mealType;
      } else if (activeWindow) {
        mealType = activeWindow.mealType;
      } else {
        return sendJson(res, 400, { error: 'Specify a valid meal type.' });
      }
    } else {
      if (!activeWindow) {
        return sendJson(res, 403, {
          error: `Uploads are only open during meal times (IST): ${formatAllWindowsSummary(configs)}.`,
          windows: configs,
        });
      }
      if (isValidMealType(body.mealType) && body.mealType !== activeWindow.mealType) {
        const requested = configs[body.mealType];
        return sendJson(res, 403, {
          error: `${MEAL_LABELS[body.mealType]} uploads are only allowed ${formatTimeWindow(requested.startTime, requested.endTime)} IST.`,
          allowedWindow: formatTimeWindow(requested.startTime, requested.endTime),
        });
      }
      mealType = activeWindow.mealType;
    }

    if (!bypass && !isMealWindowOpen(configs, mealType)) {
      const cfg = configs[mealType];
      return sendJson(res, 403, {
        error: `${MEAL_LABELS[mealType]} uploads are only allowed ${formatTimeWindow(cfg.startTime, cfg.endTime)} IST.`,
      });
    }

    const slotId = buildSlotId(dateKey, hostelId, mealType);

    // Check slot availability & ban list BEFORE signing
    const slotSnap = await db.collection('photoSlots').doc(slotId).get();
    if (slotSnap.exists) {
      const slotData = slotSnap.data()!;
      const hiddenUploaders = Array.isArray(slotData.hiddenUploaderUids)
        ? (slotData.hiddenUploaderUids as string[])
        : [];
      if (hiddenUploaders.includes(authResult.caller.uid)) {
        return sendJson(res, 403, {
          error:
            'Your previous photo for this meal was hidden, so you cannot upload again for this slot.',
        });
      }

      const activePhotoId =
        typeof slotData.activePhotoId === 'string' && slotData.activePhotoId
          ? slotData.activePhotoId
          : null;
      if (activePhotoId) {
        const photoSnap = await db.collection('foodImages').doc(activePhotoId).get();
        if (photoSnap.exists) {
          const p = photoSnap.data()!;
          const expiresAtMs =
            typeof p.expiresAt?.toMillis === 'function' ? p.expiresAt.toMillis() : 0;
          if (p.status === 'active' && expiresAtMs > Date.now()) {
            return sendJson(res, 409, { error: SLOT_TAKEN_MESSAGE, slotId, activePhotoId });
          }
        }
      }
    }

    const isSelfDeclared = authResult.caller.verificationLevel === 'self_declared';
    const dailyLimit = bypass ? 50 : isSelfDeclared ? 3 : DAILY_UPLOAD_LIMIT;
    const allowed = await assertRateLimit(
      `upload_day_${dateKey}`,
      authResult.caller.uid,
      dailyLimit,
      86400,
    );
    if (!allowed) {
      return sendJson(res, 429, {
        error: 'Daily photo upload limit reached (5 photos per day). Try again tomorrow.',
      });
    }

    const config = getCloudinaryConfig();
    const folder = `pu-mess/${hostelId}/${dateKey}`;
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
      slotId,
      date: dateKey,
      hostelId,
      mealType,
      ...(uploadPreset ? { uploadPreset } : {}),
    });
  } catch (err) {
    console.error('[api/sign-upload]', err);
    return sendJson(res, 500, {
      error: 'Could not authorize photo upload. Please try again later.',
    });
  }
}
