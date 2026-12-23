/**
 * Admin action tests on the Auth and Firestore emulators (`npm run test:api`).
 */
import assert from 'node:assert/strict';
import test, { after, before, beforeEach } from 'node:test';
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
const OTHER = 'shastri-bhawan-b';
const DATE = '2026-12-24';
const SLOT = `${DATE}_${HOSTEL}_lunch`;
const MENU = { date: DATE, mealType: 'lunch', hostelIds: [HOSTEL], foodItems: [' Dal ', '', 'Roti'] };

const admin = initAdmin(PROJECT_ID);
const { auth, db } = admin;
let api;
let cloudinary;
let people;

const act = (who, action, body = {}) =>
  callHandler(api['admin-activity'], people[who]?.token, { action, ...body });
const read = async (path) => (await db.doc(path).get()).data();
const audits = async () => (await db.collection('auditLogs').get()).docs.map((d) => d.data());

before(async () => {
  cloudinary = installFakeCloudinary();
  api = await loadHandlers(['admin-activity', 'admin-approvals', 'delete-photo']);
});

beforeEach(async () => {
  await Promise.all([clearFirestore(PROJECT_ID), clearAuth(PROJECT_ID)]);
  const [boss, mod, warden, student] = await Promise.all([
    createStudent(admin, 'boss', { claims: { role: 'super_admin' } }),
    createStudent(admin, 'mod', { claims: { role: 'moderator' } }),
    createStudent(admin, 'warden', { claims: { role: 'hostel_admin', hostelIds: [HOSTEL] } }),
    createStudent(admin, 'student'),
    db.doc(`hostels/${HOSTEL}`).set({ name: 'A', category: 'boys', active: true }),
    db.doc(`hostels/${OTHER}`).set({ name: 'B', category: 'boys', active: true }),
  ]);
  people = { boss, mod, warden, student };
});

after(() => cloudinary.restore());

test('each action is open only to its roles', async () => {
  const allowedFor = {
    save_menu: ['boss', 'warden'],
    delete_menu: ['boss', 'warden'],
    update_meal_config: ['boss', 'warden'],
    resolve_report: ['boss', 'mod'],
    update_hostel: ['boss'],
    set_user_role: ['boss'],
    update_student_status: ['boss'],
    moderate_comment: ['boss'],
    students: ['boss'],
    constructor: ['boss'],
  };
  for (const [action, allowed] of Object.entries(allowedFor)) {
    for (const who of ['boss', 'mod', 'warden', 'student']) {
      const { status } = await act(who, action);
      assert.equal(status === 403, !allowed.includes(who), `${who} ${action} gave ${status}`);
    }
    assert.equal((await act('nobody', action)).status, 401);
  }
});

test('a suspended or demoted admin is refused at once', async () => {
  await new Promise((resolve) => setTimeout(resolve, 1100)); // revocation counts whole seconds
  await act('boss', 'set_user_role', { uid: 'warden', role: 'student' });
  assert.equal((await act('warden', 'save_menu', MENU)).status, 401);

  const suspended = await createStudent(admin, 'sus', {
    claims: { role: 'super_admin', verificationStatus: 'suspended' },
  });
  people.sus = suspended;
  assert.equal((await act('sus', 'save_menu', MENU)).status, 403);
});

test('save_menu writes new menus and leaves a posted photo alone', async () => {
  await db.doc(`dailyMenus/${SLOT}`).set({
    hostelId: HOSTEL,
    date: DATE,
    mealType: 'lunch',
    foodItems: [],
    status: 'available',
    activePhotoId: 'p1',
    likeCount: 4,
  });
  const res = await act('boss', 'save_menu', { ...MENU, hostelIds: [HOSTEL, OTHER] });
  assert.equal(res.status, 200);
  assert.equal(res.body.count, 2);

  const existing = await read(`dailyMenus/${SLOT}`);
  assert.deepEqual(existing.foodItems, ['Dal', 'Roti']);
  assert.equal(existing.activePhotoId, 'p1');
  assert.equal(existing.likeCount, 4);
  const created = await read(`dailyMenus/${DATE}_${OTHER}_lunch`);
  assert.equal(created.createdBy, 'boss');
  assert.equal(created.menuGroupId, existing.menuGroupId);

  const [log] = await audits();
  assert.equal(log.action, 'menu_bulk_saved');
  assert.equal(log.actorRole, 'super_admin');
});

