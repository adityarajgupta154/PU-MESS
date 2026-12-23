/**
 * Serves the app together with the real `/api/*` handlers against the local emulators.
 *   node tests/e2e/emulator/serve.mjs            Vite dev server
 *   node tests/e2e/emulator/serve.mjs <distDir>  A production build made with .env.emulator values
 * Needs the Auth and Firestore emulators. Cloudinary is faked.
 */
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

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
}

function addApi(server) {
  server.middlewares.use(async (req, res, next) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname === '/__test/reset') {
      await reset();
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
