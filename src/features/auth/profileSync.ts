import type { User } from 'firebase/auth';
import { callFreeApi } from '@/lib/apiClient';
import { readCachedProfile } from '@/lib/profileCache';
import type { SafeUserProfile } from '@/types/domain';
import { isParulEmail } from './validators';

type AuthSyncResponse = Omit<SafeUserProfile, 'hostelChangedAt'>;

/**
 * Firestore rules read the role and status from the ID token. Ask for a new token only when the
 * current one is out of date: it costs a round trip and makes Firestore reconnect.
 */
async function refreshTokenIfOutdated(user: User, synced: AuthSyncResponse) {
  const { claims } = await user.getIdTokenResult();
  const isCurrent =
    synced.role === 'student' &&
    claims.role === synced.role &&
    claims.accountType === synced.accountType &&
    claims.verificationStatus === synced.verificationStatus &&
    claims.email_verified === user.emailVerified;
  if (!isCurrent) await user.getIdToken(true);
}

/** Loads the profile from the server. Never throws: the last fallback has the least access. */
export async function fetchServerProfile(user: User, nickname?: string): Promise<SafeUserProfile> {
  // 1. Server-authoritative trust-level sync (works on free Vercel stack)
  try {
    const synced = await callFreeApi<AuthSyncResponse>('/api/auth-sync', {});
    await refreshTokenIfOutdated(user, synced);
    return {
      uid: user.uid,
      nickname: synced.nickname || nickname?.trim() || 'Student',
      fullName: synced.fullName || user.displayName || '',
      accountType: synced.accountType,
      verificationStatus: synced.verificationStatus,
      verificationLevel: synced.verificationLevel,
      hostelCategory: synced.hostelCategory ?? null,
      hostelId: synced.hostelId ?? null,
      // The live listener on the student's own document fills this in.
      hostelChangedAt: null,
      needsGoogleMigration: synced.needsGoogleMigration,
      role: synced.role,
    };
  } catch {
    // Offline, or plain local Vite without /api/*
  }

  // 2. The student's own Firestore document
  try {
    const { fetchProfileDoc } = await import('./profileDoc');
    const loaded = await fetchProfileDoc(user);
    if (loaded) return loaded;
  } catch {
    // Continue below
  }

  // 3. Offline: keep what this device already shows for the same student.
  const cached = readCachedProfile();
  if (cached?.uid === user.uid) return cached;

  const isParul = isParulEmail(user.email ?? '');
  const isVerifiedParul = user.emailVerified && isParul;
  return {
    uid: user.uid,
    nickname: nickname?.trim() || 'Student',
    fullName: user.displayName ?? '',
    accountType: isParul ? 'email' : 'first_year',
    verificationStatus: isVerifiedParul ? 'verified' : isParul ? 'pending' : 'incomplete',
    verificationLevel: isVerifiedParul ? 'domain_verified' : null,
    hostelCategory: null,
    hostelId: null,
    hostelChangedAt: null,
    role: 'student',
  };
}
