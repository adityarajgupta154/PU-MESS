/**
 * 100% FREE hourly 72-hour image expiry cleanup & daily orphan reconciliation script.
 * Runs via GitHub Actions cron (`.github/workflows/cleanup-cron.yml`) — zero Firebase Blaze required!
 *
 * Usage:
 *   node scripts/cleanupExpiredImages.mjs --dry-run
 *   node scripts/cleanupExpiredImages.mjs
 *   node scripts/cleanupExpiredImages.mjs --reconcile-orphans
 *
 * Required env vars (stored ONLY in GitHub Actions Secrets):
 *   FIREBASE_SERVICE_ACCOUNT_JSON  (or GOOGLE_APPLICATION_CREDENTIALS)
 *   CLOUDINARY_CLOUD_NAME
 *   CLOUDINARY_API_KEY
 *   CLOUDINARY_API_SECRET
 *   IMAGE_TTL_MINUTES              (optional, default 4320 = 72h LOCKED)
 */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const requireFromFunctions = createRequire(new URL('../functions/package.json', import.meta.url));
const MAX_DELETE_ATTEMPTS_BEFORE_ALERT = 5;

export function getTtlMinutes() {
  const raw = Number(process.env.IMAGE_TTL_MINUTES ?? '4320');
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 4320;
}

export function getBackoffMs(attempts) {
  return Math.min(24, Math.pow(2, Math.max(0, attempts - 1))) * 60 * 60 * 1000;
}

function cloudinaryAuthHeader(apiKey, apiSecret) {
  return `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}`;
}

async function deleteResources(config, publicIds) {
  const params = new URLSearchParams();
  for (const id of publicIds) params.append('public_ids[]', id);
  params.append('invalidate', 'true');

  const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/resources/image/upload?${params.toString()}`;
  const res = await fetch(url, {
    method: 'DELETE',
    headers: { Authorization: cloudinaryAuthHeader(config.apiKey, config.apiSecret) },
  });
  if (!res.ok) {
    throw new Error(`Cloudinary delete_resources failed (${res.status})`);
  }
  return res.json();
}

async function listByPrefix(config, prefix, nextCursor) {
  const params = new URLSearchParams({ prefix, type: 'upload', max_results: '100' });
  if (nextCursor) params.set('next_cursor', nextCursor);
  const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/resources/image/upload?${params.toString()}`;
  const res = await fetch(url, {
    headers: { Authorization: cloudinaryAuthHeader(config.apiKey, config.apiSecret) },
  });
  if (!res.ok) throw new Error(`Cloudinary list failed (${res.status})`);
  return res.json();
}

