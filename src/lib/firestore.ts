import './appCheck';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentSingleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { env } from './env';
import { firebaseApp } from './firebase';

// Use auto-detected long polling + persistent local cache so Firestore never stalls
// indefinitely on mobile WebChannel/5G/campus Wi-Fi or inside installed Android PWAs.
export const db: Firestore = initializeFirestore(firebaseApp, {
  experimentalAutoDetectLongPolling: true,
  localCache: persistentLocalCache({
    tabManager: persistentSingleTabManager({}),
  }),
});

if (env.useEmulators) connectFirestoreEmulator(db, '127.0.0.1', 8080);
