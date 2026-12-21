/**
 * TEMPORARY sample menu seed script for local testing (Task 5).
 * Creates today's (Asia/Kolkata) Breakfast, Lunch, Evening Snacks, and Dinner + mealConfigs
 * for Shastri Bhawan-A, Shastri Bhawan-B (sharing Lunch via menuGroupId), and Sarojini Bhawan-A.
 *
 * Usage:
 *   node scripts/seedSampleMenus.mjs --dry-run
 *   $env:FIRESTORE_EMULATOR_HOST="127.0.0.1:8080"; node scripts/seedSampleMenus.mjs
 *   node scripts/seedSampleMenus.mjs --project studio-8058186239-31b1b
 */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const requireFromFunctions = createRequire(new URL('../functions/package.json', import.meta.url));

function getIstDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  return `${parts.find((p) => p.type === 'year').value}-${parts.find((p) => p.type === 'month').value}-${parts.find((p) => p.type === 'day').value}`;
}

const DEFAULT_CONFIGS = [
  { mealType: 'breakfast', startTime: '07:00', endTime: '09:00', enabled: true },
  { mealType: 'lunch', startTime: '12:00', endTime: '14:00', enabled: true },
  { mealType: 'evening_snacks', startTime: '17:00', endTime: '18:00', enabled: true },
  { mealType: 'dinner', startTime: '19:00', endTime: '21:00', enabled: true },
];

const SAMPLE_HOSTELS = ['shastri-bhawan-a', 'shastri-bhawan-b', 'sarojini-bhawan-a'];

export function buildSampleMenuPayload(dateKey = getIstDateKey()) {
  const menus = [];
  const configs = [];

  for (const hostelId of SAMPLE_HOSTELS) {
    for (const cfg of DEFAULT_CONFIGS) {
      configs.push({
        id: `${hostelId}_${cfg.mealType}`,
        hostelId,
        ...cfg,
      });
    }

    const sharedLunchGroup =
      hostelId === 'shastri-bhawan-a' || hostelId === 'shastri-bhawan-b'
        ? `shared_${dateKey}_shastri_lunch`
        : undefined;

    menus.push(
      {
        id: `${dateKey}_${hostelId}_breakfast`,
        hostelId,
        date: dateKey,
        mealType: 'breakfast',
        foodItems: ['Poha with Sev', 'Boiled Sprouts', 'Banana', 'Masala Chai'],
        status: 'finished',
        ratingAvg: 4.1,
        ratingCount: 12,
        tasteAvg: 4.2,
        appearanceAvg: 4.0,
        freshnessAvg: 4.1,
        createdBy: 'seed-script',
      },
      {
        id: `${dateKey}_${hostelId}_lunch`,
        hostelId,
        date: dateKey,
        mealType: 'lunch',
        foodItems: ['Paneer Butter Masala', 'Dal Fry', 'Jeera Rice', 'Phulka Roti', 'Salad'],
        status: 'available',
        ...(sharedLunchGroup ? { menuGroupId: sharedLunchGroup } : {}),
        ratingAvg: hostelId === 'sarojini-bhawan-a' ? 4.4 : 3.6,
        ratingCount: hostelId === 'sarojini-bhawan-a' ? 18 : 9,
        tasteAvg: hostelId === 'sarojini-bhawan-a' ? 4.5 : 3.7,
        appearanceAvg: 4.0,
        freshnessAvg: hostelId === 'sarojini-bhawan-a' ? 4.6 : 3.5,
        createdBy: 'seed-script',
      },
      {
        id: `${dateKey}_${hostelId}_evening_snacks`,
        hostelId,
        date: dateKey,
        mealType: 'evening_snacks',
        foodItems: ['Veg Cutlet', 'Green Chutney', 'Ginger Tea'],
        status: 'changed',
        ratingAvg: 2.7,
        ratingCount: 6,
        tasteAvg: 2.8,
        appearanceAvg: 2.9,
        freshnessAvg: 2.4,
        createdBy: 'seed-script',
      },
      {
        id: `${dateKey}_${hostelId}_dinner`,
        hostelId,
        date: dateKey,
        mealType: 'dinner',
        foodItems: ['Rajma Masala', 'Steamed Rice', 'Mix Veg', 'Chapati', 'Buttermilk'],
        status: 'scheduled',
        ratingAvg: 0,
        ratingCount: 0,
        tasteAvg: 0,
        appearanceAvg: 0,
        freshnessAvg: 0,
        createdBy: 'seed-script',
      },
    );
  }

  return { dateKey, configs, menus };
}

async function main() {
  const { dateKey, configs, menus } = buildSampleMenuPayload();

  if (process.argv.includes('--dry-run')) {
    console.log(
      JSON.stringify(
        { dateKey, configCount: configs.length, menuCount: menus.length, sample: menus[1] },
        null,
        2,
      ),
    );
    return;
  }

  const projectArgIdx = process.argv.indexOf('--project');
  const projectId =
    projectArgIdx > -1
      ? process.argv[projectArgIdx + 1]
      : process.env.GCLOUD_PROJECT || 'demo-pu-mess-today';

  const { initializeApp, getApps } = requireFromFunctions('firebase-admin/app');
  const { getFirestore, FieldValue } = requireFromFunctions('firebase-admin/firestore');

  if (getApps().length === 0) {
    initializeApp({ projectId });
  }
  const db = getFirestore();
  const batch = db.batch();

  for (const cfg of configs) {
    batch.set(db.collection('mealConfigs').doc(cfg.id), {
      ...cfg,
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  for (const menu of menus) {
    batch.set(db.collection('dailyMenus').doc(menu.id), {
      ...menu,
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  await batch.commit();
  console.log(
    `Seeded ${configs.length} mealConfigs and ${menus.length} sample dailyMenus for ${dateKey} (IST) into "${projectId}".`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error('Failed to seed sample menus:', err);
    process.exit(1);
  });
}
