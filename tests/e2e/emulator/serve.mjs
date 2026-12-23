/**
 * Serves the app together with the real `/api/*` handlers against the local emulators.
 *   node tests/e2e/emulator/serve.mjs            Vite dev server
 *   node tests/e2e/emulator/serve.mjs <distDir>  A production build made with `npm run build:emulator`
 * Needs the Auth and Firestore emulators. Cloudinary is faked.
 */
import { Timestamp } from 'firebase-admin/firestore';
import { createServer, preview } from 'vite';
import {
  clearAuth,
  clearFirestore,
  createStudent,
  initAdmin,
  installFakeCloudinary,
  loadHandlers,
} from '../../helpers/apiHarness.mjs';

const PROJECT_ID = 'demo-pu-mess-today';
const PORT = 5173; // The API only accepts this local origin.
const HOSTEL = 'shastri-bhawan-a';
const distDir = process.argv[2];

const admin = initAdmin(PROJECT_ID);
installFakeCloudinary({ acceptAnyUpload: true });
const handlers = await loadHandlers([
  'auth-sync',
  'sign-upload',
  'register-image',
  'comment-photo',
  'vote-photo',
  'report-photo',
  'delete-photo',
  'admin-activity',
  'admin-approvals',
]);

async function reset() {
  await Promise.all([clearFirestore(PROJECT_ID), clearAuth(PROJECT_ID)]);
  const { db } = admin;
  await db.doc(`hostels/${HOSTEL}`).set({
    name: 'Shastri Bhawan-A',
    category: 'boys',
    isPG: false,
    active: true,
    sortOrder: 1,
  });
  const windows = {
    breakfast: ['07:00', '08:00'],
    lunch: ['11:00', '13:30'],
    dinner: ['19:00', '20:00'],
  };
  for (const [mealType, [startTime, endTime]] of Object.entries(windows)) {
    await db.doc(`mealConfigs/${HOSTEL}_${mealType}`).set({
      hostelId: HOSTEL,
      mealType,
      startTime,
      endTime,
      enabled: true,
    });
  }
  await createStudent(admin, 'asha', { nickname: 'Asha' });
  await createStudent(admin, 'bharat', { nickname: 'Bharat' });
}

