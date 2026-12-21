/**
 * Firestore Security Rules Test (Task 9 — RBAC Custom Claims & Immutable Fields).
 *
 * Run once Java JDK 17+ is installed:
 *   firebase emulators:exec --project demo-pu-mess-today --only firestore "node --test tests/rules/security.rules.test.mjs"
 */
import fs from 'node:fs';
import test, { after, before, beforeEach } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';

let testEnv;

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
    const db = ctx.firestore();
    await setDoc(doc(db, 'dailyMenus/2026-12-21_shastri-bhawan-a_lunch'), {
      hostelId: 'shastri-bhawan-a',
      date: '2026-12-21',
      mealType: 'lunch',
      foodItems: ['Dal', 'Rice'],
      status: 'available',
      ratingAvg: 4.0,
      ratingCount: 5,
      tasteAvg: 4.0,
      appearanceAvg: 4.0,
      freshnessAvg: 4.0,
    });
    await setDoc(doc(db, 'dailyMenus/2026-12-21_shastri-bhawan-b_lunch'), {
      hostelId: 'shastri-bhawan-b',
      date: '2026-12-21',
      mealType: 'lunch',
      foodItems: ['Rajma', 'Rice'],
      status: 'available',
      ratingAvg: 0,
      ratingCount: 0,
      tasteAvg: 0,
      appearanceAvg: 0,
      freshnessAvg: 0,
    });
    await setDoc(doc(db, 'auditLogs/log1'), { action: 'test' });
    await setDoc(doc(db, 'cleanupLogs/run1'), { deleted: 2 });
    await setDoc(doc(db, 'foodImages/img1'), {
      hostelId: 'shastri-bhawan-a',
      status: 'active',
      expiresAt: new Date(Date.now() + 3600_000),
    });
  });
});

after(async () => {
  await testEnv?.cleanup();
});

test('hostel_admin edits only assigned hostels and never aggregates or hostels collection', async () => {
  const adminDb = testEnv
    .authenticatedContext('hadmin', {
      email: 'admin@paruluniversity.ac.in',
      email_verified: true,
      role: 'hostel_admin',
      hostelIds: ['shastri-bhawan-a'],
    })
    .firestore();

  // Assigned hostel menu item update allowed
  await assertSucceeds(
    updateDoc(doc(adminDb, 'dailyMenus/2026-12-21_shastri-bhawan-a_lunch'), {
      foodItems: ['Paneer', 'Naan'],
      updatedAt: serverTimestamp(),
    }),
  );

  // Unassigned hostel denied
  await assertFails(
    updateDoc(doc(adminDb, 'dailyMenus/2026-12-21_shastri-bhawan-b_lunch'), {
      foodItems: ['Hacked'],
    }),
  );

  // Forging aggregates denied even for assigned hostel_admin
  await assertFails(
    updateDoc(doc(adminDb, 'dailyMenus/2026-12-21_shastri-bhawan-a_lunch'), {
      ratingAvg: 5,
    }),
  );

  // hostel_admin cannot read auditLogs or cleanupLogs
  await assertFails(getDoc(doc(adminDb, 'auditLogs/log1')));
  await assertFails(getDoc(doc(adminDb, 'cleanupLogs/run1')));
});

test('super_admin reads audit/cleanup logs but cannot write them directly', async () => {
  const superDb = testEnv
    .authenticatedContext('super', {
      email: 'super@paruluniversity.ac.in',
      email_verified: true,
      role: 'super_admin',
    })
    .firestore();

  await assertSucceeds(getDoc(doc(superDb, 'auditLogs/log1')));
  await assertSucceeds(getDoc(doc(superDb, 'cleanupLogs/run1')));
  await assertFails(setDoc(doc(superDb, 'auditLogs/forged'), { action: 'forge' }));
  await assertFails(setDoc(doc(superDb, 'foodImages/img_forged'), { hostelId: 'a' }));
});

test('students and hostel-less accounts cannot read admin collections', async () => {
  const studentDb = testEnv
    .authenticatedContext('alice', {
      email: 'alice@paruluniversity.ac.in',
      email_verified: true,
      accountType: 'email',
      verificationStatus: 'verified',
    })
    .firestore();

  const hostellessDb = testEnv
    .authenticatedContext('nohostel', {
      email: 'nohostel@paruluniversity.ac.in',
      email_verified: true,
      accountType: 'email',
      verificationStatus: 'verified',
    })
    .firestore();

  await assertFails(getDoc(doc(studentDb, 'auditLogs/log1')));
  await assertFails(getDoc(doc(studentDb, 'cleanupLogs/run1')));
  await assertFails(getDoc(doc(hostellessDb, 'auditLogs/log1')));
  await assertFails(getDoc(doc(hostellessDb, 'cleanupLogs/run1')));
  await assertFails(
    updateDoc(doc(studentDb, 'foodImages/img1'), {
      expiresAt: new Date(Date.now() + 365 * 86400_000),
    }),
  );
});
