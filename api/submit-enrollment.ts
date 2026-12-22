import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from './_lib/firebaseAdmin.js';
import {
  assertRateLimit,
  hasProfanity,
  parseBody,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/auth.js';

const ENROLLMENT_UPPER_REGEX = /^26UG\d{6}$/;

function getClientIp(req: ApiRequest): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  return 'unknown';
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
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
      return sendJson(res, 401, { error: 'Missing Authorization token.' });
    }

    const auth = getAdminAuth();
    let decoded;
    try {
      decoded = await auth.verifyIdToken(rawToken);
    } catch {
      return sendJson(res, 401, { error: 'Invalid or expired session.' });
    }

    const body = parseBody<{
      fullName?: string;
      enrollmentNumber?: string;
      nickname?: string;
    }>(req);

    const fullName = String(body.fullName ?? '').trim().replace(/\s+/g, ' ');
    const enrollment = String(body.enrollmentNumber ?? '').trim().toUpperCase();
    const nickname = String(body.nickname ?? '').trim().replace(/\s+/g, ' ');

    if (fullName.length < 2 || fullName.length > 80) {
      return sendJson(res, 400, { error: 'Enter your full name (2 to 80 characters).' });
    }
    if (!ENROLLMENT_UPPER_REGEX.test(enrollment)) {
      return sendJson(res, 400, {
        error: 'Enrollment number must be 26UG followed by 6 digits (example: 26UG050693).',
      });
    }
    if (nickname.length < 3 || nickname.length > 20) {
      return sendJson(res, 400, { error: 'Nickname must be between 3 and 20 characters.' });
    }
    if (nickname.includes('@') || /\d{6,}/.test(nickname)) {
      return sendJson(res, 400, {
        error: 'Nickname cannot contain an email address or enrollment/phone number.',
      });
    }
    if (hasProfanity(nickname) || hasProfanity(fullName)) {
      return sendJson(res, 400, { error: 'Please choose a respectful name and nickname.' });
    }

    const ip = getClientIp(req);
    const [uidOk, ipOk] = await Promise.all([
      assertRateLimit('submit_enroll_uid', decoded.uid, 5, 3600),
      assertRateLimit('submit_enroll_ip', ip, 10, 3600),
    ]);
    if (!uidOk || !ipOk) {
      return sendJson(res, 429, { error: 'Too many attempts. Please wait before trying again.' });
    }

    const db = getAdminDb();
    const userRef = db.collection('users').doc(decoded.uid);
    const enrollLinkRef = db.collection('enrollmentLinks').doc(enrollment);
    const nickKey = nickname.toLowerCase();
    const nickRef = db.collection('nicknames').doc(nickKey);
    const settingsRef = db.collection('settings').doc('auth');
    const allowlistRef = db.collection('enrollmentAllowlist').doc(enrollment);

    const outcome = await db.runTransaction(async (tx) => {
      const [userSnap, linkSnap, nickSnap, settingsSnap, allowSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(enrollLinkRef),
        tx.get(nickRef),
        tx.get(settingsRef),
        tx.get(allowlistRef),
      ]);

      const userData = userSnap.exists ? userSnap.data()! : {};
      if (userData.verificationStatus === 'suspended') {
        return { ok: false as const, status: 403, error: 'Your account is suspended.' };
      }
      if (typeof userData.enrollmentNumber === 'string' && userData.enrollmentNumber.length > 0) {
        return {
          ok: false as const,
          status: 409,
          error: 'Enrollment number is already submitted. Contact an admin to change it.',
        };
      }

      if (linkSnap.exists && linkSnap.data()?.uid !== decoded.uid) {
        // Record suspicious duplicate attempt for admin review (without exposing owner UID to caller)
        tx.set(db.collection('adminAlerts').doc(`dup_enroll_${enrollment}_${Date.now()}`), {
          type: 'duplicate_enrollment_attempt',
          enrollmentNumber: enrollment,
          attemptedByUid: decoded.uid,
          existingOwnerUid: String(linkSnap.data()?.uid ?? ''),
          status: 'open',
          createdAt: FieldValue.serverTimestamp(),
        });
        return {
          ok: false as const,
          status: 409,
          error:
            'Unable to link this enrollment number. Please double-check it or contact an administrator.',
        };
      }

      if (nickSnap.exists && nickSnap.data()?.uid !== decoded.uid) {
        return {
          ok: false as const,
          status: 409,
          error: 'That nickname is already taken. Try a slightly different one.',
        };
      }

      const mode = String(settingsSnap.data()?.firstYearApprovalMode ?? 'allowlist_or_manual');
      let verificationStatus: 'verified' | 'pending' = 'pending';
      let verificationLevel: string | null = null;

      if (mode === 'auto_approve') {
        verificationStatus = 'verified';
        verificationLevel = 'self_declared';
      } else if (mode === 'allowlist_or_manual' && allowSnap.exists) {
        verificationStatus = 'verified';
        verificationLevel = 'allowlist_verified';
      }

      tx.set(enrollLinkRef, {
        enrollmentNumber: enrollment,
        uid: decoded.uid,
        createdAt: FieldValue.serverTimestamp(),
      });
      tx.set(nickRef, {
        nickname,
        uid: decoded.uid,
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.set(
        userRef,
        {
          uid: decoded.uid,
          fullName,
          nickname,
          enrollmentNumber: enrollment,
          accountType: 'first_year',
          authProvider: 'google.com',
          verificationStatus,
          verificationLevel,
          enrollmentSubmittedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );

      return { ok: true as const, verificationStatus, verificationLevel, mode };
    });

    if (!outcome.ok) {
      return sendJson(res, outcome.status, { error: outcome.error });
    }

    const userRecord = await auth.getUser(decoded.uid);
    const existingClaims = (userRecord.customClaims ?? {}) as Record<string, unknown>;
    await auth.setCustomUserClaims(decoded.uid, {
      ...existingClaims,
      accountType: 'first_year',
      verificationStatus: outcome.verificationStatus,
      ...(outcome.verificationLevel ? { verificationLevel: outcome.verificationLevel } : {}),
    });

    return sendJson(res, 200, {
      verificationStatus: outcome.verificationStatus,
      verificationLevel: outcome.verificationLevel,
      nickname,
      fullName,
    });
  } catch (err) {
    console.error('[api/submit-enrollment]', err);
    return sendJson(res, 500, { error: 'Could not submit enrollment details.' });
  }
}
