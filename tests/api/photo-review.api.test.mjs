/**
 * Photo + review API tests on the Auth and Firestore emulators (`npm run test:api`).
 */
import assert from 'node:assert/strict';
import test, { after, before, beforeEach } from 'node:test';
import { Timestamp } from 'firebase-admin/firestore';
import {
  callHandler,
  clearAuth,
  clearFirestore,
  createStudent,
  initAdmin,
  installFakeCloudinary,
  loadHandlers,
} from '../helpers/apiHarness.mjs';

const PROJECT_ID = 'demo-pu-mess-today';
const HOSTEL = 'shastri-bhawan-a';
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const SLOT = `${TODAY}_${HOSTEL}_lunch`;
const REVIEW = { taste: 5, appearance: 4, freshness: 3, comment: 'Hot and fresh.\nGood portion.' };

const admin = initAdmin(PROJECT_ID);
const { db } = admin;
let api;
let cloudinary;
let alice;
let photoNumber = 0;

const register = (student, extra = {}, handler = api['register-image']) => {
  const publicId = extra.publicId ?? `pu-mess/${HOSTEL}/${TODAY}/photo_${++photoNumber}`;
  if (!extra.publicId) cloudinary.assets.set(publicId, {});
  return callHandler(handler, student.token, { mealType: 'lunch', ...extra, publicId }).then(
    (result) => ({ ...result, publicId }),
  );
};
const saveReview = (student, body) => callHandler(api['comment-photo'], student.token, body);
const read = async (path) => (await db.doc(path).get()).data();
const count = async (collection) => (await db.collection(collection).get()).size;

before(async () => {
  cloudinary = installFakeCloudinary();
  api = await loadHandlers([
    'register-image',
    'comment-photo',
    'delete-photo',
    'report-photo',
    'auth-sync',
    'admin-activity',
  ]);
});

beforeEach(async () => {
  await Promise.all([clearFirestore(PROJECT_ID), clearAuth(PROJECT_ID)]);
  cloudinary.assets.clear();
  alice = await createStudent(admin, 'alice', { nickname: 'Alice' });
});

after(() => cloudinary.restore());

test('one request creates the photo and the review, linked to each other', async () => {
  const before = Date.now();
  const res = await register(alice, { review: REVIEW });
  assert.equal(res.status, 200);
  assert.equal(res.body.review.saved, true);

  const photo = await read(`foodImages/${res.body.imageId}`);
  const review = await read(`foodReviews/alice_${SLOT}`);
  const comment = await read(`photoComments/${res.body.imageId}_alice`);
  const menu = await read(`dailyMenus/${SLOT}`);

  assert.equal(photo.reviewId, `alice_${SLOT}`);
  assert.equal(photo.commentCount, 1);
  const ttlHours = (photo.expiresAt.toMillis() - before) / 3_600_000;
  assert.ok(ttlHours >= 72 && ttlHours < 72.1, `expiry should be 72h, got ${ttlHours}`);

  assert.equal(review.imageId, res.body.imageId);
  assert.equal(review.authorNickname, 'Alice');
  assert.equal(review.authorVerified, true);
  assert.equal(review.overall, 4);
  assert.equal(comment.isUploaderReview, true);
  assert.deepEqual(comment.ratings, { taste: 5, appearance: 4, freshness: 3, overall: 4 });
  assert.deepEqual(menu.uploaderReview, { overall: 4, snippet: 'Hot and fresh.' });
});

test('photo-only post still works and creates no review', async () => {
  const res = await register(alice);
  assert.equal(res.status, 200);
  assert.equal(res.body.review, null);
  assert.equal((await read(`foodImages/${res.body.imageId}`)).reviewId, null);
  assert.equal(await count('foodReviews'), 0);
  assert.equal(await count('photoComments'), 0);
});

