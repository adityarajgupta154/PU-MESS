import { createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from './_lib/firebaseAdmin.js';
import {
  assertRateLimit,
  enforceAllowedOrigin,
  getTrustedClientIp,
  parseBody,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/auth.js';
import { deleteCloudinaryResources, getCloudinaryConfig } from './_lib/cloudinary.js';

const VALID_ROLES = new Set(['student', 'moderator', 'hostel_admin', 'super_admin']);

/**
 * Server-authoritative auth sync & self-service account lifecycle endpoint.
 * - Default action: syncs trust level (NEVER trusts Firestore users/{uid}.role!).
 * - action: 'delete_account': complete self-service deletion across all collections + Cloudinary.
 * - action: 'log_admin_login_failure': PII-free audit entry for failed admin login attempts.
 */
export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (!enforceAllowedOrigin(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const body = parseBody<{ action?: string }>(req);
    const action = typeof body.action === 'string' ? body.action : 'sync';
    const ip = getTrustedClientIp(req);

    // Unauthenticated PII-free logging of failed admin login attempts (strictly rate-limited)
    if (action === 'log_admin_login_failure') {
      const allowed = await assertRateLimit('admin_fail_log_ip', ip, 20, 3600);
      if (!allowed) {
        return sendJson(res, 429, { error: 'Too many requests.' });
      }
      const salt = process.env.RATE_LIMIT_SALT || 'pu-mess-default-salt-change-me';
      const ipHash = createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 16);
      await getAdminDb().collection('auditLogs').add({
        actorUid: 'anonymous',
        actorRole: 'unknown',
        action: 'admin_login_failed',
        targetType: 'auth',
        targetId: 'admin_login',
        summary: `Failed admin login attempt (ipHash=${ipHash}).`,
        timestamp: FieldValue.serverTimestamp(),
      });
      return sendJson(res, 200, { ok: true });
    }

    const authHeader = req.headers.authorization;
    const rawToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
    if (!rawToken) {
      return sendJson(res, 401, { error: 'Missing Authorization token.' });
    }

    const auth = getAdminAuth();
    let decoded;
    try {
      decoded = await auth.verifyIdToken(rawToken);
    } catch {
      return sendJson(res, 401, { error: 'Invalid or expired session.' });
    }

    const db = getAdminDb();

    // Self-service complete account deletion (PRD §9.9 / DPDP)
    if (action === 'delete_account') {
      const ok = await assertRateLimit('delete_account_uid', decoded.uid, 3, 3600);
      if (!ok) {
        return sendJson(res, 429, { error: 'Too many requests. Please wait and try again.' });
      }

      const uid = decoded.uid;
      const userRef = db.collection('users').doc(uid);
      const [
        userSnap,
        photoCommentsSnap,
        foodReviewsSnap,
        imageVotesSnap,
        photoVotesSnap,
        reviewVotesSnap,
        foodImagesSnap,
      ] = await Promise.all([
        userRef.get(),
        db.collection('photoComments').where('uid', '==', uid).get(),
        db.collection('foodReviews').where('uid', '==', uid).get(),
        db.collection('imageVotes').where('uid', '==', uid).get(),
        db.collection('photoVotes').where('uid', '==', uid).get(),
        db.collection('reviewVotes').where('uid', '==', uid).get(),
        db.collection('foodImages').where('uploadedBy', '==', uid).get(),
      ]);

      // Delete uploaded food photos from Cloudinary & reopen slots
      const publicIds: string[] = [];
      for (const pDoc of foodImagesSnap.docs) {
        const pd = pDoc.data();
        if (typeof pd.cloudinaryPublicId === 'string' && pd.cloudinaryPublicId) {
          publicIds.push(pd.cloudinaryPublicId);
        }
      }
      if (publicIds.length > 0) {
        try {
          const cfg = getCloudinaryConfig();
          for (let i = 0; i < publicIds.length; i += 50) {
            await deleteCloudinaryResources(cfg, publicIds.slice(i, i + 50));
          }
        } catch (err) {
          console.error('[delete_account] Cloudinary cleanup error:', err instanceof Error ? err.name : 'unknown');
        }
      }

      const batch = db.batch();
      const userData = userSnap.exists ? userSnap.data()! : {};
      const enrollment = typeof userData.enrollmentNumber === 'string' ? userData.enrollmentNumber : '';
      const nickname = typeof userData.nickname === 'string' ? userData.nickname.toLowerCase() : '';

      if (enrollment) {
        batch.delete(db.collection('enrollmentLinks').doc(enrollment));
      }
      if (nickname) {
        batch.delete(db.collection('nicknames').doc(nickname));
      }

      for (const docSnap of photoCommentsSnap.docs) {
        batch.update(docSnap.ref, {
          uid: 'deleted_user',
          authorNickname: 'Former student',
          authorVerified: false,
          isUploaderReview: false,
          photoThumbnailUrl: null,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      for (const docSnap of foodReviewsSnap.docs) {
        batch.update(docSnap.ref, {
          uid: 'deleted_user',
          authorNickname: 'Former student',
          authorVerified: false,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      for (const docSnap of imageVotesSnap.docs) batch.delete(docSnap.ref);
      for (const docSnap of photoVotesSnap.docs) batch.delete(docSnap.ref);
      for (const docSnap of reviewVotesSnap.docs) batch.delete(docSnap.ref);

      for (const pDoc of foodImagesSnap.docs) {
        const pd = pDoc.data();
        const slotId = String(pd.slotId ?? pd.menuId ?? '');
        batch.delete(pDoc.ref);
        if (slotId) {
          batch.set(
            db.collection('photoSlots').doc(slotId),
            { activePhotoId: null, status: 'open', updatedAt: FieldValue.serverTimestamp() },
            { merge: true },
          );
          batch.set(
            db.collection('dailyMenus').doc(slotId),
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
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true },
          );
        }
      }

      batch.delete(userRef);
      batch.set(db.collection('auditLogs').doc(), {
        actorUid: 'self_service',
        actorRole: 'student',
        action: 'account_deleted',
        targetType: 'user',
        targetId: uid,
        summary: `Deleted account; anonymized ${photoCommentsSnap.size + foodReviewsSnap.size} comments/reviews, removed ${imageVotesSnap.size + photoVotesSnap.size + reviewVotesSnap.size} votes and ${foodImagesSnap.size} photos.`,
        timestamp: FieldValue.serverTimestamp(),
      });

      await batch.commit();
      await auth.deleteUser(uid);
      return sendJson(res, 200, { deleted: true });
    }

    // Standard auth sync — rate-limited per UID and per IP
    const [uidOk, ipOk] = await Promise.all([
      assertRateLimit('auth_sync_uid', decoded.uid, 30, 3600),
      assertRateLimit('auth_sync_ip', ip, 60, 3600),
    ]);
    if (!uidOk || !ipOk) {
      return sendJson(res, 429, { error: 'Too many requests. Please wait a moment.' });
    }

    const userRecord = await auth.getUser(decoded.uid);
    const email = (userRecord.email ?? '').trim().toLowerCase();
    const providerId =
      userRecord.providerData?.[0]?.providerId ??
      (decoded.firebase?.sign_in_provider as string | undefined) ??
      'password';
    const isParulDomainVerified =
      email.endsWith('@paruluniversity.ac.in') && Boolean(userRecord.emailVerified);
    const isLegacyEnroll = email.endsWith('@enroll.pumess.internal');

    const userRef = db.collection('users').doc(decoded.uid);
    const snap = await userRef.get();
    const existing = snap.exists ? snap.data()! : {};
    const existingClaims = (userRecord.customClaims ?? {}) as Record<string, unknown>;

    // CRITICAL FIX (3.2): Trust role EXCLUSIVELY from Firebase Auth custom claims,
    // NEVER from Firestore users/{uid}.role!
    const rawClaimRole = typeof existingClaims.role === 'string' ? existingClaims.role : 'student';
    const role = VALID_ROLES.has(rawClaimRole) ? rawClaimRole : 'student';

    if (
      existing.verificationStatus === 'suspended' ||
      existingClaims.verificationStatus === 'suspended'
    ) {
      return sendJson(res, 200, {
        uid: decoded.uid,
        verificationStatus: 'suspended',
        verificationLevel: existing.verificationLevel ?? null,
        accountType: existing.accountType ?? 'first_year',
        role,
        needsCompleteProfile: false,
      });
    }

    let accountType: 'email' | 'first_year';
    let verificationStatus: 'verified' | 'pending' | 'incomplete';
    let verificationLevel: string | null =
      typeof existing.verificationLevel === 'string' ? existing.verificationLevel : null;

    if (isParulDomainVerified) {
      accountType = 'email';
      verificationStatus = 'verified';
      verificationLevel = 'domain_verified';
    } else if (isLegacyEnroll) {
      accountType = 'first_year';
      verificationStatus = existing.verificationStatus === 'verified' ? 'verified' : 'pending';
    } else {
      accountType = 'first_year';
      if (existing.enrollmentNumber) {
        verificationStatus = existing.verificationStatus === 'verified' ? 'verified' : 'pending';
      } else {
        verificationStatus = 'incomplete';
      }
    }

    const fullName =
      typeof existing.fullName === 'string' && existing.fullName.trim()
        ? existing.fullName
        : userRecord.displayName ?? '';
    const nickname =
      typeof existing.nickname === 'string' && existing.nickname.trim() ? existing.nickname : '';

    const updates: Record<string, unknown> = {
      uid: decoded.uid,
      email,
      authProvider: providerId,
      accountType,
      verificationStatus,
      verificationLevel,
      role,
      ...(fullName ? { fullName } : {}),
      ...(nickname ? { nickname } : {}),
      ...(isLegacyEnroll ? { needsGoogleMigration: true } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (!snap.exists) {
      updates.createdAt = FieldValue.serverTimestamp();
      if (!nickname) {
        updates.nickname = `Hosteler${Math.floor(1000 + Math.random() * 9000)}`;
      }
    }

    await userRef.set(updates, { merge: true });
    await auth.setCustomUserClaims(decoded.uid, {
      ...existingClaims,
      role,
      accountType,
      verificationStatus,
      ...(verificationLevel ? { verificationLevel } : {}),
    });

    return sendJson(res, 200, {
      uid: decoded.uid,
      nickname: String(updates.nickname ?? nickname ?? 'Student'),
      fullName,
      accountType,
      verificationStatus,
      verificationLevel,
      hostelCategory:
        existing.hostelCategory === 'boys' || existing.hostelCategory === 'girls'
          ? existing.hostelCategory
          : null,
      hostelId: typeof existing.hostelId === 'string' ? existing.hostelId : null,
      needsCompleteProfile: accountType === 'first_year' && verificationStatus === 'incomplete',
      needsGoogleMigration: Boolean(isLegacyEnroll),
      role,
    });
  } catch (err) {
    console.error('[api/auth-sync]', err);
    return sendJson(res, 500, { error: 'Could not sync account status.' });
  }
}
