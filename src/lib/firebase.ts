import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from 'firebase/app-check';
import {
  browserLocalPersistence,
  connectAuthEmulator,
  getAuth,
  setPersistence,
  type Auth,
} from 'firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentSingleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, type Functions } from 'firebase/functions';
import { env } from './env';

let emulatorsConnected = false;

export const firebaseApp: FirebaseApp =
  getApps().length > 0 ? getApp() : initializeApp(env.firebase);

export const auth: Auth = getAuth(firebaseApp);
// Use auto-detected long polling + persistent local cache so Firestore never stalls
// indefinitely on mobile WebChannel/5G/campus Wi-Fi or inside installed Android PWAs.
export const db: Firestore = initializeFirestore(firebaseApp, {
  experimentalAutoDetectLongPolling: true,
  localCache: persistentLocalCache({
    tabManager: persistentSingleTabManager({}),
  }),
});
export const functions: Functions = getFunctions(firebaseApp, env.functionsRegion);

// Keep sessions signed in inside installed standalone PWAs (Android Chrome / iOS Safari).
if (typeof window !== 'undefined') {
  void setPersistence(auth, browserLocalPersistence).catch(() => undefined);
}

if (env.useEmulators && !emulatorsConnected) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  emulatorsConnected = true;
}

/**
 * Firebase App Check placeholder (wired fully in Task 3 / production deploy).
 * Only initializes when a public reCAPTCHA site key is provided.
 */
function initAppCheckIfConfigured(): AppCheck | null {
  if (typeof window === 'undefined') return null;

  if (env.appCheckDebugToken && import.meta.env.DEV) {
    (self as unknown as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  }

  if (!env.appCheckSiteKey) {
    return null;
  }

  return initializeAppCheck(firebaseApp, {
    provider: new ReCaptchaEnterpriseProvider(env.appCheckSiteKey),
    isTokenAutoRefreshEnabled: true,
  });
}

export const appCheck: AppCheck | null = initAppCheckIfConfigured();
