/**
 * Idempotent seed script for the 40 locked PU Mess Today hostels (PRD Section 7).
 *
 * Usage (Emulator):
 *   $env:FIRESTORE_EMULATOR_HOST="127.0.0.1:8080"
 *   node scripts/seedHostels.mjs
 *
 * Usage (Production — requires GOOGLE_APPLICATION_CREDENTIALS or `gcloud auth application-default login`):
 *   node scripts/seedHostels.mjs --project studio-8058186239-31b1b
 *
 * Note: uses `merge: true` so re-running never breaks references or resets custom fields.
 */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const requireFromFunctions = createRequire(new URL('../functions/package.json', import.meta.url));

const BOYS_NAMES = [
  'Shastri Bhawan-A',
  'Shastri Bhawan-B',
  'Shastri Bhawan-C',
  'Kalam Bhawan-A',
  'Kalam Bhawan-B',
  'Kalam Bhawan-C',
  'Tagore Bhawan-A',
  'Tagore Bhawan-B',
  'Tagore Bhawan-C',
  'Dhyan Bhawan',
  'Sardar Bhawan-A',
  'Sardar Bhawan-B',
  'Sardar Bhawan-C',
  'Milkha Bhawan-A',
  'Atal Bhawan-A1',
  'Atal Bhawan-A2',
  'Atal Bhawan-B',
  'Azad Bhawan-A',
  'Tilak Bhawan-A',
  'Ratan Tata Bhawan-B',
  'Ratan Tata Bhawan-C (PG)',
];

const GIRLS_NAMES = [
  'Sarojini Bhawan-A',
  'Sarojini Bhawan-B',
  'Sarojini Bhawan-C',
  'Indira Bhawan-A',
  'Indira Bhawan-B',
  'Indira Bhawan-C',
  'Teresa Bhawan-A',
  'Teresa Bhawan-B',
  'Teresa Bhawan-C',
  'Teresa Bhawan-D',
  'Janki Bhawan',
  'Kalpana Bhawan-A',
  'Kalpana Bhawan-B',
  'Shakuntala Bhawan-A',
  'Shakuntala Bhawan-B',
  'Rani Laxmibai Bhawan-A',
  'Rani Laxmibai Bhawan-B',
  'Abraham Lincoln-B',
  'Ratan Tata Bhawan-A',
];

function toHostelSlug(name) {
  return name
    .toLowerCase()
    .replace(/[()]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildHostelRecords() {
  const boys = BOYS_NAMES.map((name, index) => ({
    id: toHostelSlug(name),
    name,
    category: 'boys',
    isPG: name.includes('(PG)'),
    active: true,
    sortOrder: index + 1,
  }));
  const girls = GIRLS_NAMES.map((name, index) => ({
    id: toHostelSlug(name),
    name,
    category: 'girls',
    isPG: name.includes('(PG)'),
    active: true,
    sortOrder: index + 1,
  }));
  return [...boys, ...girls];
}

async function main() {
  const projectArgIdx = process.argv.indexOf('--project');
  const projectId =
    projectArgIdx > -1 ? process.argv[projectArgIdx + 1] : process.env.GCLOUD_PROJECT || 'demo-pu-mess-today';

  const records = buildHostelRecords();
  if (records.length !== 40) {
    throw new Error(`Expected exactly 40 hostels, got ${records.length}`);
  }
  const boysCount = records.filter((r) => r.category === 'boys').length;
  const girlsCount = records.filter((r) => r.category === 'girls').length;
  if (boysCount !== 21 || girlsCount !== 19) {
    throw new Error(`Expected 21 boys / 19 girls, got ${boysCount} / ${girlsCount}`);
  }

  if (process.argv.includes('--dry-run')) {
    console.log(JSON.stringify({ total: records.length, boysCount, girlsCount, sample: records.slice(0, 3) }, null, 2));
    return;
  }

  const { initializeApp, getApps } = requireFromFunctions('firebase-admin/app');
  const { getFirestore, FieldValue } = requireFromFunctions('firebase-admin/firestore');

  if (getApps().length === 0) {
    initializeApp({ projectId });
  }
  const db = getFirestore();
  const batch = db.batch();

  for (const hostel of records) {
    const ref = db.collection('hostels').doc(hostel.id);
    batch.set(
      ref,
      {
        name: hostel.name,
        category: hostel.category,
        isPG: hostel.isPG,
        active: hostel.active,
        sortOrder: hostel.sortOrder,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  }

  await batch.commit();
  console.log(`Seeded ${records.length} hostels (${boysCount} boys, ${girlsCount} girls) into project "${projectId}".`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error('Failed to seed hostels:', err);
    process.exit(1);
  });
}
