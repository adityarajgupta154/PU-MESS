/**
 * Secure one-time bootstrap script to promote a verified user to the first `super_admin`
 * via Firebase Auth custom claims + `users/{uid}.role` + `auditLogs` entry.
 *
 * Usage:
 *   node scripts/bootstrapSuperAdmin.mjs --email you@paruluniversity.ac.in --project studio-8058186239-31b1b
 *   (Requires GOOGLE_APPLICATION_CREDENTIALS or `gcloud auth application-default login`.)
 *
 * Emulator usage:
 *   $env:FIREBASE_AUTH_EMULATOR_HOST="127.0.0.1:9099"
 *   $env:FIRESTORE_EMULATOR_HOST="127.0.0.1:8080"
 *   node scripts/bootstrapSuperAdmin.mjs --email you@paruluniversity.ac.in
 */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const requireFromFunctions = createRequire(new URL('../functions/package.json', import.meta.url));

function getArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx > -1 ? process.argv[idx + 1] : undefined;
}

async function main() {
  const email = getArg('--email')?.trim().toLowerCase();
  const projectId = getArg('--project') || process.env.GCLOUD_PROJECT || 'demo-pu-mess-today';

  if (!email || !email.endsWith('@paruluniversity.ac.in')) {
    throw new Error('Provide a valid --email ending with @paruluniversity.ac.in');
  }

  if (process.argv.includes('--dry-run')) {
    console.log(JSON.stringify({ action: 'bootstrap_super_admin', email, projectId }, null, 2));
    return;
  }

  const { initializeApp, getApps } = requireFromFunctions('firebase-admin/app');
  const { getAuth } = requireFromFunctions('firebase-admin/auth');
  const { getFirestore, FieldValue } = requireFromFunctions('firebase-admin/firestore');

  if (getApps().length === 0) {
    initializeApp({ projectId });
  }

  const auth = getAuth();
  const db = getFirestore();
  const userRecord = await auth.getUserByEmail(email);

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
        verificationStatus: 'verified',
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );

  await db.collection('auditLogs').add({
    actorUid: 'bootstrap_script',
    actorRole: 'system',
    action: 'bootstrap_super_admin',
    targetType: 'user',
    targetId: userRecord.uid,
    summary: `Promoted ${userRecord.uid} to first super_admin via CLI bootstrap.`,
    timestamp: FieldValue.serverTimestamp(),
  });

  console.log(
    `Success: ${userRecord.uid} is now super_admin on "${projectId}". Ask them to sign out and sign back in to refresh claims.`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error('Bootstrap failed:', err.message ?? err);
    process.exit(1);
  });
}
