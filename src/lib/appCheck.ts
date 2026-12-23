import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { env } from './env';
import { firebaseApp } from './firebase';

/**
 * Starts App Check when a public reCAPTCHA site key is configured. Imported by ./firestore and
 * ./functions, so it always starts before the first Firestore or Functions request.
 */
if (env.appCheckSiteKey) {
  if (env.appCheckDebugToken && import.meta.env.DEV) {
    (self as unknown as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  }
  initializeAppCheck(firebaseApp, {
    provider: new ReCaptchaEnterpriseProvider(env.appCheckSiteKey),
    isTokenAutoRefreshEnabled: true,
  });
}
