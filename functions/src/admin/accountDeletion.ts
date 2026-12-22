import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { adminAuth, db, ENFORCE_APP_CHECK, FUNCTIONS_REGION } from '../lib/firebaseAdmin';
import { deleteCloudinaryResources, getCloudinaryConfig } from '../images/cloudinary';

/**
 * Callable: Self-service account deletion (PRD Section 9.9, DECISIONS.md D-09).
 * Mirrors /api/auth-sync { action: 'delete_account' } for optional Blaze deployments.
 */
export const deleteMyAccount = onCall(
  {
    region: FUNCTIONS_REGION,
    enforceAppCheck: ENFORCE_APP_CHECK,
  },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError('unauthenticated', 'Please sign in first.');
    }

    const userRef = db.collection('users').doc(uid);
    const [
      userSnap,
      photoCommentsSnap,
      reviewsSnap,
      imageVotesSnap,
      photoVotesSnap,
      votesSnap,
      foodImagesSnap,
    ] = await Promise.all([
      userRef.get(),
      db.collection('photoComments').where('uid', '==', uid).get(),
      db.collection('foodReviews').where('uid', '==', uid).get(),
      db.collection('imageVotes').where('uid', '==', uid).get(),
      db.collection('photoVotes').where('uid', '==', uid).get(),
      db.collection('reviewVotes').where('uid', '==', uid).get(),
      db.collection('foodImages').where('uploadedBy', '==', uid).get(),
    ]);

    const publicIds = foodImagesSnap.docs
      .map((d) => String(d.data().cloudinaryPublicId ?? ''))
      .filter(Boolean);
    if (publicIds.length > 0) {
      try {
        const cfg = getCloudinaryConfig();
        for (let i = 0; i < publicIds.length; i += 50) {
          await deleteCloudinaryResources(cfg, publicIds.slice(i, i + 50));
        }
      } catch {
        // Best-effort cleanup; orphan cron reconciles remaining assets
      }
    }

    const batch = db.batch();
    const userData = userSnap.exists ? userSnap.data()! : {};
    if (typeof userData.enrollmentNumber === 'string' && userData.enrollmentNumber) {
      batch.delete(db.collection('enrollmentLinks').doc(userData.enrollmentNumber));
    }
    if (typeof userData.nickname === 'string' && userData.nickname) {
      batch.delete(db.collection('nicknames').doc(userData.nickname.toLowerCase()));
    }

    for (const docSnap of photoCommentsSnap.docs) {
      batch.update(docSnap.ref, {
        uid: 'deleted_user',
        authorNickname: 'Former student',
        authorVerified: false,
        isUploaderReview: false,
        photoThumbnailUrl: null,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    for (const reviewDoc of reviewsSnap.docs) {
      batch.update(reviewDoc.ref, {
        uid: 'deleted_user',
        authorNickname: 'Former student',
        authorVerified: false,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    for (const d of imageVotesSnap.docs) batch.delete(d.ref);
    for (const d of photoVotesSnap.docs) batch.delete(d.ref);
    for (const d of votesSnap.docs) batch.delete(d.ref);
    for (const pDoc of foodImagesSnap.docs) {
      const slotId = String(pDoc.data().slotId ?? pDoc.data().menuId ?? '');
      batch.delete(pDoc.ref);
      if (slotId) {
        batch.set(
          db.collection('photoSlots').doc(slotId),
          { activePhotoId: null, status: 'open', updatedAt: FieldValue.serverTimestamp() },
          { merge: true },
        );
      }
    }

    batch.delete(userRef);
    batch.set(db.collection('auditLogs').doc(), {
      actorUid: 'self_service',
      actorRole: 'student',
      action: 'account_deleted',
      targetType: 'user',
      targetId: uid,
      summary: `User deleted account; anonymized ${photoCommentsSnap.size + reviewsSnap.size} comments/reviews, removed ${imageVotesSnap.size + photoVotesSnap.size + votesSnap.size} votes and ${foodImagesSnap.size} photos.`,
      timestamp: FieldValue.serverTimestamp(),
    });

    await batch.commit();
    await adminAuth.deleteUser(uid);

    return { deleted: true, anonymizedReviews: photoCommentsSnap.size + reviewsSnap.size };
  },
);
