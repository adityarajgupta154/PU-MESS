import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from './_lib/firebaseAdmin.js';
import { sendJson, type ApiRequest, type ApiResponse } from './_lib/auth.js';

/**
 * Server-authoritative trust-level assignment invoked after Google or email sign-in.
 * - Verified @paruluniversity.ac.in Google/email => accountType: "email", verificationStatus: "verified", verificationLevel: "domain_verified"
 * - Any other Google account => accountType: "first_year", verificationStatus: "incomplete" (until enrollment submitted)
 * Never trusts client-sent verification status or roles.
 */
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

    const userRecord = await auth.getUser(decoded.uid);
    const email = (userRecord.email ?? '').trim().toLowerCase();
    const providerId =
      userRecord.providerData?.[0]?.providerId ??
      (decoded.firebase?.sign_in_provider as string | undefined) ??
      'password';
    const isParulDomainVerified =
      email.endsWith('@paruluniversity.ac.in') && Boolean(userRecord.emailVerified);
    const isLegacyEnroll = email.endsWith('@enroll.pumess.internal');

    const db = getAdminDb();
    const userRef = db.collection('users').doc(decoded.uid);
    const snap = await userRef.get();
    const existing = snap.exists ? snap.data()! : {};
    const existingClaims = (userRecord.customClaims ?? {}) as Record<string, unknown>;

    const role =
      typeof existingClaims.role === 'string'
        ? existingClaims.role
        : typeof existing.role === 'string'
          ? existing.role
          : 'student';

    if (existing.verificationStatus === 'suspended' || existingClaims.verificationStatus === 'suspended') {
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
      verificationStatus =
        existing.verificationStatus === 'verified' ? 'verified' : 'pending';
    } else {
      accountType = 'first_year';
      if (existing.enrollmentNumber) {
        verificationStatus =
          existing.verificationStatus === 'verified' ? 'verified' : 'pending';
      } else {
        verificationStatus = 'incomplete';
      }
    }

    const fullName =
      typeof existing.fullName === 'string' && existing.fullName.trim()
        ? existing.fullName
        : userRecord.displayName ?? '';
    const nickname =
      typeof existing.nickname === 'string' && existing.nickname.trim()
        ? existing.nickname
        : '';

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
