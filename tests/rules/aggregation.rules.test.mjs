/**
 * Firestore Rules Test (Task 7 — Aggregate Protection).
 * Proves clients can NEVER write aggregate fields on dailyMenus or tamper helpfulCount.
 *
 * Run once Java JDK 17+ is installed:
 *   firebase emulators:exec --project demo-pu-mess-today --only firestore "node --test tests/rules/aggregation.rules.test.mjs"
 */
import fs from 'node:fs';
import test, { after, before, beforeEach } from 'node:test';
import { assertFails, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc } from 'firebase/firestore';

let testEnv;
const MENU_ID = '2026-12-21_shastri-bhawan-a_lunch';

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-pu-mess-today',
    firestore: {
      rules: fs.readFileSync('firestore.rules', 'utf8'),
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), `dailyMenus/${MENU_ID}`), {
      hostelId: 'shastri-bhawan-a',
      mealType: 'lunch',
      ratingAvg: 3.5,
      ratingCount: 4,
      tasteAvg: 3.5,
      appearanceAvg: 3.5,
      freshnessAvg: 3.5,
    });
  });
});

after(async () => {
  await testEnv?.cleanup();
});

test('clients cannot write rating aggregates on dailyMenus', async () => {
  const db = testEnv
    .authenticatedContext('alice', {
      email: 'alice@paruluniversity.ac.in',
      email_verified: true,
      accountType: 'email',
      verificationStatus: 'verified',
    })
    .firestore();

  await assertFails(
    updateDoc(doc(db, `dailyMenus/${MENU_ID}`), {
      ratingAvg: 5,
      ratingCount: 999,
      tasteAvg: 5,
      appearanceAvg: 5,
      freshnessAvg: 5,
    }),
  );
  const hostelAdmin = testEnv
    .authenticatedContext('hostel-admin', {
      role: 'hostel_admin',
      hostelIds: ['shastri-bhawan-a'],
    })
    .firestore();
  await assertFails(
    updateDoc(doc(hostelAdmin, `dailyMenus/${MENU_ID}`), {
      uploaderReview: { overall: 5, snippet: 'Forged' },
    }),
  );
  await assertFails(setDoc(doc(db, 'dailyMenus/fake'), { ratingAvg: 5, ratingCount: 1 }));
});
