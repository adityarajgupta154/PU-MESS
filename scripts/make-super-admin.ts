/**
 * Secure one-time Super Admin claim script (local machine only — NEVER commit service account JSON).
 *
 * Usage:
 *   1. Create the admin account in Firebase Console > Authentication > Users > Add user
 *      using your OWN strong password (never paste passwords in chat or code).
 *   2. Save your downloaded service account JSON outside git (e.g., ./service-account.local.json,
 *      which is gitignored — or set GOOGLE_APPLICATION_CREDENTIALS).
 *   3. Run:
 *        node --experimental-strip-types scripts/make-super-admin.ts --email adityarajguptacahs@gmail.com --service-account ./service-account.local.json
 *      (or with tsx: npx tsx scripts/make-super-admin.ts ...)
 *   4. Sign out and sign back in at /admin/login so the new ID token carries role="super_admin".
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const requireFromRoot = createRequire(import.meta.url);

function getArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  return idx > -1 ? process.argv[idx + 1] : undefined;
}

async function main(): Promise<void> {
  const email = (getArg('--email') ?? process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  const serviceAccountPath =
    getArg('--service-account') ?? process.env.GOOGLE_APPLICATION_CREDENTIALS;

  if (!email || !email.includes('@')) {
    throw new Error('Provide a valid --email (or ADMIN_EMAIL env var).');
  }

  if (process.argv.includes('--dry-run')) {
    console.log(JSON.stringify({ action: 'make_super_admin', email, dryRun: true }, null, 2));
    return;
  }

  if (!serviceAccountPath || !fs.existsSync(serviceAccountPath)) {
    throw new Error(
      'Service account JSON file not found. Pass --service-account <path> or set GOOGLE_APPLICATION_CREDENTIALS.',
    );
  }

  // Read locally without ever printing file contents or secrets.
  const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8')) as {
    project_id?: string;
    private_key?: string;
  };
  if (typeof serviceAccount.private_key === 'string') {
    serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
  }

  const { initializeApp, cert, getApps } = requireFromRoot('firebase-admin/app') as {
    initializeApp: (opts: unknown) => void;
    cert: (sa: unknown) => unknown;
    getApps: () => unknown[];
  };
  const { getAuth } = requireFromRoot('firebase-admin/auth') as {
    getAuth: () => {
      getUserByEmail: (e: string) => Promise<{ uid: string; customClaims?: Record<string, unknown> }>;
      setCustomUserClaims: (uid: string, claims: Record<string, unknown>) => Promise<void>;
      revokeRefreshTokens: (uid: string) => Promise<void>;
    };
  };
  const { getFirestore, FieldValue } = requireFromRoot('firebase-admin/firestore') as {
    getFirestore: () => {
      collection: (name: string) => {
        doc: (id: string) => { set: (data: unknown, opts?: unknown) => Promise<void> };
        add: (data: unknown) => Promise<void>;
      };
    };
    FieldValue: { serverTimestamp: () => unknown };
  };

  if (getApps().length === 0) {
    initializeApp({
      credential: cert(serviceAccount),
      projectId: serviceAccount.project_id,
    });
  }

  const auth = getAuth();
  const db = getFirestore();
  const userRecord = await auth.getUserByEmail(email);

  // Set custom claim strictly from this admin script (never from sign-up).
  await auth.setCustomUserClaims(userRecord.uid, {
    ...(userRecord.customClaims ?? {}),
    role: 'super_admin',
    accountType: 'email',
    verificationStatus: 'verified',
  });
  await auth.revokeRefreshTokens(userRecord.uid);

  await db
    .collection('users')
    .doc(userRecord.uid)
    .set(
      {
        uid: userRecord.uid,
        role: 'super_admin',
        accountType: 'email',
        verificationStatus: 'verified',
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );

  await db.collection('auditLogs').add({
    actorUid: 'make_super_admin_script',
    actorRole: 'system',
    action: 'grant_super_admin',
    targetType: 'user',
    targetId: userRecord.uid,
    summary: `Granted super_admin claim to UID ${userRecord.uid}.`,
    timestamp: FieldValue.serverTimestamp(),
  });

  console.log(
    `Success: UID ${userRecord.uid} now has role="super_admin". Sign out and sign back in at /admin/login.`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err: unknown) => {
    console.error('Failed:', err instanceof Error ? err.message : 'Unknown error');
    process.exit(1);
  });
}
