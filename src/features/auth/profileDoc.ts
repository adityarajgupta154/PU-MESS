import type { User } from 'firebase/auth';
import { Timestamp, doc, getDoc, onSnapshot, type DocumentData } from 'firebase/firestore';
import { db } from '@/lib/firestore';
import type { SafeUserProfile, VerificationLevel } from '@/types/domain';
import { isParulEmail } from './validators';

// Loaded on demand, so Firestore is not part of the first download for signed-out visitors.

function parseHostel(data: DocumentData) {
  return {
    hostelCategory:
      data.hostelCategory === 'boys' || data.hostelCategory === 'girls'
        ? data.hostelCategory
        : null,
    hostelId: typeof data.hostelId === 'string' ? data.hostelId : null,
    hostelChangedAt:
      data.hostelChangedAt instanceof Timestamp ? data.hostelChangedAt.toMillis() : null,
  } as const;
}

/** Fallback when /api/auth-sync cannot be reached. */
export async function fetchProfileDoc(user: User): Promise<SafeUserProfile | null> {
  const snap = await getDoc(doc(db, 'users', user.uid));
  if (!snap.exists()) return null;
  const data = snap.data();
  const isParul = isParulEmail(user.email ?? '');
  const isVerifiedParul = user.emailVerified && isParul;
  return {
    uid: user.uid,
    nickname: typeof data.nickname === 'string' ? data.nickname : 'Student',
    fullName: typeof data.fullName === 'string' ? data.fullName : (user.displayName ?? ''),
    accountType: data.accountType === 'first_year' || !isParul ? 'first_year' : 'email',
    verificationStatus:
      data.verificationStatus === 'suspended'
        ? 'suspended'
        : data.verificationStatus === 'verified' || isVerifiedParul
          ? 'verified'
          : data.enrollmentNumber
            ? 'pending'
            : 'incomplete',
    verificationLevel:
      (data.verificationLevel as VerificationLevel | null | undefined) ??
      (isVerifiedParul ? 'domain_verified' : null),
    ...parseHostel(data),
    needsGoogleMigration: Boolean(data.needsGoogleMigration),
    role:
      data.role === 'super_admin' || data.role === 'hostel_admin' || data.role === 'moderator'
        ? data.role
        : 'student',
  };
}

export type ProfileDocUpdate = Pick<
  SafeUserProfile,
  'verificationStatus' | 'verificationLevel' | 'hostelCategory' | 'hostelId' | 'hostelChangedAt'
>;

/** Live updates of the student's own document, for example when an admin approves the account. */
export function watchProfileDoc(uid: string, onUpdate: (update: ProfileDocUpdate) => void) {
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      // A copy from the local cache can be older than the profile the server just sent.
      if (!snap.exists() || snap.metadata.fromCache) return;
      const data = snap.data();
      const status = data.verificationStatus;
      onUpdate({
        verificationStatus:
          status === 'suspended' || status === 'verified' || status === 'incomplete'
            ? status
            : 'pending',
        verificationLevel: (data.verificationLevel as VerificationLevel | null | undefined) ?? null,
        ...parseHostel(data),
      });
    },
    () => undefined,
  );
}