async function main() {
  if (process.argv.includes('--dry-run')) {
    console.log(
      JSON.stringify(
        {
          mode: 'dry-run',
          ttlMinutes: getTtlMinutes(),
          orphanCutoffHours: getTtlMinutes() / 60 + 8,
          reconcileOrphans: process.argv.includes('--reconcile-orphans'),
        },
        null,
        2,
      ),
    );
    return;
  }

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Missing CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET.');
  }
  const config = { cloudName, apiKey, apiSecret };

  const { initializeApp, cert, getApps } = requireFromFunctions('firebase-admin/app');
  const { getFirestore, FieldValue, Timestamp } = requireFromFunctions('firebase-admin/firestore');

  if (getApps().length === 0) {
    const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (rawJson) {
      const parsed = JSON.parse(rawJson);
      if (typeof parsed.private_key === 'string') {
        parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
      }
      initializeApp({ credential: cert(parsed) });
    } else {
      initializeApp();
    }
  }

  const db = getFirestore();
  const nowMs = Date.now();
  const nowTs = Timestamp.fromMillis(nowMs);

  // 1. Hourly expiry batch (up to 100 expired active + eligible retry docs)
  const [activeExpiredSnap, retrySnap] = await Promise.all([
    db.collection('foodImages').where('status', '==', 'active').where('expiresAt', '<=', nowTs).limit(100).get(),
    db.collection('foodImages').where('status', '==', 'delete_failed').limit(50).get(),
  ]);

  const candidates = [];
  for (const d of activeExpiredSnap.docs) {
    const data = d.data();
    candidates.push({
      id: d.id,
      cloudinaryPublicId: String(data.cloudinaryPublicId ?? ''),
      imageUrl: data.imageUrl,
      menuId: data.menuId,
      deleteAttempts: Number(data.deleteAttempts ?? 0),
    });
  }
  for (const d of retrySnap.docs) {
    const data = d.data();
    const attempts = Number(data.deleteAttempts ?? 0);
    const lastAttemptMs = data.lastAttemptAt instanceof Timestamp ? data.lastAttemptAt.toMillis() : null;
    if (!lastAttemptMs || nowMs >= lastAttemptMs + getBackoffMs(attempts)) {
      candidates.push({
        id: d.id,
        cloudinaryPublicId: String(data.cloudinaryPublicId ?? ''),
        imageUrl: data.imageUrl,
        menuId: data.menuId,
        deleteAttempts: attempts,
      });
    }
  }

  const batchDocs = candidates.slice(0, 100);
  const stats = { attempted: batchDocs.length, deleted: 0, failed: 0, alerted: 0 };

  if (batchDocs.length > 0) {
    try {
      const result = await deleteResources(
        config,
        batchDocs.map((d) => d.cloudinaryPublicId),
      );
      for (const item of batchDocs) {
        const outcome = result.deleted?.[item.cloudinaryPublicId];
        if (outcome === 'deleted' || outcome === 'not_found') {
          await db.collection('foodImages').doc(item.id).delete();
          if (item.menuId) {
            const slotRef = db.collection('photoSlots').doc(item.menuId);
            const slotSnap = await slotRef.get();
            if (slotSnap.exists && slotSnap.data()?.activePhotoId === item.id) {
              await slotRef.update({
                activePhotoId: null,
                status: 'open',
                updatedAt: FieldValue.serverTimestamp(),
              });
            }

            const menuRef = db.collection('dailyMenus').doc(item.menuId);
            const menuSnap = await menuRef.get();
            if (menuSnap.exists) {
              const menuData = menuSnap.data() || {};
              const updates = {};
              if (item.imageUrl && menuData.officialImageUrl === item.imageUrl) {
                updates.officialImageUrl = FieldValue.delete();
              }
              if (menuData.activePhotoId === item.id) {
                updates.activePhotoId = null;
                updates.activePhotoUrl = null;
                updates.activePhotoUploaderUid = null;
                updates.activePhotoUploaderNickname = null;
                updates.activePhotoUploadedAt = null;
                updates.activePhotoExpiresAt = null;
                updates.uploaderReview = null;
                updates.likeCount = 0;
                updates.dislikeCount = 0;
                updates.commentCount = 0;
              }
              if (Object.keys(updates).length > 0) {
                updates.updatedAt = FieldValue.serverTimestamp();
                await menuRef.update(updates);
              }
            }
          }
          stats.deleted += 1;
        } else {
          const attempts = item.deleteAttempts + 1;
          const errMsg = `Unexpected Cloudinary outcome: ${String(outcome ?? 'missing')}`;
          await db.collection('foodImages').doc(item.id).update({
            status: 'delete_failed',
            deleteAttempts: attempts,
            lastError: errMsg,
            lastAttemptAt: FieldValue.serverTimestamp(),
          });
          stats.failed += 1;
          if (attempts >= MAX_DELETE_ATTEMPTS_BEFORE_ALERT) {
            await db.collection('adminAlerts').doc(`img_delete_${item.id}`).set(
              {
                type: 'image_delete_failed',
                imageId: item.id,
                cloudinaryPublicId: item.cloudinaryPublicId,
                deleteAttempts: attempts,
                lastError: errMsg,
                status: 'open',
                updatedAt: FieldValue.serverTimestamp(),
              },
              { merge: true },
            );
            stats.alerted += 1;
          }
        }
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      for (const item of batchDocs) {
        const attempts = item.deleteAttempts + 1;
        await db.collection('foodImages').doc(item.id).update({
          status: 'delete_failed',
          deleteAttempts: attempts,
          lastError: errMsg.slice(0, 400),
          lastAttemptAt: FieldValue.serverTimestamp(),
        });
        stats.failed += 1;
        if (attempts >= MAX_DELETE_ATTEMPTS_BEFORE_ALERT) {
          await db.collection('adminAlerts').doc(`img_delete_${item.id}`).set(
            {
              type: 'image_delete_failed',
              imageId: item.id,
              cloudinaryPublicId: item.cloudinaryPublicId,
              deleteAttempts: attempts,
              lastError: errMsg.slice(0, 400),
              status: 'open',
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true },
          );
          stats.alerted += 1;
        }
      }
    }
  }

  await db.collection('cleanupLogs').add({
    type: 'hourly_expiry_cron',
    ttlMinutes: getTtlMinutes(),
    ...stats,
    ranAt: FieldValue.serverTimestamp(),
  });
  console.log('Hourly cleanup complete:', stats);

  // 2. Daily orphan reconciliation (runs at 03:00 UTC or when --reconcile-orphans is passed)
  const utcHour = new Date(nowMs).getUTCHours();
  if (process.argv.includes('--reconcile-orphans') || utcHour === 3) {
    const cutoffHours = getTtlMinutes() / 60 + 8;
    const cutoffMs = nowMs - cutoffHours * 60 * 60 * 1000;
    let cursor;
    let scanned = 0;
    let deleted = 0;
    let failed = 0;

    do {
      const page = await listByPrefix(config, 'pu-mess/', cursor);
      cursor = page.next_cursor;
      scanned += page.resources.length;
      const oldAssets = page.resources.filter((r) => Date.parse(r.created_at) <= cutoffMs);

      const orphans = [];
      for (const asset of oldAssets) {
        const snap = await db
          .collection('foodImages')
          .where('cloudinaryPublicId', '==', asset.public_id)
          .where('status', '==', 'active')
          .limit(1)
          .get();
        if (snap.empty) orphans.push(asset.public_id);
      }

      if (orphans.length > 0) {
        try {
          const result = await deleteResources(config, orphans);
          for (const id of orphans) {
            if (result.deleted?.[id] === 'deleted' || result.deleted?.[id] === 'not_found') {
              deleted += 1;
            } else {
              failed += 1;
            }
          }
        } catch {
          failed += orphans.length;
        }
      }
    } while (cursor);

    await db.collection('cleanupLogs').add({
      type: 'orphan_reconciliation_cron',
      cutoffHours,
      scanned,
      deleted,
      failed,
      ranAt: FieldValue.serverTimestamp(),
    });
    console.log('Orphan reconciliation complete:', { scanned, deleted, failed });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error('Cleanup failed:', err);
    process.exit(1);
  });
}
