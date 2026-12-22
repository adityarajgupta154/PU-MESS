import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { beforeUserCreated, beforeUserSignedIn } from 'firebase-functions/v2/identity';
import { adminAuth, db, ENFORCE_APP_CHECK, FUNCTIONS_REGION } from '../lib/firebaseAdmin';
import { assertRateLimit, extractClientIp } from '../lib/rateLimit';
import {
  enrollmentToInternalEmail,
  generateDefaultNickname,
  isParulEmail,
  isValidEnrollment,
  isValidPassword,
  normalizeEmail,
  normalizeEnrollment,
  RATE_LIMIT_SALT,
  validateNickname,
} from '../lib/validators';

const isEmulator = process.env.FUNCTIONS_EMULATOR === 'true';

/**
 * Generic message returned for all enrollment registration failures so callers
 * can never enumerate whether an enrollment number exists or is already claimed.
 */
export const GENERIC_ENROLLMENT_ERROR =
  'Unable to complete enrollment registration with those details. Please check your details, sign in if you already registered, or contact support.';

/**
 * Blocking function (Identity Platform required in prod):
 * Rejects ALL client-initiated sign-ups whose email does not end with @paruluniversity.ac.in,
 * except an exact email configured via ADMIN_EMAILS (never auto-grants admin role).
 * Also blocks attackers from directly registering synthetic @enroll.pumess.internal accounts.
 */
