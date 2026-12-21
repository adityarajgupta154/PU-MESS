import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db, ENFORCE_APP_CHECK, FUNCTIONS_REGION } from '../lib/firebaseAdmin';

/** Configurable hostel-change cooldown in days (default 30 per PRD §4.2). */
export function getCooldownDays(): number {
  const parsed = Number(process.env.HOSTEL_CHANGE_COOLDOWN_DAYS ?? '30');
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 30;
}

export function evaluateHostelCooldown(
  hostelChangedAtMs: number | null,
  cooldownDays: number,
  nowMs = Date.now(),
): { allowed: boolean; nextEligibleMs: number | null } {
  if (!hostelChangedAtMs) {
    return { allowed: true, nextEligibleMs: null };
  }
  const nextEligibleMs = hostelChangedAtMs + cooldownDays * 24 * 60 * 60 * 1000;
  return {
    allowed: nowMs >= nextEligibleMs,
    nextEligibleMs: nowMs >= nextEligibleMs ? null : nextEligibleMs,
  };
}

interface SetUserHostelInput {
  hostelCategory?: string;
  hostelId?: string;
}

/**
 * Callable: Assigns or changes a student's hostel with server-side validation:
 * - User must be authenticated and verified (not pending/suspended).
 * - Hostel must exist in Firestore `hostels/{hostelId}`, be active, and match `hostelCategory`.
 * - Subsequent hostel changes are restricted to once every 30 days (configurable).
 *   Super Admins may override for genuine room transfers.
 */
export const setUserHostel = onCall<SetUserHostelInput>(
  {
    region: FUNCTIONS_REGION,
    enforceAppCheck: ENFORCE_APP_CHECK,
  },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError('unauthenticated', 'Please sign in first.');
    }

    const token = request.auth?.token as {
      role?: string;
      accountType?: string;
      verificationStatus?: string;
      email_verified?: boolean;
      email?: string;
    };

    if (token.verificationStatus === 'suspended') {
      throw new HttpsError('permission-denied', 'Your account is suspended.');
    }

    const isVerifiedParul =
      token.email_verified === true &&
      typeof token.email === 'string' &&
      token.email.toLowerCase().endsWith('@paruluniversity.ac.in');
    const isVerifiedFirstYear =
      token.accountType === 'first_year' && token.verificationStatus === 'verified';

    if (!isVerifiedParul && !isVerifiedFirstYear) {
      throw new HttpsError(
        'permission-denied',
        'Verify your account before selecting a hostel.',
      );
    }

    const hostelCategory = request.data?.hostelCategory;
    const hostelId = request.data?.hostelId;
    if (
      (hostelCategory !== 'boys' && hostelCategory !== 'girls') ||
      typeof hostelId !== 'string' ||
      !/^[a-z0-9-]+$/.test(hostelId)
    ) {
      throw new HttpsError('invalid-argument', 'Select a valid hostel category and hostel.');
    }

    const userRef = db.collection('users').doc(uid);
    const hostelRef = db.collection('hostels').doc(hostelId);
    const cooldownDays = getCooldownDays();
    const isSuperAdmin = token.role === 'super_admin';

    return db.runTransaction(async (tx) => {
      const [userSnap, hostelSnap] = await Promise.all([tx.get(userRef), tx.get(hostelRef)]);

      if (!userSnap.exists) {
        throw new HttpsError('not-found', 'User profile not found. Please sign in again.');
      }
      if (!hostelSnap.exists) {
        throw new HttpsError(
          'not-found',
          'Selected hostel was not found. Ask an admin to run the hostel seed.',
        );
      }

      const hostel = hostelSnap.data()!;
      if (hostel.active === false) {
        throw new HttpsError('failed-precondition', 'This hostel is currently unavailable.');
      }
      if (hostel.category !== hostelCategory) {
        throw new HttpsError(
          'failed-precondition',
          'Selected hostel does not belong to the chosen category.',
        );
      }

      const user = userSnap.data()!;
      if (user.hostelId === hostelId && user.hostelCategory === hostelCategory) {
        return {
          hostelCategory,
          hostelId,
          hostelChangedAt: user.hostelChangedAt instanceof Timestamp
            ? user.hostelChangedAt.toMillis()
            : null,
        };
      }

      const changedAtMs =
        user.hostelChangedAt instanceof Timestamp ? user.hostelChangedAt.toMillis() : null;

      // First-time hostel selection has no wait. Subsequent changes enforce cooldown.
      if (user.hostelId && !isSuperAdmin) {
        const { allowed, nextEligibleMs } = evaluateHostelCooldown(changedAtMs, cooldownDays);
        if (!allowed && nextEligibleMs) {
          const nextDateStr = new Intl.DateTimeFormat('en-IN', {
            timeZone: 'Asia/Kolkata',
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          }).format(new Date(nextEligibleMs));
          throw new HttpsError(
            'failed-precondition',
            `You can change your hostel once every ${cooldownDays} days. Next change available on ${nextDateStr}.`,
          );
        }
      }

      const nowTs = Timestamp.now();
      tx.update(userRef, {
        hostelCategory,
        hostelId,
        hostelChangedAt: nowTs,
        updatedAt: FieldValue.serverTimestamp(),
      });

      return {
        hostelCategory,
        hostelId,
        hostelChangedAt: nowTs.toMillis(),
      };
    });
  },
);
