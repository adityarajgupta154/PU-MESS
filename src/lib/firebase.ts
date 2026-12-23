import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  connectAuthEmulator,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  setPersistence,
  type Auth,
} from 'firebase/auth';
import { hasCachedProfile } from './profileCache';
import { env } from './env';

// Firestore, Functions and App Check live in ./firestore, ./functions and ./appCheck, so pages
// that only need the sign-in state do not download them.

export const firebaseApp: FirebaseApp =
  getApps().length > 0 ? getApp() : initializeApp(env.firebase);

/**
 * True when this page started for a student who was already signed in.
 *
 * `getAuth()` prepares Google sign-in on phones: it downloads Google scripts and an iframe before
 * it reports the signed-in user. A returning student does not need them, so that step is skipped.
 */
export const startedSignedIn = hasCachedProfile();

function createAuth(): Auth {
  if (startedSignedIn) {
    return initializeAuth(firebaseApp, {
      persistence: [browserLocalPersistence, indexedDBLocalPersistence, browserSessionPersistence],
    });
  }
  const instance = getAuth(firebaseApp);
  // Keep sessions signed in inside installed standalone PWAs (Android Chrome / iOS Safari).
  void setPersistence(instance, browserLocalPersistence).catch(() => undefined);
  return instance;
}

export const auth: Auth = createAuth();

if (env.useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
}
