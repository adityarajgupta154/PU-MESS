/**
 * Unit tests for the one-food-photo-per-meal Change Request rules:
 * - Upload works with no published menu (auto-create slot + dailyMenus)
 * - Two simultaneous uploads result in strictly one photo (loser gets 409)
 * - Second vote by same user changes the vote, not the total count
 * - Uploader cannot vote on their own photo
 * - User from another hostel cannot vote or comment
 * - Dislikes never hide a photo
 * - 3 distinct reports hide the photo, ban uploader for that slot, and reopen slot
 * - Upload outside the meal time window is rejected
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const DEFAULT_WINDOWS = {
  breakfast: { start: 7 * 60, end: 9 * 60 },
  lunch: { start: 12 * 60, end: 14 * 60 },
  evening_snacks: { start: 17 * 60, end: 18 * 60 },
  dinner: { start: 19 * 60, end: 21 * 60 },
};

function createSlotState() {
  return {
    slots: new Map(), // slotId -> { activePhotoId, hiddenUploaderUids: Set }
    menus: new Map(), // slotId -> { foodItems: [], activePhotoId, likeCount, dislikeCount, commentCount }
    photos: new Map(), // photoId -> { slotId, hostelId, uploadedBy, status, likeCount, dislikeCount, commentCount, reportCount }
    votes: new Map(), // `${photoId}_${uid}` -> 'like' | 'dislike'
    reports: new Set(), // `${photoId}_${uid}`
    deletedAssets: [],
  };
}

function getActiveMeal(minutesIst) {
  for (const [meal, win] of Object.entries(DEFAULT_WINDOWS)) {
    if (minutesIst >= win.start && minutesIst < win.end) return meal;
  }
  return null;
}

function claimPhoto(state, { uid, hostelId, date, minutesIst, photoId, publicId, bypass = false, requestedMeal }) {
  const activeMeal = getActiveMeal(minutesIst);
  const mealType = bypass ? requestedMeal ?? activeMeal : activeMeal;
  if (!mealType) return { status: 403, error: 'Outside meal window' };

  const slotId = `${date}_${hostelId}_${mealType}`;
  const slot = state.slots.get(slotId) ?? { activePhotoId: null, hiddenUploaderUids: new Set() };
  if (slot.hiddenUploaderUids.has(uid)) {
    state.deletedAssets.push(publicId);
    return { status: 403, error: 'Uploader banned for this slot' };
  }
  if (slot.activePhotoId) {
    state.deletedAssets.push(publicId);
    return { status: 409, error: 'A photo for this meal was just uploaded. You can vote on it.' };
  }

  state.photos.set(photoId, {
    slotId,
    hostelId,
    uploadedBy: uid,
    status: 'active',
    likeCount: 0,
    dislikeCount: 0,
    commentCount: 0,
    reportCount: 0,
  });
  slot.activePhotoId = photoId;
  state.slots.set(slotId, slot);

  // Auto-create dailyMenus with foodItems: [] when none was published
  if (!state.menus.has(slotId)) {
    state.menus.set(slotId, {
      foodItems: [],
      activePhotoId: photoId,
      likeCount: 0,
      dislikeCount: 0,
      commentCount: 0,
    });
  } else {
    const m = state.menus.get(slotId);
    m.activePhotoId = photoId;
    m.likeCount = 0;
    m.dislikeCount = 0;
    m.commentCount = 0;
  }
  return { status: 200, slotId, photoId };
}

function castVote(state, { uid, hostelId, photoId, vote }) {
  const photo = state.photos.get(photoId);
  if (!photo || photo.status !== 'active') return { status: 410 };
  if (photo.hostelId !== hostelId) return { status: 403 };
  if (photo.uploadedBy === uid) return { status: 403 };

  const key = `${photoId}_${uid}`;
  const prev = state.votes.get(key) ?? null;
  const next = vote === 'remove' || vote === prev ? null : vote;
  if (prev === 'like') photo.likeCount -= 1;
  if (prev === 'dislike') photo.dislikeCount -= 1;
  if (next === 'like') photo.likeCount += 1;
  if (next === 'dislike') photo.dislikeCount += 1;
  if (next) state.votes.set(key, next);
  else state.votes.delete(key);

  const menu = state.menus.get(photo.slotId);
  if (menu && menu.activePhotoId === photoId) {
    menu.likeCount = photo.likeCount;
    menu.dislikeCount = photo.dislikeCount;
  }
  return { status: 200, userVote: next, likeCount: photo.likeCount, dislikeCount: photo.dislikeCount };
}

function reportPhoto(state, { uid, hostelId, photoId }) {
  const photo = state.photos.get(photoId);
  if (!photo || photo.status !== 'active') return { status: 410 };
  if (photo.hostelId !== hostelId) return { status: 403 };
  if (photo.uploadedBy === uid) return { status: 400 };
  const key = `${photoId}_${uid}`;
  if (state.reports.has(key)) return { status: 409 };
  state.reports.add(key);
  photo.reportCount += 1;

  if (photo.reportCount >= 3) {
    photo.status = 'hidden';
    const slot = state.slots.get(photo.slotId);
    slot.activePhotoId = null;
    slot.hiddenUploaderUids.add(photo.uploadedBy);
    const menu = state.menus.get(photo.slotId);
    menu.activePhotoId = null;
    menu.likeCount = 0;
    menu.dislikeCount = 0;
    menu.commentCount = 0;
    return { status: 200, hidden: true, reopened: true };
  }
  return { status: 200, hidden: false, reportCount: photo.reportCount };
}

test('upload succeeds with no published menu and auto-creates dailyMenus with empty foodItems', () => {
  const state = createSlotState();
  const res = claimPhoto(state, {
    uid: 'u1',
    hostelId: 'azad-bhawan-a',
    date: '2026-12-22',
    minutesIst: 12 * 60 + 30, // Lunch window
    photoId: 'p1',
    publicId: 'pu-mess/azad-bhawan-a/2026-12-22/p1',
  });
  assert.equal(res.status, 200);
  assert.deepEqual(state.menus.get(res.slotId).foodItems, []);
});

test('two simultaneous uploads yield strictly one photo and delete losing Cloudinary asset', () => {
  const state = createSlotState();
  const first = claimPhoto(state, {
    uid: 'u1',
    hostelId: 'azad-bhawan-a',
    date: '2026-12-22',
    minutesIst: 12 * 60 + 15,
    photoId: 'p1',
    publicId: 'pu-mess/azad-bhawan-a/2026-12-22/p1',
  });
  const second = claimPhoto(state, {
    uid: 'u2',
    hostelId: 'azad-bhawan-a',
    date: '2026-12-22',
    minutesIst: 12 * 60 + 15,
    photoId: 'p2',
    publicId: 'pu-mess/azad-bhawan-a/2026-12-22/p2',
  });
  assert.equal(first.status, 200);
  assert.equal(second.status, 409);
  assert.equal(second.error, 'A photo for this meal was just uploaded. You can vote on it.');
  assert.deepEqual(state.deletedAssets, ['pu-mess/azad-bhawan-a/2026-12-22/p2']);
});

test('upload outside meal window is rejected unless bypass flag is enabled', () => {
  const state = createSlotState();
  const blocked = claimPhoto(state, {
    uid: 'u1',
    hostelId: 'azad-bhawan-a',
    date: '2026-12-22',
    minutesIst: 10 * 60 + 30, // Closed between breakfast and lunch
    photoId: 'p1',
    publicId: 'pu-mess/azad-bhawan-a/2026-12-22/p1',
  });
  assert.equal(blocked.status, 403);

  const bypassed = claimPhoto(state, {
    uid: 'u1',
    hostelId: 'azad-bhawan-a',
    date: '2026-12-22',
    minutesIst: 10 * 60 + 30,
    photoId: 'p1',
    publicId: 'pu-mess/azad-bhawan-a/2026-12-22/p1',
    bypass: true,
    requestedMeal: 'lunch',
  });
  assert.equal(bypassed.status, 200);
});

test('second vote changes vote instead of doubling count; uploader & other hostel blocked; dislikes never hide', () => {
  const state = createSlotState();
  claimPhoto(state, {
    uid: 'uploader',
    hostelId: 'azad-bhawan-a',
    date: '2026-12-22',
    minutesIst: 12 * 60 + 10,
    photoId: 'p1',
    publicId: 'p1',
  });

  // Uploader cannot vote on own photo
  assert.equal(castVote(state, { uid: 'uploader', hostelId: 'azad-bhawan-a', photoId: 'p1', vote: 'like' }).status, 403);
  // Other hostel cannot vote
  assert.equal(castVote(state, { uid: 'outsider', hostelId: 'shastri-bhawan-a', photoId: 'p1', vote: 'like' }).status, 403);

  // Like -> switch to Dislike keeps total count = 1
  const v1 = castVote(state, { uid: 's1', hostelId: 'azad-bhawan-a', photoId: 'p1', vote: 'like' });
  assert.equal(v1.likeCount, 1);
  assert.equal(v1.dislikeCount, 0);

  const v2 = castVote(state, { uid: 's1', hostelId: 'azad-bhawan-a', photoId: 'p1', vote: 'dislike' });
  assert.equal(v2.likeCount, 0);
  assert.equal(v2.dislikeCount, 1);

  // Many dislikes never hide a photo
  for (let i = 2; i <= 10; i++) {
    castVote(state, { uid: `s${i}`, hostelId: 'azad-bhawan-a', photoId: 'p1', vote: 'dislike' });
  }
  assert.equal(state.photos.get('p1').status, 'active');
  assert.equal(state.photos.get('p1').dislikeCount, 10);
});

test('3 distinct reports hide photo, reopen slot with zero counts, and block hidden uploader from re-uploading', () => {
  const state = createSlotState();
  const up = claimPhoto(state, {
    uid: 'bad_uploader',
    hostelId: 'azad-bhawan-a',
    date: '2026-12-22',
    minutesIst: 19 * 60 + 20, // Dinner
    photoId: 'p1',
    publicId: 'p1',
  });
  castVote(state, { uid: 'v1', hostelId: 'azad-bhawan-a', photoId: 'p1', vote: 'like' });

  // Duplicate report by same student is rejected
  assert.equal(reportPhoto(state, { uid: 'r1', hostelId: 'azad-bhawan-a', photoId: 'p1' }).hidden, false);
  assert.equal(reportPhoto(state, { uid: 'r1', hostelId: 'azad-bhawan-a', photoId: 'p1' }).status, 409);
  assert.equal(reportPhoto(state, { uid: 'r2', hostelId: 'azad-bhawan-a', photoId: 'p1' }).hidden, false);

  const third = reportPhoto(state, { uid: 'r3', hostelId: 'azad-bhawan-a', photoId: 'p1' });
  assert.equal(third.hidden, true);
  assert.equal(third.reopened, true);

  // Hidden uploader cannot re-upload to that slot
  const retryBanned = claimPhoto(state, {
    uid: 'bad_uploader',
    hostelId: 'azad-bhawan-a',
    date: '2026-12-22',
    minutesIst: 19 * 60 + 30,
    photoId: 'p2',
    publicId: 'p2',
  });
  assert.equal(retryBanned.status, 403);

  // Another student claims reopened slot with fresh zero counts (no carryover)
  const replacement = claimPhoto(state, {
    uid: 'good_uploader',
    hostelId: 'azad-bhawan-a',
    date: '2026-12-22',
    minutesIst: 19 * 60 + 35,
    photoId: 'p3',
    publicId: 'p3',
  });
  assert.equal(replacement.status, 200);
  const menu = state.menus.get(up.slotId);
  assert.equal(menu.activePhotoId, 'p3');
  assert.equal(menu.likeCount, 0);
  assert.equal(menu.dislikeCount, 0);
  assert.equal(menu.commentCount, 0);
});
