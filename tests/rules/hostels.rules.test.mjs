/**
 * Firestore Rules Tests (Spark-plan Hostel Selection & 30-day Lock).
 * Covers EVERY allowed and denied case required by the bug-fix task:
 *  - allowed first selection (create & missing hostelChangedAt update)
 *  - allowed change after 30 days
 *  - denied change before 30 days
 *  - denied wrong category
 *  - denied inactive hostel
 *  - denied writing role or verificationStatus
 *  - denied updating another user's document
 *  - denied forged client hostelChangedAt timestamp
 *
 * Run once Java JDK 17+ is installed:
 *   firebase emulators:exec --project demo-pu-mess-today --only firestore "node --test tests/rules/hostels.rules.test.mjs"
 */
import fs from 'node:fs';
import test, { after, before, beforeEach } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import { Timestamp, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';

let testEnv;

const PARUL_CLAIMS = {
  email: 'student@paruluniversity.ac.in',
  email_verified: true,
};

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
    await setDoc(doc(db, 'hostels/azad-bhawan-a'), {
      name: 'Azad Bhawan-A',
      category: 'boys',
      active: true,
    });
    await setDoc(doc(db, 'hostels/shastri-bhawan-a'), {
      name: 'Shastri Bhawan-A',
      category: 'boys',
      active: true,
    });
    await setDoc(doc(db, 'hostels/sarojini-bhawan-a'), {
      name: 'Sarojini Bhawan-A',
      category: 'girls',
      active: true,
    });
    await setDoc(doc(db, 'hostels/closed-bhawan'), {
      name: 'Closed Bhawan',
      category: 'boys',
      active: false,
    });
    await setDoc(doc(db, 'users/alice_first'), {
      uid: 'alice_first',
      nickname: 'Alice',
      accountType: 'email',
      verificationStatus: 'verified',
      hostelCategory: null,
      hostelId: null,
      hostelChangedAt: null,
      role: 'student',
    });
    await setDoc(doc(db, 'users/bob_recent'), {
      uid: 'bob_recent',
      nickname: 'Bob_R',
      accountType: 'email',
      verificationStatus: 'verified',
      hostelCategory: 'boys',
      hostelId: 'azad-bhawan-a',
      hostelChangedAt: Timestamp.fromMillis(Date.now() - 5 * 24 * 60 * 60 * 1000),
      role: 'student',
    });
    await setDoc(doc(db, 'users/carol_old'), {
      uid: 'carol_old',
      nickname: 'Carol_C',
      accountType: 'email',
      verificationStatus: 'verified',
      hostelCategory: 'boys',
      hostelId: 'azad-bhawan-a',
      hostelChangedAt: Timestamp.fromMillis(Date.now() - 31 * 24 * 60 * 60 * 1000),
      role: 'student',
    });
  });
});

after(async () => {
  await testEnv?.cleanup();
});

test('allowed first selection via create (Spark onboarding) and missing hostelChangedAt update', async () => {
  const newDb = testEnv.authenticatedContext('newuser', PARUL_CLAIMS).firestore();
  await assertSucceeds(
    setDoc(doc(newDb, 'users/newuser'), {
      uid: 'newuser',
      nickname: 'Hosteler_1',
      accountType: 'email',
      verificationStatus: 'verified',
      hostelCategory: 'boys',
      hostelId: 'azad-bhawan-a',
      hostelChangedAt: serverTimestamp(),
      role: 'student',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );

  const aliceDb = testEnv.authenticatedContext('alice_first', PARUL_CLAIMS).firestore();
  await assertSucceeds(
    updateDoc(doc(aliceDb, 'users/alice_first'), {
      hostelId: 'azad-bhawan-a',
      hostelCategory: 'boys',
      hostelChangedAt: serverTimestamp(),
    }),
  );
});

test('allowed change after 30 days', async () => {
  const carolDb = testEnv.authenticatedContext('carol_old', PARUL_CLAIMS).firestore();
  await assertSucceeds(
    updateDoc(doc(carolDb, 'users/carol_old'), {
      hostelId: 'shastri-bhawan-a',
      hostelCategory: 'boys',
      hostelChangedAt: serverTimestamp(),
    }),
  );
});

test('denied change before 30 days and denied forged hostelChangedAt', async () => {
  const bobDb = testEnv.authenticatedContext('bob_recent', PARUL_CLAIMS).firestore();
  await assertFails(
    updateDoc(doc(bobDb, 'users/bob_recent'), {
      hostelId: 'shastri-bhawan-a',
      hostelCategory: 'boys',
      hostelChangedAt: serverTimestamp(),
    }),
  );

  const carolDb = testEnv.authenticatedContext('carol_old', PARUL_CLAIMS).firestore();
  await assertFails(
    updateDoc(doc(carolDb, 'users/carol_old'), {
      hostelId: 'shastri-bhawan-a',
      hostelCategory: 'boys',
      hostelChangedAt: Timestamp.fromMillis(Date.now() - 40 * 24 * 60 * 60 * 1000),
    }),
  );
});

test('denied wrong category and denied inactive hostel', async () => {
  const aliceDb = testEnv.authenticatedContext('alice_first', PARUL_CLAIMS).firestore();
  await assertFails(
    updateDoc(doc(aliceDb, 'users/alice_first'), {
      hostelId: 'sarojini-bhawan-a',
      hostelCategory: 'boys',
      hostelChangedAt: serverTimestamp(),
    }),
  );
  await assertFails(
    updateDoc(doc(aliceDb, 'users/alice_first'), {
      hostelId: 'closed-bhawan',
      hostelCategory: 'boys',
      hostelChangedAt: serverTimestamp(),
    }),
  );
});

test('denied writing role, verificationStatus, or updating another user document', async () => {
  const aliceDb = testEnv.authenticatedContext('alice_first', PARUL_CLAIMS).firestore();
  await assertFails(
    updateDoc(doc(aliceDb, 'users/alice_first'), {
      hostelId: 'azad-bhawan-a',
      hostelCategory: 'boys',
      hostelChangedAt: serverTimestamp(),
      role: 'super_admin',
    }),
  );
  await assertFails(
    updateDoc(doc(aliceDb, 'users/alice_first'), {
      verificationStatus: 'verified',
      hostelId: 'azad-bhawan-a',
    }),
  );
  await assertFails(
    updateDoc(doc(aliceDb, 'users/bob_recent'), {
      hostelId: 'shastri-bhawan-a',
      hostelCategory: 'boys',
      hostelChangedAt: serverTimestamp(),
    }),
  );
});

test('students cannot modify the hostels collection directly', async () => {
  const aliceDb = testEnv.authenticatedContext('alice_first', PARUL_CLAIMS).firestore();
  await assertFails(setDoc(doc(aliceDb, 'hostels/fake-hostel'), { name: 'Fake', category: 'boys' }));
});
