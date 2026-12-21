/**
 * Firestore Security Rules Tests (Task 6 — Reviews, Hostel Isolation, Edit Window).
 *
 * Run once Java JDK 17+ is installed:
 *   firebase emulators:exec --project demo-pu-mess-today --only firestore "node --test tests/rules/reviews.rules.test.mjs"
 */
import fs from 'node:fs';
import test, { after, before, beforeEach } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import { Timestamp, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';

let testEnv;
const MENU_A = '2026-12-21_shastri-bhawan-a_lunch';
const MENU_B = '2026-12-21_shastri-bhawan-b_lunch';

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
    await setDoc(doc(db, `dailyMenus/${MENU_A}`), { hostelId: 'shastri-bhawan-a', mealType: 'lunch' });
    await setDoc(doc(db, `dailyMenus/${MENU_B}`), { hostelId: 'shastri-bhawan-b', mealType: 'lunch' });
    await setDoc(doc(db, 'users/alice'), {
      uid: 'alice',
      nickname: 'Alice',
      hostelId: 'shastri-bhawan-a',
      verificationStatus: 'verified',
    });
    await setDoc(doc(db, 'users/bob'), {
      uid: 'bob',
      nickname: 'Bob',
      hostelId: 'shastri-bhawan-b',
      verificationStatus: 'verified',
    });
    await setDoc(doc(db, `foodReviews/bob_${MENU_B}`), {
      uid: 'bob',
      hostelId: 'shastri-bhawan-b',
      menuId: MENU_B,
      mealType: 'lunch',
      taste: 4,
      appearance: 4,
      freshness: 4,
      overall: 4,
      comment: 'Nice lunch at B',
      authorNickname: 'Bob',
      authorVerified: true,
      helpfulCount: 0,
      status: 'visible',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
      editableUntil: Timestamp.fromMillis(Date.now() - 60_000), // expired edit window
    });
  });
});

after(async () => {
  await testEnv?.cleanup();
});

test('verified student creates one review with ${uid}_${menuId} and cannot review wrong hostel or duplicate', async () => {
  const aliceDb = testEnv
    .authenticatedContext('alice', {
      email: 'alice@paruluniversity.ac.in',
      email_verified: true,
      accountType: 'email',
      verificationStatus: 'verified',
    })
    .firestore();

  const validPayload = {
    uid: 'alice',
    hostelId: 'shastri-bhawan-a',
    menuId: MENU_A,
    mealType: 'lunch',
    taste: 4,
    appearance: 5,
    freshness: 4,
    overall: 4.33,
    comment: 'Good paneer today!',
    authorNickname: 'Alice',
    authorVerified: true,
    helpfulCount: 0,
    status: 'visible',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    editableUntil: Timestamp.fromMillis(Date.now() + 25 * 60 * 1000),
  };

  // Valid first review succeeds
  await assertSucceeds(setDoc(doc(aliceDb, `foodReviews/alice_${MENU_A}`), validPayload));

  // Second review under arbitrary doc ID is blocked by rules
  await assertFails(setDoc(doc(aliceDb, `foodReviews/alice_${MENU_A}_dup`), validPayload));

  // Cross-hostel review write is blocked
  await assertFails(
    setDoc(doc(aliceDb, `foodReviews/alice_${MENU_B}`), {
      ...validPayload,
      menuId: MENU_B,
      hostelId: 'shastri-bhawan-b',
    }),
  );

  // Cross-hostel review read is blocked
  await assertFails(getDoc(doc(aliceDb, `foodReviews/bob_${MENU_B}`)));

  // Spoofing another nickname is blocked
  await assertFails(
    setDoc(doc(aliceDb, `foodReviews/alice_${MENU_A}`), {
      ...validPayload,
      authorNickname: 'FakeName',
    }),
  );

  // Edit within 30-min window succeeds
  await assertSucceeds(
    updateDoc(doc(aliceDb, `foodReviews/alice_${MENU_A}`), {
      comment: 'Updated comment',
      updatedAt: serverTimestamp(),
    }),
  );

  // Forging helpfulCount is blocked
  await assertFails(
    updateDoc(doc(aliceDb, `foodReviews/alice_${MENU_A}`), {
      helpfulCount: 99,
      updatedAt: serverTimestamp(),
    }),
  );
});

test('editing after the 30-minute window is denied by rules', async () => {
  const bobDb = testEnv
    .authenticatedContext('bob', {
      email: 'bob@paruluniversity.ac.in',
      email_verified: true,
      accountType: 'email',
      verificationStatus: 'verified',
    })
    .firestore();

  await assertFails(
    updateDoc(doc(bobDb, `foodReviews/bob_${MENU_B}`), {
      comment: 'Too late edit',
      updatedAt: serverTimestamp(),
    }),
  );
});