test('a hostel admin manages only the assigned hostels', async () => {
  assert.equal((await act('warden', 'save_menu', MENU)).status, 200);
  const both = { ...MENU, hostelIds: [HOSTEL, OTHER], foodItems: ['Changed'] };
  assert.equal((await act('warden', 'save_menu', both)).status, 403);
  assert.deepEqual((await read(`dailyMenus/${SLOT}`)).foodItems, ['Dal', 'Roti']);
  assert.equal((await act('warden', 'delete_menu', both)).status, 403);
  const times = { hostelId: OTHER, mealType: 'lunch', startTime: '11:00', endTime: '13:00' };
  assert.equal((await act('warden', 'update_meal_config', times)).status, 403);
  assert.equal((await db.collection('mealConfigs').get()).size, 0);
});

test('bad menu input is refused', async () => {
  for (const wrong of [
    { date: '2026-02-31' },
    { mealType: 'brunch' },
    { hostelIds: [] },
    { hostelIds: ['a/b'] },
    { hostelIds: HOSTEL },
    { status: 'gone' },
    { officialImageUrl: 'javascript:alert(1)' },
  ]) {
    const res = await act('boss', 'save_menu', { ...MENU, ...wrong });
    assert.equal(res.status, 400, JSON.stringify(wrong));
  }
  assert.equal((await db.collection('dailyMenus').get()).size, 0);
});

test('delete_menu removes the menu but never a live student photo', async () => {
  await act('boss', 'save_menu', { ...MENU, hostelIds: [HOSTEL, OTHER] });
  await db.doc(`dailyMenus/${SLOT}`).update({ activePhotoId: 'p1', likeCount: 4 });
  const res = await act('boss', 'delete_menu', { ...MENU, hostelIds: [HOSTEL, OTHER] });
  assert.deepEqual(res, { status: 200, body: { count: 2, photosKept: 1 } });
  assert.equal(await read(`dailyMenus/${DATE}_${OTHER}_lunch`), undefined);
  const kept = await read(`dailyMenus/${SLOT}`);
  assert.deepEqual(kept.foodItems, []);
  assert.equal(kept.activePhotoId, 'p1');
  assert.equal(kept.likeCount, 4);
  assert.equal(
    (await act('boss', 'delete_menu', { ...MENU, date: '2026-12-25' })).status,
    404,
  );
});

test('update_meal_config saves valid times only', async () => {
  const times = { hostelId: HOSTEL, mealType: 'lunch', startTime: '11:30', endTime: '13:00' };
  assert.equal((await act('warden', 'update_meal_config', times)).status, 200);
  const saved = await read(`mealConfigs/${HOSTEL}_lunch`);
  assert.equal(saved.startTime, '11:30');
  assert.equal(saved.enabled, true);
  for (const wrong of [{ startTime: '25:00' }, { endTime: '10:00' }, { hostelId: '../x' }]) {
    const res = await act('boss', 'update_meal_config', { ...times, ...wrong });
    assert.equal(res.status, 400);
  }
});

test('update_hostel switches a known hostel off', async () => {
  assert.equal((await act('boss', 'update_hostel', { hostelId: HOSTEL, active: false })).status, 200);
  assert.equal((await read(`hostels/${HOSTEL}`)).active, false);
  assert.equal((await act('boss', 'update_hostel', { hostelId: 'none', active: true })).status, 404);
  assert.equal((await act('boss', 'update_hostel', { hostelId: HOSTEL })).status, 400);
});

test('set_user_role changes claims, profile, and sessions together', async () => {
  const role = { uid: 'student', role: 'hostel_admin', hostelIds: [HOSTEL] };
  assert.equal((await act('boss', 'set_user_role', role)).status, 200);
  const { customClaims } = await auth.getUser('student');
  assert.equal(customClaims.role, 'hostel_admin');
  assert.deepEqual(customClaims.hostelIds, [HOSTEL]);
  assert.equal(customClaims.accountType, 'email');
  assert.equal((await read('users/student')).role, 'hostel_admin');
  assert.ok((await audits()).some((log) => log.action === 'role_updated'));

  await act('boss', 'set_user_role', { uid: 'student', role: 'student', hostelIds: [HOSTEL] });
  assert.deepEqual((await auth.getUser('student')).customClaims.hostelIds, []);
});