function isAllowlistedAdminEmail(email: string | undefined): boolean {
  if (!email) return false;
  const allowlist = (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return allowlist.includes(email.trim().toLowerCase());
}

export const enforceParulEmailOnSignUp = beforeUserCreated(
  {
    region: FUNCTIONS_REGION,
    ...(isEmulator ? {} : { secrets: [RATE_LIMIT_SALT] }),
  },
  async (event) => {
    const email = (event.data?.email ?? '').trim().toLowerCase();
    // Always block direct self-registration of legacy synthetic enrollment emails
    if (email.endsWith('@enroll.pumess.internal')) {
      throw new HttpsError(
        'permission-denied',
        'Use Google Sign-In instead of enrollment-number passwords.',
      );
    }

    const isParul = isParulEmail(email);
    const isAdminAllowlisted = isAllowlistedAdminEmail(email);
    const isGoogleSignIn = event.credential?.providerId === 'google.com';

    // Password sign-up still requires @paruluniversity.ac.in (or ADMIN_EMAILS).
    // Google sign-up with another domain is allowed as an unverified first_year ("incomplete") with NO posting rights.
    if (!isParul && !isAdminAllowlisted && !isGoogleSignIn) {
      throw new HttpsError(
        'permission-denied',
        'Use Google Sign-In or your @paruluniversity.ac.in email address.',
      );
    }

    const ip = event.ipAddress || 'unknown';
    await assertRateLimit({
      scope: 'signup_email_ip',
      identifier: ip,
      maxAttempts: 10,
      windowSeconds: 900,
      salt: process.env.RATE_LIMIT_SALT,
    });

    const isVerifiedParulGoogle = isParul && isGoogleSignIn && event.data?.emailVerified === true;

    // Security: NEVER auto-grant super_admin during sign-up. Claim is set only by make-super-admin script.
    return {
      customClaims: {
        role: 'student',
        accountType: isParul ? 'email' : 'first_year',
        verificationStatus: isVerifiedParulGoogle ? 'verified' : isParul ? 'pending' : 'incomplete',
        ...(isVerifiedParulGoogle ? { verificationLevel: 'domain_verified' } : {}),
      },
    };
  },
);

/**
 * Blocking function (Identity Platform required in prod):
 * Blocks suspended accounts and throttles abusive sign-in floods per IP hash.
 */
export const guardSignIn = beforeUserSignedIn(
  {
    region: FUNCTIONS_REGION,
    ...(isEmulator ? {} : { secrets: [RATE_LIMIT_SALT] }),
  },
  async (event) => {
    const claims = event.data?.customClaims as { verificationStatus?: string } | undefined;
    if (claims?.verificationStatus === 'suspended') {
      throw new HttpsError(
        'permission-denied',
        'This account has been suspended. Contact moderation support if you believe this is a mistake.',
      );
    }

    const ip = event.ipAddress || 'unknown';
    await assertRateLimit({
      scope: 'signin_ip',
      identifier: ip,
      maxAttempts: 30,
      windowSeconds: 900,
      salt: process.env.RATE_LIMIT_SALT,
    });
  },
);

interface RegisterFirstYearInput {
  enrollmentNumber?: string;
  password?: string;
  nickname?: string;
}

/**
 * Callable: First-year enrollment registration (`26UG` + 6 digits).
 * - Rate-limited by IP hash (5/hour) and enrollment hash (3/hour) to prevent enumeration.
 * - App Check enforced outside the local emulator.
 * - Atomic claim-once lock inside a Firestore transaction prevents double-claiming.
 * - Returns only generic error messages for invalid/already-claimed enrollments.
 */
export const registerFirstYear = onCall<RegisterFirstYearInput>(
  {
    region: FUNCTIONS_REGION,
    enforceAppCheck: ENFORCE_APP_CHECK,
    ...(isEmulator ? {} : { secrets: [RATE_LIMIT_SALT] }),
  },
  async (request) => {
    const ip = extractClientIp(request.rawRequest?.headers, request.rawRequest?.ip);
    await assertRateLimit({
      scope: 'signup_enroll_ip',
      identifier: ip,
      maxAttempts: 5,
      windowSeconds: 3600,
      salt: process.env.RATE_LIMIT_SALT,
    });

    const rawEnrollment = request.data?.enrollmentNumber ?? '';
    const password = request.data?.password;
    const rawNickname = request.data?.nickname;

    if (!isValidEnrollment(rawEnrollment) || !isValidPassword(password)) {
      throw new HttpsError('invalid-argument', GENERIC_ENROLLMENT_ERROR);
    }

    const enrollment = normalizeEnrollment(rawEnrollment);
    await assertRateLimit({
      scope: 'signup_enroll_num',
      identifier: enrollment,
      maxAttempts: 3,
      windowSeconds: 3600,
      salt: process.env.RATE_LIMIT_SALT,
    });

    let nickname = generateDefaultNickname(enrollment);
    if (typeof rawNickname === 'string' && rawNickname.trim().length > 0) {
      const check = validateNickname(rawNickname);
      if (!check.ok) {
        throw new HttpsError('invalid-argument', check.reason);
      }
      nickname = check.nickname;
    }

    const allowlistRef = db.collection('enrollmentAllowlist').doc(enrollment);
    const lockRef = db.collection('enrollmentRegistrations').doc(enrollment);

    // Step 1: Atomically check allowlist & claim-once lock inside a transaction.
    let isAllowlisted = false;
    await db.runTransaction(async (tx) => {
      const [allowSnap, lockSnap] = await Promise.all([tx.get(allowlistRef), tx.get(lockRef)]);

      if (lockSnap.exists) {
        const lockData = lockSnap.data() as { status?: string; createdAt?: Timestamp };
        const isStaleClaim =
          lockData.status === 'claiming' &&
          lockData.createdAt instanceof Timestamp &&
          Date.now() - lockData.createdAt.toMillis() > 120_000;
        if (!isStaleClaim) {
          throw new HttpsError('failed-precondition', GENERIC_ENROLLMENT_ERROR);
        }
      }

      if (allowSnap.exists) {
        const allowData = allowSnap.data() as { claimedBy?: string; active?: boolean };
        if (allowData.claimedBy) {
          throw new HttpsError('failed-precondition', GENERIC_ENROLLMENT_ERROR);
        }
        isAllowlisted = allowData.active !== false;
      }

      tx.set(lockRef, {
        status: 'claiming',
        allowlisted: isAllowlisted,
        createdAt: Timestamp.now(),
      });
    });

    const internalEmail = enrollmentToInternalEmail(enrollment);
    const verificationStatus: 'verified' | 'pending' = isAllowlisted ? 'verified' : 'pending';
    let createdUid: string | null = null;

    try {
      // Step 2: Create Firebase Auth user (Admin SDK bypasses beforeUserCreated).
      const userRecord = await adminAuth.createUser({
        email: internalEmail,
        password,
        emailVerified: false,
        disabled: false,
      });
      createdUid = userRecord.uid;

      // Step 3: Set authoritative custom claims.
      await adminAuth.setCustomUserClaims(createdUid, {
        role: 'student',
        accountType: 'first_year',
        verificationStatus,
      });

      // Step 4: Persist user profile & finalize atomic claim.
      const batch = db.batch();
      batch.set(db.collection('users').doc(createdUid), {
        uid: createdUid,
        nickname,
        email: internalEmail, // private — never readable by other users
        enrollmentNumber: enrollment, // private — never readable by other users
        accountType: 'first_year',
        verificationStatus,
        hostelCategory: null,
        hostelId: null,
        hostelChangedAt: null,
        role: 'student',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      batch.update(lockRef, {
        uid: createdUid,
        status: verificationStatus,
        claimedAt: FieldValue.serverTimestamp(),
      });

      if (isAllowlisted) {
        batch.update(allowlistRef, {
          claimedBy: createdUid,
          claimedAt: FieldValue.serverTimestamp(),
        });
      }

      await batch.commit();

      // Step 5: Issue custom token so client signs in cleanly without extra password round-trip.
      const customToken = await adminAuth.createCustomToken(createdUid, {
        role: 'student',
        accountType: 'first_year',
        verificationStatus,
      });

      return { customToken, verificationStatus };
    } catch (error) {
      // Roll back the lock doc if user creation failed before completing registration.
      if (!createdUid) {
        await lockRef.delete().catch(() => undefined);
      } else {
        await adminAuth.deleteUser(createdUid).catch(() => undefined);
        await lockRef.delete().catch(() => undefined);
      }

      const code = (error as { code?: string })?.code;
      if (code === 'auth/email-already-exists') {
        throw new HttpsError('failed-precondition', GENERIC_ENROLLMENT_ERROR);
      }
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError('internal', GENERIC_ENROLLMENT_ERROR);
    }
  },
);

/**
 * Callable: Creates users/{uid} server-side for @paruluniversity.ac.in accounts
 * so clients can never forge role, accountType, or verificationStatus.
 */
export const ensureUserProfile = onCall<{ nickname?: string }>(
  {
    region: FUNCTIONS_REGION,
    enforceAppCheck: ENFORCE_APP_CHECK,
  },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError('unauthenticated', 'Please sign in first.');
    }

    const userRef = db.collection('users').doc(uid);
    const existing = await userRef.get();
    if (existing.exists) {
      const data = existing.data()!;
      const changedAt = data.hostelChangedAt;
      const hostelChangedAtMs =
        changedAt instanceof Timestamp ? changedAt.toMillis() : null;
      return {
        uid,
        nickname: data.nickname as string,
        accountType: data.accountType as string,
        verificationStatus: data.verificationStatus as string,
        hostelCategory: (data.hostelCategory as string | null) ?? null,
        hostelId: (data.hostelId as string | null) ?? null,
        hostelChangedAt: hostelChangedAtMs,
        role: (data.role as string) ?? 'student',
      };
    }

    const userRecord = await adminAuth.getUser(uid);
    const email = normalizeEmail(userRecord.email ?? '');
    if (!isParulEmail(email)) {
      throw new HttpsError(
        'permission-denied',
        'Account email is not a valid @paruluniversity.ac.in address.',
      );
    }

    let nickname = generateDefaultNickname(uid);
    if (typeof request.data?.nickname === 'string' && request.data.nickname.trim().length > 0) {
      const check = validateNickname(request.data.nickname);
      if (!check.ok) {
        throw new HttpsError('invalid-argument', check.reason);
      }
      nickname = check.nickname;
    }

    const verificationStatus: 'verified' | 'pending' = userRecord.emailVerified
      ? 'verified'
      : 'pending';

    await adminAuth.setCustomUserClaims(uid, {
      ...(userRecord.customClaims ?? {}),
      role: (userRecord.customClaims?.role as string | undefined) ?? 'student',
      accountType: 'email',
      verificationStatus,
    });

    await userRef.set({
      uid,
      nickname,
      email, // private — never readable by other users
      enrollmentNumber: null,
      accountType: 'email',
      verificationStatus,
      hostelCategory: null,
      hostelId: null,
      hostelChangedAt: null,
      role: 'student',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      uid,
      nickname,
      accountType: 'email',
      verificationStatus,
      hostelCategory: null,
      hostelId: null,
      hostelChangedAt: null,
      role: 'student',
    };
  },
);

/**
 * Callable: Re-checks authoritative Firebase Auth verification status on the server
 * and updates users/{uid} + custom claims. Never trusts client assertions.
 */
export const syncVerificationStatus = onCall(
  {
    region: FUNCTIONS_REGION,
    enforceAppCheck: ENFORCE_APP_CHECK,
  },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError('unauthenticated', 'Please sign in first.');
    }

    const userRef = db.collection('users').doc(uid);
    const [userRecord, snap] = await Promise.all([adminAuth.getUser(uid), userRef.get()]);

    if (!snap.exists) {
      throw new HttpsError('not-found', 'Profile not found. Please sign in again.');
    }

    const profile = snap.data()!;
    if (profile.verificationStatus === 'suspended') {
      return {
        verificationStatus: 'suspended',
        role: profile.role ?? 'student',
        accountType: profile.accountType,
      };
    }

    let nextStatus = profile.verificationStatus as 'verified' | 'pending';
    if (profile.accountType === 'email' && userRecord.emailVerified && nextStatus !== 'verified') {
      nextStatus = 'verified';
      await userRef.update({
        verificationStatus: 'verified',
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    const currentClaims = (userRecord.customClaims ?? {}) as Record<string, unknown>;
    if (currentClaims.verificationStatus !== nextStatus) {
      await adminAuth.setCustomUserClaims(uid, {
        ...currentClaims,
        role: currentClaims.role ?? profile.role ?? 'student',
        accountType: profile.accountType,
        verificationStatus: nextStatus,
      });
    }

    return {
      verificationStatus: nextStatus,
      role: (profile.role as string) ?? 'student',
      accountType: profile.accountType as string,
    };
  },
);