test('pending, suspended, other-hostel, and signed-out callers are refused', async () => {
  const pending = await createStudent(admin, 'pending', { verificationStatus: 'pending' });
  const suspended = await createStudent(admin, 'suspended', { verificationStatus: 'suspended' });
  const outsider = await createStudent(admin, 'outsider', { hostelId: 'tagore-bhawan-a' });
  for (const student of [pending, suspended, outsider]) {
    assert.equal((await register(student, { review: REVIEW })).status, 403, student.uid);
  }
  assert.equal((await register({ token: '' }, { review: REVIEW })).status, 401);
  assert.equal(await count('foodImages'), 0);
  assert.equal(await count('foodReviews'), 0);
});

test('an invalid review saves neither the photo nor the review', async () => {
  const invalid = [
    { ...REVIEW, taste: 6 },
    { ...REVIEW, taste: 0 },
    { ...REVIEW, freshness: 2.5 },
    { ...REVIEW, appearance: '4' },
    { ...REVIEW, comment: 'x'.repeat(501) },
    { ...REVIEW, comment: 'what the fuck' },
    'five stars',
  ];
  for (const review of invalid) {
    const res = await register(alice, { review });
    assert.equal(res.status, 400, JSON.stringify(review).slice(0, 60));
    assert.equal(cloudinary.assets.has(res.publicId), false, 'the unused upload is removed');
  }
  assert.equal(await count('foodImages'), 0);
  assert.equal(await count('photoSlots'), 0);
  assert.equal(await count('foodReviews'), 0);
});

test('a second student cannot take the slot, and their review is not saved', async () => {
  await register(alice, { review: REVIEW });
  const bob = await createStudent(admin, 'bob');
  const res = await register(bob, { review: REVIEW });
  assert.equal(res.status, 409);
  assert.equal(await count('foodReviews'), 1);
  assert.equal(await count('foodImages'), 1);
});