test('set_user_role refuses unknown people, hostels, roles, and the own account', async () => {
  const cases = [
    [{ uid: 'ghost', role: 'moderator' }, 404],
    [{ uid: 'student', role: 'owner' }, 400],
    [{ uid: 'student', role: 'hostel_admin' }, 400],
    [{ uid: 'student', role: 'hostel_admin', hostelIds: ['no-such-hostel'] }, 400],
    [{ uid: 'boss', role: 'student' }, 400],
  ];
  for (const [body, expected] of cases) {
    assert.equal((await act('boss', 'set_user_role', body)).status, expected, JSON.stringify(body));
  }
  assert.equal((await auth.getUser('boss')).customClaims.role, 'super_admin');
  assert.equal((await auth.getUser('student')).customClaims.role, 'student');
});

test('a moderator dismisses a report once', async () => {
  await db.doc('reports/r1').set({ status: 'open', targetType: 'image', targetId: 'p1' });
  const dismiss = { reportId: 'r1', resolution: 'dismiss' };
  assert.equal((await act('mod', 'resolve_report', dismiss)).status, 200);
  const report = await read('reports/r1');
  assert.equal(report.status, 'dismissed');
  assert.equal(report.resolvedBy, 'mod');
  assert.equal((await act('mod', 'resolve_report', dismiss)).status, 409);
  const missing = { reportId: 'r2', resolution: 'dismiss' };
  assert.equal((await act('mod', 'resolve_report', missing)).status, 404);
});

test('hiding a reported review also hides its comment', async () => {
  await db.doc('reports/r1').set({ status: 'open', targetType: 'review', targetId: 'rev1' });
  await db.doc('foodReviews/rev1').set({ status: 'visible' });
  await db.doc('foodImages/p1').set({ commentCount: 1 });
  await db.doc('photoComments/c1').set({
    reviewId: 'rev1',
    photoId: 'p1',
    slotId: SLOT,
    status: 'visible',
  });
  const hide = { reportId: 'r1', resolution: 'hide_target' };
  assert.equal((await act('mod', 'resolve_report', hide)).status, 200);
  assert.equal((await read('foodReviews/rev1')).status, 'hidden');
  assert.equal((await read('photoComments/c1')).status, 'hidden');
  assert.equal((await read('foodImages/p1')).commentCount, 0);
  assert.equal((await read('reports/r1')).status, 'resolved');
});

test('removing a reported photo closes every open report about it', async () => {
  await db.doc('foodImages/p1').set({ status: 'active', slotId: SLOT, uploadedBy: 'student' });
  await db.doc('reports/r1').set({ status: 'open', targetType: 'image', targetId: 'p1' });
  await db.doc('reports/r2').set({ status: 'dismissed', targetType: 'image', targetId: 'p1' });
  await db.doc('reports/r3').set({ status: 'open', targetType: 'image', targetId: 'p2' });
  const res = await callHandler(api['delete-photo'], people.mod.token, {
    photoId: 'p1',
    mode: 'hide',
  });
  assert.equal(res.status, 200);
  assert.equal((await read('reports/r1')).status, 'resolved');
  assert.equal((await read('reports/r1')).resolution, 'hide_target');
  assert.equal((await read('reports/r2')).status, 'dismissed');
  assert.equal((await read('reports/r3')).status, 'open');
});

test('an allowlist upload without names keeps the names already stored', async () => {
  const upload = (rows) =>
    callHandler(api['admin-approvals'], people.boss.token, { action: 'upload_allowlist', rows });
  await upload([{ enrollmentNumber: '26UG900001', name: 'Demo Name' }]);
  const res = await upload([{ enrollmentNumber: '26ug900001' }, { enrollmentNumber: 'x' }]);
  assert.equal(res.body.added, 1);
  assert.equal((await read('enrollmentAllowlist/26UG900001')).name, 'Demo Name');
});
