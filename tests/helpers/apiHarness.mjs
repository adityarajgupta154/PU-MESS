/**
 * Runs the real `/api/*` handlers against the Auth + Firestore emulators.
 * Cloudinary is replaced by an in-memory fake, so no account or key is ever needed.
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const AUTH_HOST = (process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099');
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.CLOUDINARY_CLOUD_NAME = 'demo-cloud';
process.env.CLOUDINARY_API_KEY = 'demo-key';
process.env.CLOUDINARY_API_SECRET = 'demo-secret';
process.env.BYPASS_MEAL_WINDOW = 'true';
delete process.env.CLOUDINARY_UPLOAD_PRESET;
delete process.env.ALLOWED_ORIGINS;

export function initAdmin(projectId) {
  if (getApps().length === 0) initializeApp({ projectId });
  return { auth: getAuth(), db: getFirestore() };
}

/** Bundles the TypeScript handlers so plain Node can import them. */
export async function loadHandlers(names) {
  const outdir = path.resolve('node_modules/.cache/pu-mess-api', String(process.pid));
  await build({
    entryPoints: names.map((name) => `api/${name}.ts`),
    outdir,
    outExtension: { '.js': '.mjs' },
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    packages: 'external',
    logLevel: 'error',
  });
  const entries = names.map(async (name) => {
    const module = await import(pathToFileURL(path.join(outdir, `${name}.mjs`)).href);
    return [name, module.default];
  });
  return Object.fromEntries(await Promise.all(entries));
}

/**
 * In-memory Cloudinary Admin API. `assets` maps public_id to its stored format and size.
 * `acceptAnyUpload` treats every id as uploaded, for browser tests that fake the upload itself.
 */
export function installFakeCloudinary({ acceptAnyUpload = false } = {}) {
  const assets = new Map();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : (input.url ?? String(input)));
    if (url.hostname !== 'api.cloudinary.com') return realFetch(input, init);

    if (init.method === 'DELETE') {
      const deleted = {};
      for (const id of url.searchParams.getAll('public_ids[]')) {
        deleted[id] = assets.delete(id) ? 'deleted' : 'not_found';
      }
      return Response.json({ deleted });
    }
    if (url.pathname.endsWith('/image/tags')) return Response.json({});

    const publicId = decodeURIComponent(url.pathname.split('/resources/image/upload/')[1] ?? '');
    const asset = assets.get(publicId) ?? (acceptAnyUpload ? {} : undefined);
    if (!asset) return Response.json({ error: { message: 'Not found' } }, { status: 404 });
    return Response.json({
      public_id: publicId,
      secure_url: `https://res.cloudinary.com/demo-cloud/image/upload/v1/${publicId}.jpg`,
      format: 'jpg',
      bytes: 120_000,
      ...asset,
    });
  };
  return { assets, restore: () => (globalThis.fetch = realFetch) };
}

/** Creates an emulator student and returns a real emulator ID token. */
export async function createStudent({ auth, db }, uid, profile = {}) {
  const email = `${uid}@paruluniversity.ac.in`;
  const password = 'emulator-only-password';
  const verificationStatus = profile.verificationStatus ?? 'verified';
  await auth.createUser({ uid, email, password, emailVerified: true });
  await auth.setCustomUserClaims(uid, {
    role: 'student',
    accountType: 'email',
    verificationStatus: 'verified',
    ...profile.claims,
  });
  await db.doc(`users/${uid}`).set({
    uid,
    email,
    nickname: profile.nickname ?? uid,
    hostelId: profile.hostelId ?? 'shastri-bhawan-a',
    hostelCategory: 'boys',
    role: 'student',
    accountType: 'email',
    verificationStatus,
    verificationLevel: 'domain_verified',
  });
  const res = await fetch(
    `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  const { idToken } = await res.json();
  return { uid, email, password, token: idToken };
}

/** Calls a handler the way Vercel does and returns `{ status, body }`. */
export async function callHandler(handler, token, body) {
  let status = 200;
  let payload;
  const res = {
    setHeader() {},
    end() {},
    status(code) {
      status = code;
      return res;
    },
    json(data) {
      payload = data;
    },
  };
  await handler(
    {
      method: 'POST',
      headers: { authorization: token ? `Bearer ${token}` : undefined },
      socket: { remoteAddress: '127.0.0.1' },
      body,
    },
    res,
  );
  return { status, body: payload };
}

export async function clearFirestore(projectId) {
  await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${projectId}/databases/(default)/documents`,
    { method: 'DELETE' },
  );
}

export async function clearAuth(projectId) {
  await fetch(`http://${AUTH_HOST}/emulator/v1/projects/${projectId}/accounts`, {
    method: 'DELETE',
  });
}
