import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from './_lib/firebaseAdmin.js';
import {
  assertRateLimit,
  enforceAllowedOrigin,
  isSafeDocId,
  parseBody,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/auth.js';
import { deleteCloudinaryResources, getCloudinaryConfig } from './_lib/cloudinary.js';
import { getIstDateKey } from './_lib/mealWindow.js';
import { buildUploaderReviewSummary } from './_lib/review.js';

interface IdentityRecord {
  uid: string;
  email: string;
  displayName: string;
  nickname: string;
  enrollmentNumber: string;
  hostelId: string;
  verificationStatus: string;
  disabled: boolean;
  lastActiveMs: number | null;
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return 0;
}

async function writeAuditLog(
  actorUid: string,
  action: string,
  targetType: string,
  targetId: string,
  summary: string,
) {
  await getAdminDb()
    .collection('auditLogs')
    .add({
      actorUid,
      actorRole: 'super_admin',
      action,
      targetType,
      targetId,
      summary,
      timestamp: FieldValue.serverTimestamp(),
    })
    .catch(() => undefined);
}

async function loadIdentityMap(): Promise<Map<string, IdentityRecord>> {
  const db = getAdminDb();
  const auth = getAdminAuth();
  const map = new Map<string, IdentityRecord>();

  const listAllUsers = async () => {
    const all: Awaited<ReturnType<typeof auth.listUsers>>['users'] = [];
    let pageToken: string | undefined;
    let pages = 0;
    do {
      const res = await auth.listUsers(1000, pageToken).catch(() => ({ users: [], pageToken: undefined }));
      all.push(...res.users);
      pageToken = res.pageToken;
      pages += 1;
    } while (pageToken && pages < 10);
    return all;
  };

  const [usersSnap, authUsers] = await Promise.all([
    db.collection('users').limit(1000).get(),
    listAllUsers(),
  ]);

  const userDocs = new Map<string, Record<string, unknown>>();
  for (const d of usersSnap.docs) {
    userDocs.set(d.id, d.data());
  }

  for (const u of authUsers) {
    const doc = userDocs.get(u.uid) ?? {};
    map.set(u.uid, {
      uid: u.uid,
      email: u.email ?? '',
      displayName: u.displayName ?? '',
      nickname: typeof doc.nickname === 'string' ? doc.nickname : u.displayName ?? 'Student',
      enrollmentNumber:
        typeof doc.enrollmentNumber === 'string'
          ? doc.enrollmentNumber
          : u.email?.endsWith('@enroll.pumess.internal')
            ? u.email.replace('@enroll.pumess.internal', '').toUpperCase()
            : '',
      hostelId: typeof doc.hostelId === 'string' ? doc.hostelId : '',
      verificationStatus: String(
        doc.verificationStatus ?? (u.disabled ? 'suspended' : u.emailVerified ? 'verified' : 'pending'),
      ),
      disabled: Boolean(u.disabled),
      lastActiveMs: u.metadata.lastSignInTime ? Date.parse(u.metadata.lastSignInTime) : null,
    });
  }

  // Include any users/{uid} doc not returned in listUsers
  for (const [uid, doc] of userDocs.entries()) {
    if (!map.has(uid)) {
      map.set(uid, {
        uid,
        email: typeof doc.email === 'string' ? doc.email : '',
        displayName: '',
        nickname: typeof doc.nickname === 'string' ? doc.nickname : 'Student',
        enrollmentNumber: typeof doc.enrollmentNumber === 'string' ? doc.enrollmentNumber : '',
        hostelId: typeof doc.hostelId === 'string' ? doc.hostelId : '',
        verificationStatus: String(doc.verificationStatus ?? 'pending'),
        disabled: doc.verificationStatus === 'suspended',
        lastActiveMs: null,
      });
    }
  }

  return map;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (!enforceAllowedOrigin(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const authHeader = req.headers.authorization;
    const rawToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
    if (!rawToken) {
      return sendJson(res, 401, { error: 'Missing Authorization token.' });
    }

    let decoded;
    try {
      decoded = await getAdminAuth().verifyIdToken(rawToken, true);
    } catch {
      return sendJson(res, 401, { error: 'Invalid or expired admin session.' });
    }

    // Strict server-side custom claim enforcement (never trust users/{uid}.role)
    if (decoded.role !== 'super_admin') {
      return sendJson(res, 403, { error: 'Super Admin privileges required.' });
    }

    const allowed = await assertRateLimit('admin_activity_uid', decoded.uid, 120, 3600);
    if (!allowed) {
      return sendJson(res, 429, { error: 'Too many admin requests. Please slow down.' });
    }

    const body = parseBody<{
      action?: string;
      commentId?: string;
      photoId?: string;
      uid?: string;
      mode?: string;
      status?: 'suspend' | 'reactivate';
    }>(req);

    const db = getAdminDb();
    const actorUid = decoded.uid;
    const action = String(body.action ?? 'overview');

    if (action === 'overview') {
      const todayKey = getIstDateKey();
      const [commentsSnap, photosSnap, reportsSnap, menusSnap] = await Promise.all([
        db.collection('photoComments').limit(500).get(),
        db.collection('foodImages').limit(500).get(),
        db.collection('reports').where('status', '==', 'open').get(),
        db.collection('dailyMenus').where('date', '==', todayKey).get(),
      ]);

      const todayComments = commentsSnap.docs.filter((d) =>
        String(d.data().slotId ?? '').startsWith(todayKey),
      ).length;
      const totalPhotos = photosSnap.size;
      const activeImages = photosSnap.docs.filter((d) => d.data().status === 'active').length;
      const failedDeletions = photosSnap.docs.filter(
        (d) => d.data().status === 'delete_failed',
      ).length;

      const topMeals = menusSnap.docs
        .map((d) => {
          const m = d.data();
          const likes = Number(m.likeCount ?? 0);
          const dislikes = Number(m.dislikeCount ?? 0);
          const total = likes + dislikes;
          return {
            id: d.id,
            hostelId: String(m.hostelId ?? ''),
            mealType: String(m.mealType ?? ''),
            likeCount: likes,
            dislikeCount: dislikes,
            totalVotes: total,
            likePercent: total > 0 ? Math.round((likes / total) * 100) : 0,
          };
        })
        .filter((m) => m.totalVotes > 0)
        .sort((a, b) => b.likePercent - a.likePercent || b.totalVotes - a.totalVotes)
        .slice(0, 5);

      await writeAuditLog(actorUid, 'read_overview', 'admin', 'overview', 'Viewed admin overview.');
      return sendJson(res, 200, {
        todayComments,
        totalPhotos,
        activeImages,
        pendingReports: reportsSnap.size,
        failedDeletions,
        topMeals,
      });
    }

    if (action === 'comments') {
      const [identityMap, snap] = await Promise.all([
        loadIdentityMap(),
        db.collection('photoComments').orderBy('createdAt', 'desc').limit(300).get(),
      ]);
      const items = snap.docs.map((d) => {
        const c = d.data();
        const idn = identityMap.get(String(c.uid ?? ''));
        return {
          id: d.id,
          photoId: String(c.photoId ?? ''),
          slotId: String(c.slotId ?? ''),
          hostelId: String(c.hostelId ?? ''),
          mealType: String(c.slotId ?? '').split('_').slice(2).join('_'),
          uid: String(c.uid ?? ''),
          authorNickname: String(c.authorNickname ?? idn?.nickname ?? 'Student'),
          authorName: idn?.displayName ?? '',
          authorEmail: idn?.email ?? '',
          authorEnrollment: idn?.enrollmentNumber ?? '',
          comment: String(c.comment ?? ''),
          status: String(c.status ?? 'visible'),
          createdAtMs: toMs(c.createdAt),
        };
      });
      await writeAuditLog(
        actorUid,
        'read_comments_pii',
        'photoComments',
        'list',
        `Viewed ${items.length} comments with identities.`,
      );
      return sendJson(res, 200, { items });
    }

    if (action === 'photos') {
      const [identityMap, snap] = await Promise.all([
        loadIdentityMap(),
        db.collection('foodImages').orderBy('uploadedAt', 'desc').limit(300).get(),
      ]);
      const items = snap.docs.map((d) => {
        const p = d.data();
        const uid = String(p.uploadedBy ?? '');
        const idn = identityMap.get(uid);
        return {
          id: d.id,
          slotId: String(p.slotId ?? p.menuId ?? ''),
          hostelId: String(p.hostelId ?? ''),
          mealType: String(p.mealType ?? ''),
          imageUrl: String(p.imageUrl ?? ''),
          uid,
          uploaderNickname: String(p.authorNickname ?? idn?.nickname ?? 'Student'),
          uploaderEmail: idn?.email ?? '',
          uploaderEnrollment: idn?.enrollmentNumber ?? '',
          uploadedAtMs: toMs(p.uploadedAt),
          expiresAtMs: toMs(p.expiresAt),
          likeCount: Number(p.likeCount ?? 0),
          dislikeCount: Number(p.dislikeCount ?? 0),
          commentCount: Number(p.commentCount ?? 0),
          reportCount: Number(p.reportCount ?? 0),
          status: String(p.status ?? 'active'),
        };
      });
      await writeAuditLog(
        actorUid,
        'read_photos_pii',
        'foodImages',
        'list',
        `Viewed ${items.length} photos with uploader identities.`,
      );
      return sendJson(res, 200, { items });
    }

    if (action === 'votes') {
      const [identityMap, imageVotesSnap, legacyVotesSnap, photosSnap] = await Promise.all([
        loadIdentityMap(),
        db.collection('imageVotes').orderBy('updatedAt', 'desc').limit(400).get(),
        db.collection('photoVotes').orderBy('updatedAt', 'desc').limit(200).get(),
        db.collection('foodImages').limit(400).get(),
      ]);
      const photoMap = new Map<string, Record<string, unknown>>();
      for (const p of photosSnap.docs) photoMap.set(p.id, p.data());

      const seen = new Set<string>();
      const mapVote = (d: FirebaseFirestore.QueryDocumentSnapshot, isLegacy: boolean) => {
        const v = d.data();
        const uid = String(v.uid ?? '');
        const photoId = String((isLegacy ? v.photoId : v.imageId) ?? v.photoId ?? '');
        const key = `${photoId}_${uid}`;
        if (seen.has(key)) return null;
        seen.add(key);
        const idn = identityMap.get(uid);
        const photo = photoMap.get(photoId) ?? {};
        const voteLabel = isLegacy
          ? String(v.vote ?? '')
          : v.value === 1
            ? 'like'
            : v.value === -1
              ? 'dislike'
              : String(v.vote ?? '');
        return {
          id: d.id,
          photoId,
          slotId: String(v.slotId ?? photo.slotId ?? ''),
          hostelId: String(v.hostelId ?? photo.hostelId ?? ''),
          mealType: String(photo.mealType ?? ''),
          imageUrl: String(photo.imageUrl ?? ''),
          uid,
          voterNickname: idn?.nickname ?? 'Student',
          voterEmail: idn?.email ?? '',
          voterEnrollment: idn?.enrollmentNumber ?? '',
          vote: voteLabel,
          updatedAtMs: toMs(v.updatedAt),
        };
      };

      const items = [
        ...imageVotesSnap.docs.map((d) => mapVote(d, false)),
        ...legacyVotesSnap.docs.map((d) => mapVote(d, true)),
      ]
        .filter((x): x is NonNullable<typeof x> => x !== null)
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
        .slice(0, 400);

      await writeAuditLog(
        actorUid,
        'read_votes_pii',
        'imageVotes',
        'list',
        `Viewed ${items.length} votes with voter identities.`,
      );
      return sendJson(res, 200, { items });
    }

    if (action === 'students') {
      const [identityMap, commentsSnap, photosSnap, imageVotesSnap, legacyVotesSnap, reportsSnap] =
        await Promise.all([
          loadIdentityMap(),
          db.collection('photoComments').limit(500).get(),
          db.collection('foodImages').limit(500).get(),
          db.collection('imageVotes').limit(500).get(),
          db.collection('photoVotes').limit(500).get(),
          db.collection('reports').limit(500).get(),
        ]);

      const countBy = (docs: FirebaseFirestore.QueryDocumentSnapshot[], field: string) => {
        const m = new Map<string, number>();
        for (const d of docs) {
          const k = String(d.data()[field] ?? '');
          if (k) m.set(k, (m.get(k) ?? 0) + 1);
        }
        return m;
      };

      const cCount = countBy(commentsSnap.docs, 'uid');
      const pCount = countBy(photosSnap.docs, 'uploadedBy');
      const vCount = new Map<string, number>();
      const seenVotes = new Set<string>();
      for (const d of [...imageVotesSnap.docs, ...legacyVotesSnap.docs]) {
        const data = d.data();
        const k = String(data.uid ?? '');
        const pid = String(data.imageId ?? data.photoId ?? '');
        const dedupeKey = `${pid}_${k}`;
        if (k && !seenVotes.has(dedupeKey)) {
          seenVotes.add(dedupeKey);
          vCount.set(k, (vCount.get(k) ?? 0) + 1);
        }
      }
      const rCount = countBy(reportsSnap.docs, 'reporterUid');

      const items = Array.from(identityMap.values()).map((idn) => ({
        uid: idn.uid,
        nickname: idn.nickname,
        displayName: idn.displayName,
        email: idn.email,
        enrollmentNumber: idn.enrollmentNumber,
        hostelId: idn.hostelId,
        verificationStatus: idn.verificationStatus,
        disabled: idn.disabled,
        commentsCount: cCount.get(idn.uid) ?? 0,
        photosCount: pCount.get(idn.uid) ?? 0,
        votesCount: vCount.get(idn.uid) ?? 0,
        reportsCount: rCount.get(idn.uid) ?? 0,
        lastActiveMs: idn.lastActiveMs,
      }));

      await writeAuditLog(
        actorUid,
        'read_students_pii',
        'users',
        'list',
        `Viewed ${items.length} student profiles.`,
      );
      return sendJson(res, 200, { items });
    }

    if (action === 'student_detail') {
      const targetUid = String(body.uid ?? '').trim();
      if (!isSafeDocId(targetUid)) return sendJson(res, 400, { error: 'Invalid student uid.' });

      const [identityMap, commentsSnap, photosSnap, imageVotesSnap, legacyVotesSnap, reportsSnap] =
        await Promise.all([
          loadIdentityMap(),
          db.collection('photoComments').where('uid', '==', targetUid).get(),
          db.collection('foodImages').where('uploadedBy', '==', targetUid).get(),
          db.collection('imageVotes').where('uid', '==', targetUid).get(),
          db.collection('photoVotes').where('uid', '==', targetUid).get(),
          db.collection('reports').where('reporterUid', '==', targetUid).get(),
        ]);

      const seenVoteIds = new Set<string>();
      const voteTimelineItems = [
        ...imageVotesSnap.docs.map((d) => ({ d, isLegacy: false })),
        ...legacyVotesSnap.docs.map((d) => ({ d, isLegacy: true })),
      ]
        .filter(({ d, isLegacy }) => {
          const pid = String(
            (isLegacy ? d.data().photoId : d.data().imageId) ?? d.data().photoId ?? '',
          );
          if (seenVoteIds.has(pid)) return false;
          seenVoteIds.add(pid);
          return true;
        })
        .map(({ d, isLegacy }) => {
          const data = d.data();
          const label = isLegacy
            ? String(data.vote ?? '')
            : data.value === 1
              ? 'like'
              : data.value === -1
                ? 'dislike'
                : String(data.vote ?? '');
          return {
            type: 'vote' as const,
            id: d.id,
            slotId: String(data.slotId ?? ''),
            hostelId: String(data.hostelId ?? ''),
            text: `Voted ${label} on photo`,
            status: 'active',
            timestampMs: toMs(data.updatedAt),
          };
        });

      const profile = identityMap.get(targetUid) ?? null;
      const timeline = [
        ...commentsSnap.docs.map((d) => ({
          type: 'comment',
          id: d.id,
          slotId: String(d.data().slotId ?? ''),
          hostelId: String(d.data().hostelId ?? ''),
          text: String(d.data().comment ?? ''),
          status: String(d.data().status ?? 'visible'),
          timestampMs: toMs(d.data().createdAt),
        })),
        ...photosSnap.docs.map((d) => ({
          type: 'photo',
          id: d.id,
          slotId: String(d.data().slotId ?? ''),
          hostelId: String(d.data().hostelId ?? ''),
          text: `Uploaded ${String(d.data().mealType ?? '')} photo`,
          imageUrl: String(d.data().imageUrl ?? ''),
          status: String(d.data().status ?? 'active'),
          timestampMs: toMs(d.data().uploadedAt),
        })),
        ...voteTimelineItems,
        ...reportsSnap.docs.map((d) => ({
          type: 'report',
          id: d.id,
          slotId: '',
          hostelId: String(d.data().hostelId ?? ''),
          text: `Reported ${String(d.data().targetType ?? '')}: ${String(d.data().reason ?? '')}`,
          status: String(d.data().status ?? 'open'),
          timestampMs: toMs(d.data().createdAt),
        })),
      ].sort((a, b) => b.timestampMs - a.timestampMs);

      await writeAuditLog(
        actorUid,
        'read_student_detail_pii',
        'user',
        targetUid,
        `Viewed full activity for UID ${targetUid}.`,
      );
      return sendJson(res, 200, { profile, timeline });
    }

    if (action === 'moderate_comment') {
      const commentId = String(body.commentId ?? '').trim();
      const mode = String(body.mode ?? 'hide');
      if (!isSafeDocId(commentId) || !['hide', 'restore', 'delete'].includes(mode)) {
        return sendJson(res, 400, { error: 'Invalid comment moderation request.' });
      }
      const ref = db.collection('photoComments').doc(commentId);
      const snap = await ref.get();
      if (!snap.exists) return sendJson(res, 404, { error: 'Comment not found.' });
      const data = snap.data()!;
      const photoId = String(data.photoId ?? '');
      const slotId = String(data.slotId ?? '');

      if (mode === 'delete') {
        await ref.delete();
      } else {
        await ref.update({
          status: mode === 'hide' ? 'hidden' : 'visible',
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      // Keep the canonical review and the dashboard summary in step with the comment.
      const reviewId = typeof data.reviewId === 'string' ? data.reviewId : '';
      if (reviewId) {
        const reviewRef = db.collection('foodReviews').doc(reviewId);
        if (mode === 'delete') {
          await reviewRef.delete();
        } else {
          await reviewRef
            .update({
              status: mode === 'hide' ? 'hidden' : 'visible',
              updatedAt: FieldValue.serverTimestamp(),
            })
            .catch(() => undefined);
        }

        const menuRef = db.collection('dailyMenus').doc(slotId);
        const menuSnap = slotId ? await menuRef.get() : null;
        if (menuSnap?.data()?.activePhotoId === photoId) {
          await menuRef.update({
            uploaderReview:
              mode === 'restore'
                ? buildUploaderReviewSummary({
                    taste: Number(data.ratings?.taste ?? 0),
                    appearance: Number(data.ratings?.appearance ?? 0),
                    freshness: Number(data.ratings?.freshness ?? 0),
                    comment: String(data.comment ?? ''),
                  })
                : null,
          });
        }
      }

      if (photoId) {
        const visibleSnap = await db
          .collection('photoComments')
          .where('photoId', '==', photoId)
          .where('status', '==', 'visible')
          .get();
        await db
          .collection('foodImages')
          .doc(photoId)
          .update({ commentCount: visibleSnap.size })
          .catch(() => undefined);
        if (slotId) {
          await db
            .collection('dailyMenus')
            .doc(slotId)
            .update({ commentCount: visibleSnap.size })
            .catch(() => undefined);
        }
      }

      await writeAuditLog(
        actorUid,
        `comment_${mode}`,
        'photoComment',
        commentId,
        `${mode} comment ${commentId}.`,
      );
      return sendJson(res, 200, { ok: true, commentId, mode });
    }

    if (action === 'moderate_photo') {
      const photoId = String(body.photoId ?? '').trim();
      const mode = body.mode === 'delete' ? 'delete' : 'hide';
      if (!isSafeDocId(photoId)) return sendJson(res, 400, { error: 'Invalid photoId.' });

      const photoRef = db.collection('foodImages').doc(photoId);
      const snap = await photoRef.get();
      if (!snap.exists) return sendJson(res, 404, { error: 'Photo not found.' });
      const p = snap.data()!;
      const slotId = String(p.slotId ?? p.menuId ?? '');
      const publicId = String(p.cloudinaryPublicId ?? '');
      const uploaderUid = String(p.uploadedBy ?? '');

      await photoRef.update({
        status: mode === 'hide' ? 'hidden' : 'deleted',
        removedAt: FieldValue.serverTimestamp(),
        removedBy: actorUid,
      });

      if (slotId) {
        const slotRef = db.collection('photoSlots').doc(slotId);
        const slotSnap = await slotRef.get();
        if (slotSnap.exists && slotSnap.data()?.activePhotoId === photoId) {
          await slotRef.set(
            {
              activePhotoId: null,
              status: 'open',
              ...(mode === 'hide' && uploaderUid
                ? { hiddenUploaderUids: FieldValue.arrayUnion(uploaderUid) }
                : {}),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true },
          );
          await db
            .collection('dailyMenus')
            .doc(slotId)
            .set(
              {
                activePhotoId: null,
                activePhotoUrl: null,
                activePhotoUploaderUid: null,
                activePhotoUploaderNickname: null,
                activePhotoUploadedAt: null,
                activePhotoExpiresAt: null,
                uploaderReview: null,
                likeCount: 0,
                dislikeCount: 0,
                commentCount: 0,
                updatedAt: FieldValue.serverTimestamp(),
              },
              { merge: true },
            );
        }
      }

      if (mode === 'delete' && publicId) {
        await deleteCloudinaryResources(getCloudinaryConfig(), [publicId]).catch(() => undefined);
      }

      await writeAuditLog(
        actorUid,
        `photo_${mode}`,
        'foodImage',
        photoId,
        `${mode} photo ${photoId}.`,
      );
      return sendJson(res, 200, { ok: true, photoId, mode });
    }

    if (action === 'update_student_status') {
      const targetUid = String(body.uid ?? '').trim();
      const nextStatus = body.status;
      if (!isSafeDocId(targetUid) || (nextStatus !== 'suspend' && nextStatus !== 'reactivate')) {
        return sendJson(res, 400, { error: 'Invalid student status update.' });
      }
      const isSuspend = nextStatus === 'suspend';
      const userRecord = await getAdminAuth().getUser(targetUid);
      await getAdminAuth().updateUser(targetUid, { disabled: isSuspend });
      await getAdminAuth().setCustomUserClaims(targetUid, {
        ...(userRecord.customClaims ?? {}),
        verificationStatus: isSuspend ? 'suspended' : 'verified',
      });
      if (isSuspend) {
        await getAdminAuth().revokeRefreshTokens(targetUid);
      }
      await db
        .collection('users')
        .doc(targetUid)
        .set(
          {
            verificationStatus: isSuspend ? 'suspended' : 'verified',
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );

      await writeAuditLog(
        actorUid,
        isSuspend ? 'suspend_student' : 'reactivate_student',
        'user',
        targetUid,
        `${isSuspend ? 'Suspended' : 'Reactivated'} student ${targetUid}.`,
      );
      return sendJson(res, 200, { ok: true, uid: targetUid, status: nextStatus });
    }

    return sendJson(res, 400, { error: `Unknown admin action: ${action}` });
  } catch (err) {
    console.error('[api/admin-activity]', err);
    return sendJson(res, 500, {
      error: 'Admin request failed. Please try again.',
    });
  }
}
