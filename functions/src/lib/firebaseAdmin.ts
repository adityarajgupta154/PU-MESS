import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

if (getApps().length === 0) {
  initializeApp();
}

export const adminAuth = getAuth();
export const db = getFirestore();

/** Default region pinned to Mumbai for lowest campus latency (DECISIONS.md D-26). */
export const FUNCTIONS_REGION = 'asia-south1' as const;

/**
 * App Check enforcement toggle (DECISIONS.md D-33).
 * Off until VITE_APPCHECK_SITE_KEY (reCAPTCHA Enterprise/v3) is configured on the frontend.
 * MUST be enabled (`ENFORCE_APP_CHECK=true` in functions/.env) before public launch.
 */
export const ENFORCE_APP_CHECK =
  process.env.FUNCTIONS_EMULATOR !== 'true' && process.env.ENFORCE_APP_CHECK === 'true';
