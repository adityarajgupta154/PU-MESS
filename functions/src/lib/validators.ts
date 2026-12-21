import { defineSecret } from 'firebase-functions/params';

export const PARUL_EMAIL_DOMAIN = '@paruluniversity.ac.in';
export const SYNTHETIC_ENROLL_DOMAIN = '@enroll.pumess.internal';
export const ENROLLMENT_REGEX = /^26ug\d{6}$/;

/** Secret salt for hashing IPs/identifiers in rate limit buckets (DECISIONS.md D-08). */
export const RATE_LIMIT_SALT = defineSecret('RATE_LIMIT_SALT');

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isParulEmail(raw: string | undefined | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const email = normalizeEmail(raw);
  if (email.length > 254 || /\s/.test(email)) return false;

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

export function isValidEnrollment(raw: string | undefined | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  return ENROLLMENT_REGEX.test(normalizeEnrollment(raw));
}

export function enrollmentToInternalEmail(enrollment: string): string {
  return `${normalizeEnrollment(enrollment)}${SYNTHETIC_ENROLL_DOMAIN}`;
}

export function isValidPassword(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length >= 8 && raw.length <= 128;
}

/** Reject emails, phone-like digit sequences, and control characters in public nicknames. */
export function validateNickname(raw: unknown): { ok: true; nickname: string } | { ok: false; reason: string } {
  if (typeof raw !== 'string') {
    return { ok: false, reason: 'Nickname must be text.' };
  }
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (cleaned.length < 3 || cleaned.length > 24) {
    return { ok: false, reason: 'Nickname must be between 3 and 24 characters.' };
  }
  if (cleaned.includes('@') || /\d{6,}/.test(cleaned)) {
    return { ok: false, reason: 'Do not include email addresses or enrollment/phone numbers.' };
  }
  if (!/^[a-zA-Z0-9 _.-]+$/.test(cleaned)) {
    return { ok: false, reason: 'Use only letters, numbers, spaces, dots, dashes, or underscores.' };
  }
  return { ok: true, nickname: cleaned };
}

export function generateDefaultNickname(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const suffix = String(1000 + (hash % 9000));
  return `Hosteler ${suffix}`;
}
