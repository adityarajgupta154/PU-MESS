export const PARUL_EMAIL_DOMAIN = '@paruluniversity.ac.in';
export const SYNTHETIC_ENROLL_DOMAIN = '@enroll.pumess.internal';
export const ENROLLMENT_REGEX = /^26ug\d{6}$/;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isParulEmail(raw: string): boolean {
  const email = normalizeEmail(raw);
  if (!email || email.length > 254 || /\s/.test(email)) return false;

  const atIndex = email.indexOf('@');
  if (atIndex <= 0 || atIndex !== email.lastIndexOf('@')) return false;

  const localPart = email.slice(0, atIndex);
  const domainPart = email.slice(atIndex);

  if (localPart.length > 64) return false;
  return domainPart === PARUL_EMAIL_DOMAIN;
}

export function normalizeEnrollment(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEnrollment(raw: string): boolean {
  return ENROLLMENT_REGEX.test(normalizeEnrollment(raw));
}

export function enrollmentToInternalEmail(enrollment: string): string {
  return `${normalizeEnrollment(enrollment)}${SYNTHETIC_ENROLL_DOMAIN}`;
}

export function isValidPassword(raw: string): string | null {
  if (raw.length < 8) return 'Use at least 8 characters.';
  if (raw.length > 128) return 'Password must be 128 characters or fewer.';
  return null;
}

export const validatePassword = isValidPassword;

export function validateNickname(raw: string): string | null {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (cleaned.length < 3 || cleaned.length > 24) {
    return 'Nickname must be between 3 and 24 characters.';
  }
  if (cleaned.includes('@') || /\d{6,}/.test(cleaned)) {
    return 'Do not include email addresses or enrollment/phone numbers.';
  }
  if (!/^[a-zA-Z0-9 _.-]+$/.test(cleaned)) {
    return 'Use only letters, numbers, spaces, dots, dashes, or underscores.';
  }
  return null;
}

/**
 * Map Firebase Auth & Cloud Functions errors to helpful, safe user messages.
 * Logs raw error codes to the console strictly in development mode.
 */
export function toSafeAuthError(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  const code = (error as { code?: string })?.code ?? '';
  const message = ((error as { message?: string })?.message ?? '').replace(/^Firebase:\s*/i, '');

  if (import.meta.env.DEV) {
    console.error('[PU Mess Auth/Function Error]', { code, message, error });
  }

  if (code === 'auth/too-many-requests' || code === 'functions/resource-exhausted') {
    return 'Too many attempts. Please wait a few minutes and try again.';
  }
  if (
    code === 'auth/network-request-failed' ||
    code === 'functions/unavailable' ||
    code === 'functions/deadline-exceeded' ||
    /failed to fetch|network/i.test(message)
  ) {
    return 'Network error or server unreachable. Check your connection and try again.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Invalid credentials. Please check your details and try again.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account already exists with those details. Try signing in instead.';
  }
  if (code === 'auth/weak-password') {
    return 'Choose a stronger password (at least 8 characters).';
  }
  if (code === 'auth/user-disabled') {
    return 'This account has been suspended. Contact moderation support.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is not enabled in Firebase Console -> Authentication -> Sign-in method.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This domain is not authorized in Firebase Auth. Open http://localhost:5173/ or add this host in Firebase Console.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Your browser blocked the sign-in window. Allow popups for this site and tap Continue with Google again.';
  }
  if (
    code === 'auth/missing-initial-state' ||
    code === 'auth/web-storage-unsupported'
  ) {
    return 'Your browser blocked sign-in redirect storage. Try opening PU Mess Today in Chrome or tap Continue with Google again.';
  }
  if (code === 'auth/operation-not-supported-in-this-environment') {
    return 'Google sign-in is blocked inside this in-app browser. Open the link in Chrome or Safari.';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'An account already exists for this email with a password. Sign in with your Parul email and password below.';
  }
  if (code === 'functions/unauthenticated') {
    return 'Your session expired. Please sign in again.';
  }
  if (code === 'functions/not-found') {
    if (message && !/^not-found$/i.test(message)) {
      return message;
    }
    return 'This backend service is not deployed yet or could not be reached.';
  }
  if (code === 'functions/internal') {
    if (message && !/^internal$/i.test(message)) {
      return message;
    }
    return 'Backend function failed to respond (it may not be deployed yet or hit a server error).';
  }
  if (
    code === 'functions/permission-denied' ||
    code === 'functions/failed-precondition' ||
    code === 'functions/invalid-argument' ||
    code === 'functions/already-exists'
  ) {
    return message || fallback;
  }
  return fallback;
}