/** Fills today's dinner with a photo, a review, votes, and comments, and the admin lists. */
async function seedDemo() {
  const { db } = admin;
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const slotId = `${date}_${HOSTEL}_dinner`;
  const imageUrl = 'https://res.cloudinary.com/demo-cloud/image/upload/v1/demo.jpg';
  const expiresAt = Timestamp.fromMillis(Date.now() + 72 * 3_600_000);
  const base = {
    slotId,
    hostelId: HOSTEL,
    status: 'visible',
    authorVerified: true,
    helpfulCount: 0,
  };
  const ratings = { taste: 5, appearance: 4, freshness: 4 };
  const batch = db.batch();
  batch.set(db.doc('foodImages/demo-photo'), {
    slotId,
    menuId: slotId,
    hostelId: HOSTEL,
    date,
    mealType: 'dinner',
    imageUrl,
    cloudinaryPublicId: 'demo',
    uploadedBy: 'bharat',
    authorNickname: 'Bharat',
    authorVerified: true,
    uploadedAt: Timestamp.now(),
    expiresAt,
    status: 'active',
    likeCount: 9,
    dislikeCount: 3,
    commentCount: 45,
    reportCount: 0,
  });
  batch.set(db.doc(`photoSlots/${slotId}`), {
    slotId,
    hostelId: HOSTEL,
    activePhotoId: 'demo-photo',
    status: 'filled',
  });
  batch.set(db.doc(`dailyMenus/${slotId}`), {
    hostelId: HOSTEL,
    date,
    mealType: 'dinner',
    foodItems: ['Dal tadka', 'Roti', 'Jeera rice'],
    status: 'available',
    activePhotoId: 'demo-photo',
    activePhotoUrl: imageUrl,
    activePhotoUploaderUid: 'bharat',
    activePhotoUploaderNickname: 'Bharat',
    activePhotoUploadedAt: Timestamp.now(),
    activePhotoExpiresAt: expiresAt,
    uploaderReview: { overall: 4.3, snippet: 'Hot dal and soft roti today' },
    likeCount: 9,
    dislikeCount: 3,
    commentCount: 45,
  });
  // Only dinner is served, so "today's reviews" opens it at any time of day.
  for (const mealType of ['breakfast', 'lunch']) {
    batch.set(db.doc(`mealConfigs/${HOSTEL}_${mealType}`), {
      hostelId: HOSTEL,
      mealType,
      enabled: false,
    });
  }
  for (let i = 0; i < 45; i++) {
    const uploader = i === 0;
    batch.set(db.doc(`photoComments/demo-photo_${uploader ? 'bharat' : `student${i}`}`), {
      ...base,
      photoId: 'demo-photo',
      uid: uploader ? 'bharat' : `student${i}`,
      authorNickname: uploader ? 'Bharat' : `Hosteler${100 + i}`,
      isUploaderReview: uploader,
      photoExpiresAt: expiresAt,
      photoThumbnailUrl: uploader ? imageUrl : null,
      ...(uploader ? { ratings } : {}),
      comment: uploader
        ? 'Hot dal and soft roti today'
        : `Comment ${i}: fresh food, good portion size.`,
      createdAt: Timestamp.fromMillis(Date.now() - i * 60_000),
      updatedAt: Timestamp.fromMillis(Date.now() - i * 60_000),
      editableUntil: Timestamp.fromMillis(Date.now() - 1000),
    });
  }
  // An admin, first-year students waiting for approval, and older photos.
  await createStudent(admin, 'warden', {
    nickname: 'Warden',
    claims: { role: 'super_admin' },
  });
  await createStudent(admin, 'keeper', {
    nickname: 'Keeper',
    claims: { role: 'hostel_admin', hostelIds: [HOSTEL] },
  });
  for (let i = 0; i < 60; i++) {
    batch.set(db.doc(`users/fresher${i}`), {
      uid: `fresher${i}`,
      email: `fresher${i}@example.com`,
      nickname: `Fresher${i}`,
      fullName: `First Year ${i}`,
      enrollmentNumber: `26ug9${String(i).padStart(5, '0')}`,
      hostelId: HOSTEL,
      role: 'student',
      verificationStatus: 'pending',
    });
    batch.set(db.doc(`foodImages/old-photo-${i}`), {
      ...base,
      imageUrl,
      mealType: 'lunch',
      uploadedBy: 'bharat',
      authorNickname: 'Bharat',
      uploadedAt: Timestamp.fromMillis(Date.now() - (i + 1) * 3_600_000),
      expiresAt,
      status: 'hidden',
      likeCount: i,
      dislikeCount: 2,
      commentCount: 1,
      reportCount: 0,
    });
  }
  for (const [i, reason] of ['Not mess food', 'Wrong meal'].entries()) {
    batch.set(db.doc(`reports/demo-report-${i}`), {
      reporterUid: 'asha',
      hostelId: HOSTEL,
      targetType: 'image',
      targetId: `old-photo-${i}`,
      reason,
      note: '',
      status: 'open',
      createdAt: Timestamp.fromMillis(Date.now() - i * 60_000),
    });
  }
  await batch.commit();
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
}

function addApi(server) {
  server.middlewares.use(async (req, res, next) => {
    const { pathname, searchParams } = new URL(req.url, 'http://localhost');
    if (pathname === '/__test/reset') {
      await reset();
      if (searchParams.has('demo')) await seedDemo();
      res.end('ok');
      return;
    }
    const handler = handlers[pathname.replace('/api/', '')];
    if (!pathname.startsWith('/api/') || !handler) return next();
    req.body = await readBody(req);
    res.status = (code) => {
      res.statusCode = code;
      return res;
    };
    res.json = (data) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(data));
    };
    await handler(req, res);
  });
}

Object.assign(process.env, {
  VITE_USE_FIREBASE_EMULATORS: 'true',
  VITE_BYPASS_MEAL_WINDOW: 'true',
});
const options = { host: '127.0.0.1', port: PORT, strictPort: true };
const plugins = [{ name: 'local-api', configureServer: addApi, configurePreviewServer: addApi }];

await reset();
if (distDir) {
  await preview({ preview: options, build: { outDir: distDir }, plugins });
} else {
  await (await createServer({ server: options, plugins })).listen();
}
console.log(`Ready on http://127.0.0.1:${PORT}`);
