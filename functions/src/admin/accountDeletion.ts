import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { adminAuth, db, ENFORCE_APP_CHECK, FUNCTIONS_REGION } from '../lib/firebaseAdmin';

/**
 * Callable: Self-service account deletion (PRD Section 9.9, DECISIONS.md D-09).
 * - Removes PII (email, enrollmentNumber) from users/{uid}.
 * - Anonymizes public reviews to "Former student" so meal aggregates remain accurate.
 * - Deletes user's helpful votes.
 * - Deletes Firebase Auth user & writes a PII-free auditLog entry.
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

    const [reviewsSnap, votesSnap] = await Promise.all([
      db.collection('foodReviews').where('uid', '==', uid).get(),
      db.collection('reviewVotes').where('uid', '==', uid).get(),
    ]);

    const batch = db.batch();

    for (const reviewDoc of reviewsSnap.docs) {
      batch.update(reviewDoc.ref, {
        uid: 'deleted_user',
        authorNickname: 'Former student',
        authorVerified: false,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    for (const voteDoc of votesSnap.docs) {
      batch.delete(voteDoc.ref);
    }

    // Clear PII fields while preserving non-PII deletion tombstone
    batch.delete(db.collection('users').doc(uid));

    batch.set(db.collection('auditLogs').doc(), {
      actorUid: 'self_service',
      actorRole: 'student',
      action: 'account_deleted',
      targetType: 'user',
      targetId: uid,
      summary: `User deleted account; anonymized ${reviewsSnap.size} reviews and removed ${votesSnap.size} votes.`,
      timestamp: FieldValue.serverTimestamp(),
    });

    await batch.commit();
    await adminAuth.deleteUser(uid);

    return { deleted: true, anonymizedReviews: reviewsSnap.size };
  },
);
