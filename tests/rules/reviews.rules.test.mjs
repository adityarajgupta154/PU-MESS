/**
 * Firestore Security Rules Tests for single-photo-per-meal model:
 * - Same-hostel students can read photoSlots, active foodImages, photoVotes, visible photoComments
 * - Cross-hostel students are denied reading other hostels' votes/comments/slots/images
 * - Clients can NEVER write directly to photoSlots, photoVotes, photoComments, photoReports, foodImages, or foodReviews
 *
 * Run once Java JDK 17+ is installed (also runs automatically in GitHub Actions CI):
 *   firebase emulators:exec --project demo-pu-mess-today --only firestore "node --test tests/rules/reviews.rules.test.mjs"
 */
import fs from 'node:fs';
import test, { after, before, beforeEach } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import { Timestamp, doc, getDoc, setDoc } from 'firebase/firestore';

let testEnv;
const SLOT_A = '2026-12-22_shastri-bhawan-a_lunch';
const SLOT_B = '2026-12-22_shastri-bhawan-b_lunch';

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
    await setDoc(doc(db, `photoSlots/${SLOT_A}`), {
      slotId: SLOT_A,
      hostelId: 'shastri-bhawan-a',
      activePhotoId: 'photoA',
      status: 'filled',
    });
    await setDoc(doc(db, `photoSlots/${SLOT_B}`), {
      slotId: SLOT_B,
      hostelId: 'shastri-bhawan-b',
      activePhotoId: 'photoB',
      status: 'filled',
    });
    await setDoc(doc(db, 'foodImages/photoA'), {
      slotId: SLOT_A,
      hostelId: 'shastri-bhawan-a',
      status: 'active',
      likeCount: 2,
      dislikeCount: 0,
      commentCount: 1,
      expiresAt: Timestamp.fromMillis(Date.now() + 3600_000),
    });
    await setDoc(doc(db, 'foodImages/photoB'), {
      slotId: SLOT_B,
      hostelId: 'shastri-bhawan-b',
      status: 'active',
      expiresAt: Timestamp.fromMillis(Date.now() + 3600_000),
    });
    await setDoc(doc(db, 'photoVotes/photoA_alice'), {
      photoId: 'photoA',
      hostelId: 'shastri-bhawan-a',
      uid: 'alice',
      vote: 'like',
    });
    await setDoc(doc(db, 'photoComments/photoA_alice'), {
      photoId: 'photoA',
      hostelId: 'shastri-bhawan-a',
      uid: 'alice',
      comment: 'Hot and fresh!',
      status: 'visible',
    });
    for (const [uid, hostelId, slot] of [
      ['alice', 'shastri-bhawan-a', SLOT_A],
      ['bob', 'shastri-bhawan-b', SLOT_B],
    ]) {
      await setDoc(doc(db, `foodReviews/${uid}_${slot}`), {
        uid,
        hostelId,
        menuId: slot,
        taste: 5,
        status: 'visible',
      });
    }
    await setDoc(doc(db, 'photoComments/photoB_bob'), {
      photoId: 'photoB',
      hostelId: 'shastri-bhawan-b',
      uid: 'bob',
      comment: 'Good dal at B',
      status: 'visible',
    });
  });
});

after(async () => {
  await testEnv?.cleanup();
});

test('same-hostel read allowed, cross-hostel read denied, all client writes denied', async () => {
  const aliceDb = testEnv
    .authenticatedContext('alice', {
      email: 'alice@paruluniversity.ac.in',
      email_verified: true,
      accountType: 'email',
      verificationStatus: 'verified',
    })
    .firestore();

  // Allowed same-hostel reads
  await assertSucceeds(getDoc(doc(aliceDb, `photoSlots/${SLOT_A}`)));
  await assertSucceeds(getDoc(doc(aliceDb, 'foodImages/photoA')));
  await assertSucceeds(getDoc(doc(aliceDb, 'photoVotes/photoA_alice')));
  await assertSucceeds(getDoc(doc(aliceDb, 'photoComments/photoA_alice')));

  await assertSucceeds(getDoc(doc(aliceDb, `foodReviews/alice_${SLOT_A}`)));

  // Cross-hostel reads denied
  await assertFails(getDoc(doc(aliceDb, `foodReviews/bob_${SLOT_B}`)));
  await assertFails(getDoc(doc(aliceDb, `photoSlots/${SLOT_B}`)));
  await assertFails(getDoc(doc(aliceDb, 'foodImages/photoB')));
  await assertFails(getDoc(doc(aliceDb, 'photoComments/photoB_bob')));

  // All client direct writes denied (server API is authoritative — prevents spoofing authorNickname)
  await assertFails(setDoc(doc(aliceDb, `photoSlots/${SLOT_A}`), { activePhotoId: null }));
  await assertFails(setDoc(doc(aliceDb, 'photoVotes/photoA_alice'), { vote: 'dislike', uid: 'alice' }));
  await assertFails(
    setDoc(doc(aliceDb, 'photoComments/photoA_alice'), {
      comment: 'hack',
      authorNickname: 'SpoofedAdmin',
    }),
  );
  await assertFails(setDoc(doc(aliceDb, 'photoReports/photoA_alice'), { reason: 'Wrong photo' }));
  await assertFails(setDoc(doc(aliceDb, 'foodImages/photoA'), { likeCount: 999 }));
  await assertFails(setDoc(doc(aliceDb, `foodReviews/alice_${SLOT_A}`), { taste: 5 }));
  await assertFails(setDoc(doc(aliceDb, 'foodReviews/alice_second-review'), { taste: 5 }));

  // Unverified user denied reading comments
  const unverifiedDb = testEnv
    .authenticatedContext('newbie', {
      email: 'newbie@paruluniversity.ac.in',
      email_verified: false,
      accountType: 'email',
      verificationStatus: 'pending',
    })
    .firestore();
  await assertFails(getDoc(doc(unverifiedDb, 'photoComments/photoA_alice')));
});
