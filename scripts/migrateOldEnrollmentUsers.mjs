/**
 * One-time migration script for legacy first-year accounts created with
 * synthetic `@enroll.pumess.internal` emails + passwords.
 *
 * Preserves ALL existing reviews, comments, photos, and votes.
 * Flags each legacy account with `needsGoogleMigration: true` so the UI prompts
 * them to switch to "Continue with Google" and link/complete their profile.
 *
 * Usage:
 *   node scripts/migrateOldEnrollmentUsers.mjs --dry-run
 *   node scripts/migrateOldEnrollmentUsers.mjs --service-account ./service-account.local.json
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';

const requireFromRoot = createRequire(import.meta.url);
const dryRun = process.argv.includes('--dry-run');
const saIdx = process.argv.indexOf('--service-account');
const saPath = saIdx > -1 ? process.argv[saIdx + 1] : process.env.GOOGLE_APPLICATION_CREDENTIALS;

if (dryRun) {
  console.log(
    JSON.stringify(
      {
        action: 'migrate_old_enrollment_users',
        dryRun: true,
        behavior: 'Flags @enroll.pumess.internal accounts with needsGoogleMigration=true; deletes zero reviews/photos.',
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

if (!saPath || !fs.existsSync(saPath)) {
  console.error('Provide --service-account <path> or GOOGLE_APPLICATION_CREDENTIALS.');
  process.exit(1);
}

const sa = JSON.parse(fs.readFileSync(saPath, 'utf8'));
if (typeof sa.private_key === 'string') sa.private_key = sa.private_key.replace(/\\n/g, '\n');

const { initializeApp, cert, getApps } = requireFromRoot('firebase-admin/app');
const { getAuth } = requireFromRoot('firebase-admin/auth');
const { getFirestore, FieldValue } = requireFromRoot('firebase-admin/firestore');

if (getApps().length === 0) {
  initializeApp({ credential: cert(sa), projectId: sa.project_id });
}

const auth = getAuth();
const db = getFirestore();
const list = await auth.listUsers(1000);
const legacy = list.users.filter((u) => (u.email ?? '').endsWith('@enroll.pumess.internal'));

let updated = 0;
for (const u of legacy) {
  const enrollment = u.email.replace('@enroll.pumess.internal', '').toUpperCase();
  await db.collection('users').doc(u.uid).set(
    {
      uid: u.uid,
      enrollmentNumber: enrollment,
      needsGoogleMigration: true,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  updated += 1;
}

console.log(`Flagged ${updated} legacy enrollment account(s) for Google migration (zero data deleted).`);
