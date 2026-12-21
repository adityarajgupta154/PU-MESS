/**
 * Firestore Security Rules Tests (Task 3 — Auth & Access Control).
 *
 * Run once Java JDK 17+ is installed:
 *   npm install -D @firebase/rules-unit-testing
 *   firebase emulators:exec --project demo-pu-mess-today --only firestore "node --test tests/rules/auth.rules.test.mjs"
 */
import assert from 'node:assert/strict';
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
      mealType: 'lunch',
    });
    await setDoc(doc(db, 'users/alice'), {
      uid: 'alice',
      nickname: 'Alice',
      email: 'alice@paruluniversity.ac.in',
      accountType: 'email',
      verificationStatus: 'verified',
      role: 'student',
    });
    await setDoc(doc(db, 'users/bob'), {
      uid: 'bob',
      nickname: 'Bob',
      email: 'bob@paruluniversity.ac.in',
      accountType: 'email',
      verificationStatus: 'verified',
      role: 'student',
    });
    await setDoc(doc(db, 'enrollmentAllowlist/26ug050693'), { active: true });
    await setDoc(doc(db, 'enrollmentRegistrations/26ug050693'), { status: 'verified' });
    await setDoc(doc(db, 'rateLimits/test'), { count: 1 });
  });
});

after(async () => {
  await testEnv?.cleanup();
});

test('unauthenticated users cannot read menus or profiles', async () => {
  const db = testEnv.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(db, 'dailyMenus/2026-12-21_shastri-bhawan-a_lunch')));
  await assertFails(getDoc(doc(db, 'users/alice')));
});

test('unverified Parul email accounts cannot read menus', async () => {
  const db = testEnv
    .authenticatedContext('unverified', {
      email: 'new@paruluniversity.ac.in',
      email_verified: false,
      accountType: 'email',
      verificationStatus: 'pending',
    })
    .firestore();
  await assertFails(getDoc(doc(db, 'dailyMenus/2026-12-21_shastri-bhawan-a_lunch')));
});

test('verified non-Parul email accounts cannot read menus', async () => {
  const db = testEnv
    .authenticatedContext('gmail', {
      email: 'outsider@gmail.com',
      email_verified: true,
      accountType: 'email',
      verificationStatus: 'verified',
    })
    .firestore();
  await assertFails(getDoc(doc(db, 'dailyMenus/2026-12-21_shastri-bhawan-a_lunch')));
});

test('pending (unknown) first-year enrollment accounts cannot read menus or post reviews/images', async () => {
  const db = testEnv
    .authenticatedContext('pending_fy', {
      email: '26ug999999@enroll.pumess.internal',
      accountType: 'first_year',
      verificationStatus: 'pending',
    })
    .firestore();
  await assertFails(getDoc(doc(db, 'dailyMenus/2026-12-21_shastri-bhawan-a_lunch')));
  await assertFails(setDoc(doc(db, 'foodReviews/pending_fy_m1'), { comment: 'fake' }));
  await assertFails(setDoc(doc(db, 'foodImages/img1'), { menuId: 'm1' }));
});

test('verified Parul email and approved first-year accounts can read menus', async () => {
  const parulDb = testEnv
    .authenticatedContext('alice', {
      email: 'alice@paruluniversity.ac.in',
      email_verified: true,
      accountType: 'email',
      verificationStatus: 'verified',
    })
    .firestore();
  await assertSucceeds(getDoc(doc(parulDb, 'dailyMenus/2026-12-21_shastri-bhawan-a_lunch')));

  const fyDb = testEnv
    .authenticatedContext('fy_ok', {
      email: '26ug050693@enroll.pumess.internal',
      accountType: 'first_year',
      verificationStatus: 'verified',
    })
    .firestore();
  await assertSucceeds(getDoc(doc(fyDb, 'dailyMenus/2026-12-21_shastri-bhawan-a_lunch')));
});

test('students cannot read other users profiles or escalate their own role/verification', async () => {
  const aliceDb = testEnv
    .authenticatedContext('alice', {
      email: 'alice@paruluniversity.ac.in',
      email_verified: true,
      accountType: 'email',
      verificationStatus: 'verified',
    })
    .firestore();
  await assertSucceeds(getDoc(doc(aliceDb, 'users/alice')));
  await assertFails(getDoc(doc(aliceDb, 'users/bob')));
  await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { role: 'super_admin' }));
  await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { verificationStatus: 'verified' }));
  await assertSucceeds(
    updateDoc(doc(aliceDb, 'users/alice'), { nickname: 'Alice_A', updatedAt: serverTimestamp() }),
  );
});

test('server-only allowlist, claim lock, and rateLimits are denied to clients', async () => {
  const aliceDb = testEnv
    .authenticatedContext('alice', {
      email: 'alice@paruluniversity.ac.in',
      email_verified: true,
      role: 'super_admin',
    })
    .firestore();
  await assertFails(getDoc(doc(aliceDb, 'enrollmentAllowlist/26ug050693')));
  await assertFails(getDoc(doc(aliceDb, 'enrollmentRegistrations/26ug050693')));
  await assertFails(getDoc(doc(aliceDb, 'rateLimits/test')));
});