test('two students posting at the same moment create exactly one photo and one review', async () => {
  const bob = await createStudent(admin, 'bob');
  const results = await Promise.all([
    register(alice, { review: REVIEW }),
    register(bob, { review: REVIEW }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  assert.equal(await count('foodImages'), 1);
  assert.equal(await count('foodReviews'), 1);
});

test('sending the same photo again is safe and never removes it', async () => {
  const first = await register(alice, { review: REVIEW });
  const again = await register(alice, { review: REVIEW, publicId: first.publicId });
  assert.equal(again.status, 200);
  assert.equal(again.body.imageId, first.body.imageId);
  assert.equal(again.body.review.saved, true);

  const bob = await createStudent(admin, 'bob');
  assert.equal((await register(bob, { publicId: first.publicId })).status, 403);
  await register(alice, { publicId: first.publicId, review: { taste: 99 } });
  assert.equal(cloudinary.assets.has(first.publicId), true);
  assert.equal(await count('foodImages'), 1);
});

test('reposting the same meal updates the one review instead of adding another', async () => {
  const first = await register(alice, { review: REVIEW });
  const removed = await callHandler(api['delete-photo'], alice.token, {
    photoId: first.body.imageId,
    mode: 'self',
  });
  assert.equal(removed.status, 200);
  assert.equal((await read(`dailyMenus/${SLOT}`)).uploaderReview, null);

  const second = await register(alice, { review: { ...REVIEW, taste: 1, comment: 'Cold now' } });
  assert.equal(second.body.review.edited, true);
  assert.equal(await count('foodReviews'), 1);
  const review = await read(`foodReviews/alice_${SLOT}`);
  assert.equal(review.taste, 1);
  assert.equal(review.imageId, second.body.imageId);
  assert.equal(await count('photoComments'), 1);
});

test('after 30 minutes the review is locked but the new photo is kept', async () => {
  await db.doc(`foodReviews/alice_${SLOT}`).set({
    uid: 'alice',
    menuId: SLOT,
    hostelId: HOSTEL,
    ...REVIEW,
    status: 'visible',
    editableUntil: Timestamp.fromMillis(Date.now() - 1000),
  });
  const res = await register(alice, { review: { ...REVIEW, taste: 1 } });
  assert.equal(res.status, 200);
  assert.equal(res.body.review.saved, false);
  assert.equal(res.body.review.code, 'locked');
  assert.equal((await read(`foodReviews/alice_${SLOT}`)).taste, 5);
  assert.equal((await read(`foodImages/${res.body.imageId}`)).status, 'active');
});

test('a skipped review can be added later, once, and only by the uploader', async () => {
  const { body } = await register(alice);
  const photoId = body.imageId;
  const bob = await createStudent(admin, 'bob');
  assert.equal((await saveReview(bob, { photoId, review: REVIEW })).status, 403);

  const stars = { ...REVIEW, comment: '' };
  assert.equal((await saveReview(alice, { photoId, review: stars })).status, 200);
  const edit = await saveReview(alice, { photoId, review: { ...REVIEW, taste: 2 } });
  assert.equal(edit.status, 200);
  assert.equal(edit.body.edited, true);

  assert.equal(await count('foodReviews'), 1);
  assert.equal((await read(`foodImages/${photoId}`)).commentCount, 1);
  assert.equal((await read(`foodReviews/alice_${SLOT}`)).taste, 2);
  assert.equal((await read(`dailyMenus/${SLOT}`)).uploaderReview.snippet, 'Hot and fresh.');
});

test('a plain text edit keeps the review and the dashboard line in step', async () => {
  const { body } = await register(alice, { review: REVIEW });
  const res = await saveReview(alice, { photoId: body.imageId, comment: 'Went cold later' });
  assert.equal(res.status, 200);
  assert.equal((await read(`foodReviews/alice_${SLOT}`)).comment, 'Went cold later');
  assert.deepEqual((await read(`dailyMenus/${SLOT}`)).uploaderReview, {
    overall: 4,
    snippet: 'Went cold later',
  });
});

test('other students can still leave a plain comment', async () => {
  const { body } = await register(alice, { review: REVIEW });
  const bob = await createStudent(admin, 'bob');
  assert.equal((await saveReview(bob, { photoId: body.imageId, comment: '' })).status, 400);
  assert.equal((await saveReview(bob, { photoId: body.imageId, comment: 'Agreed' })).status, 200);
  assert.equal((await read(`foodImages/${body.imageId}`)).commentCount, 2);
  assert.equal(await count('foodReviews'), 1);
});

test('hiding the review through moderation also hides it on the dashboard and locks it', async () => {
  const { body } = await register(alice, { review: REVIEW });
  const mod = await createStudent(admin, 'mod', { claims: { role: 'super_admin' } });
  const moderate = (mode) =>
    callHandler(api['admin-activity'], mod.token, {
      action: 'moderate_comment',
      commentId: `${body.imageId}_alice`,
      mode,
    });
  assert.equal((await moderate('hide')).status, 200);
  assert.equal((await read(`foodReviews/alice_${SLOT}`)).status, 'hidden');
  assert.equal((await read(`dailyMenus/${SLOT}`)).uploaderReview, null);
  assert.equal((await saveReview(alice, { photoId: body.imageId, review: REVIEW })).status, 403);

  assert.equal((await moderate('restore')).status, 200);
  assert.equal((await read(`dailyMenus/${SLOT}`)).uploaderReview.snippet, 'Hot and fresh.');
});

test('three reports hide the photo and clear its review from the dashboard', async () => {
  const { body } = await register(alice, { review: REVIEW });
  for (const uid of ['r1', 'r2', 'r3']) {
    const reporter = await createStudent(admin, uid);
    const res = await callHandler(api['report-photo'], reporter.token, {
      photoId: body.imageId,
      reason: 'Wrong photo',
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  }
  const menu = await read(`dailyMenus/${SLOT}`);
  assert.equal(menu.activePhotoId, null);
  assert.equal(menu.uploaderReview, null);
});
