/**
 * Public frontend environment configuration.
 * NEVER import or store secrets (Cloudinary API secret, service account keys) here.
 */
export const env = {
  firebase: {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? 'demo-api-key',
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? 'demo-pu-mess-today.firebaseapp.com',
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? 'demo-pu-mess-today',
    storageBucket:
      import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? 'demo-pu-mess-today.firebasestorage.app',
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '000000000000',
    appId: import.meta.env.VITE_FIREBASE_APP_ID ?? '1:000000000000:web:000000000000',
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
  },
  functionsRegion: import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION ?? 'asia-south1',
  useEmulators: import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true',
  /** When "true", hostel save calls Cloud Function `setUserHostel` (Blaze). Otherwise uses strict Firestore rules (Spark). */
  useFunctionsHostel: import.meta.env.VITE_USE_FUNCTIONS_HOSTEL === 'true',
  appCheckSiteKey: import.meta.env.VITE_APPCHECK_SITE_KEY ?? '',
  appCheckDebugToken: import.meta.env.VITE_APPCHECK_DEBUG_TOKEN === 'true',
  cloudinaryCloudName: import.meta.env.VITE_CLOUDINARY_CLOUD_NAME ?? '',
  sentryDsn: import.meta.env.VITE_SENTRY_DSN ?? '',
  /** Testing-only flag to unlock upload/delete UI outside meal windows (must also set server BYPASS_MEAL_WINDOW=true). */
  bypassMealWindow: import.meta.env.VITE_BYPASS_MEAL_WINDOW === 'true',
  isFirebaseConfigured: Boolean(
    import.meta.env.VITE_FIREBASE_API_KEY && import.meta.env.VITE_FIREBASE_PROJECT_ID,
  ),
} as const;
