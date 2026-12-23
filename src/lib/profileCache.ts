import type { SafeUserProfile } from '@/types/domain';

const PROFILE_KEY = 'pu_mess_profile_v1';

/**
 * Last known profile on this device. It only lets the app draw a returning student's screens at
 * once. Firestore rules and the API check every request, whatever is stored here.
 */
export function readCachedProfile(): SafeUserProfile | null {
  try {
    const parsed = JSON.parse(
      window.localStorage.getItem(PROFILE_KEY) ?? 'null',
    ) as SafeUserProfile | null;
    return parsed?.uid && parsed.verificationStatus === 'verified' && parsed.hostelId
      ? parsed
      : null;
  } catch {
    return null;
  }
}

export function hasCachedProfile(): boolean {
  return readCachedProfile() !== null;
}

export function writeCachedProfile(profile: SafeUserProfile | null) {
  try {
    if (profile?.verificationStatus === 'verified' && profile.hostelId) {
      // The full name is private and no screen needs it before the server answers.
      window.localStorage.setItem(PROFILE_KEY, JSON.stringify({ ...profile, fullName: '' }));
    } else {
      window.localStorage.removeItem(PROFILE_KEY);
    }
  } catch {
    // Storage can be blocked. The app then waits for the server as before.
  }
}
