/**
 * Firestore Rules tests for imageVotes/{imageId}_{uid}, voteShards, and voteBuckets.
 * Run via: npm run test:rules (requires Java 17+ / runs in GitHub Actions CI).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test, { after, before, beforeEach } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Timestamp,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

const PROJECT_ID = 'demo-pu-mess-today-votes';
let testEnv;

before(async () => {
  const rules = fs.readFileSync('firestore.rules', 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules },
  });
});

after(async () => {
  if (testEnv) await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const future = Timestamp.fromMillis(Date.now() + 3600_000);
    const past = Timestamp.fromMillis(Date.now() - 3600_000);

    await setDoc(doc(db, 'users', 'voter_a'), { hostelId: 'azad-bhawan-a', role: 'student' });
    await setDoc(doc(db, 'users', 'uploader_a'), { hostelId: 'azad-bhawan-a', role: 'student' });
    await setDoc(doc(db, 'users', 'outsider_b'), { hostelId: 'shastri-bhawan-a', role: 'student' });
    await setDoc(doc(db, 'users', 'pending_a'), { hostelId: 'azad-bhawan-a', role: 'student' });

    await setDoc(doc(db, 'foodImages', 'img_active'), {
      hostelId: 'azad-bhawan-a',
      uploadedBy: 'uploader_a',
      status: 'active',
      expiresAt: future,
      likeCount: 0,
      dislikeCount: 0,
    });
    await setDoc(doc(db, 'foodImages', 'img_expired'), {
      hostelId: 'azad-bhawan-a',
      uploadedBy: 'uploader_a',
      status: 'active',
      expiresAt: past,
    });
    await setDoc(doc(db, 'foodImages', 'img_hidden'), {
      hostelId: 'azad-bhawan-a',
      uploadedBy: 'uploader_a',
      status: 'hidden',
      expiresAt: future,
    });
  });
});

function verifiedCtx(uid) {
  return testEnv.authenticatedContext(uid, {
    email: `${uid}@paruluniversity.ac.in`,
    email_verified: true,
  });
}

test('verified same-hostel student can create, switch, and delete imageVotes', async () => {
  const db = verifiedCtx('voter_a').firestore();
  const ref = doc(db, 'imageVotes', 'img_active_voter_a');

  await assertSucceeds(
    setDoc(ref, {
      imageId: 'img_active',
      uid: 'voter_a',
      hostelId: 'azad-bhawan-a',
      value: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );

  await assertSucceeds(
    updateDoc(ref, {
      value: -1,
      updatedAt: serverTimestamp(),
    }),
  );

  await assertSucceeds(deleteDoc(ref));
});

test('uploader cannot vote on own photo', async () => {
  const db = verifiedCtx('uploader_a').firestore();
  await assertFails(
    setDoc(doc(db, 'imageVotes', 'img_active_uploader_a'), {
      imageId: 'img_active',
      uid: 'uploader_a',
      hostelId: 'azad-bhawan-a',
      value: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );
});

test('other-hostel student cannot vote', async () => {
  const db = verifiedCtx('outsider_b').firestore();
  await assertFails(
    setDoc(doc(db, 'imageVotes', 'img_active_outsider_b'), {
      imageId: 'img_active',
      uid: 'outsider_b',
      hostelId: 'shastri-bhawan-a',
      value: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );
});

test('pending or unverified user cannot vote', async () => {
  const pendingDb = testEnv
    .authenticatedContext('pending_a', {
      email: 'pending@gmail.com',
      email_verified: true,
      accountType: 'first_year',
      verificationStatus: 'pending',
    })
    .firestore();

  await assertFails(
    setDoc(doc(pendingDb, 'imageVotes', 'img_active_pending_a'), {
      imageId: 'img_active',
      uid: 'pending_a',
      hostelId: 'azad-bhawan-a',
      value: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );

  const unverifiedDb = testEnv
    .authenticatedContext('voter_a', {
      email: 'voter_a@paruluniversity.ac.in',
      email_verified: false,
    })
    .firestore();

  await assertFails(
    setDoc(doc(unverifiedDb, 'imageVotes', 'img_active_voter_a'), {
      imageId: 'img_active',
      uid: 'voter_a',
      hostelId: 'azad-bhawan-a',
      value: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );
});

test('cannot vote on expired or hidden photos, nor write counters/shards', async () => {
  const db = verifiedCtx('voter_a').firestore();

  await assertFails(
    setDoc(doc(db, 'imageVotes', 'img_expired_voter_a'), {
      imageId: 'img_expired',
      uid: 'voter_a',
      hostelId: 'azad-bhawan-a',
      value: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );

  await assertFails(
    setDoc(doc(db, 'imageVotes', 'img_hidden_voter_a'), {
      imageId: 'img_hidden',
      uid: 'voter_a',
      hostelId: 'azad-bhawan-a',
      value: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );

  // Clients cannot write counters, shards, or buckets
  await assertFails(updateDoc(doc(db, 'foodImages', 'img_active'), { likeCount: 999 }));
  await assertFails(setDoc(doc(db, 'foodImages', 'img_active', 'voteShards', '0'), { likes: 99 }));
  await assertFails(
    setDoc(doc(db, 'foodImages', 'img_active', 'voteBuckets', '2026-12-22T06'), { likes: 99 }),
  );
  assert.ok(true);
});
