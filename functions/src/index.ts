import { setGlobalOptions } from 'firebase-functions/v2';
import { onRequest } from 'firebase-functions/v2/https';
import { FUNCTIONS_REGION } from './lib/firebaseAdmin';

setGlobalOptions({
  region: FUNCTIONS_REGION,
  maxInstances: 10,
});

export const healthCheck = onRequest({ cors: false }, (_req, res) => {
  res.status(200).json({
    ok: true,
    service: 'pu-mess-today-functions',
    region: FUNCTIONS_REGION,
    timestamp: new Date().toISOString(),
  });
});

export {
  enforceParulEmailOnSignUp,
  ensureUserProfile,
  guardSignIn,
  registerFirstYear,
  syncVerificationStatus,
} from './auth';

export { setUserHostel } from './hostels';
export { flagMealStatus } from './menus';
export { onFoodReviewWritten, onReviewVoteWritten } from './reviews';
export { onImageVoteWritten, rollupPhotoVotes } from './votes';
export {
  cleanupExpiredImages,
  getUploadSignature,
  reconcileOrphanImages,
  registerImage,
} from './images';
export { deleteMyAccount } from './admin/accountDeletion';
export {
  adminModerateReview,
  adminResetFirstYearPassword,
  adminResolveReport,
  adminSaveMenu,
  adminSetUserRole,
  adminUpdateHostel,
  adminUpdateMealConfig,
  adminUpdateStudentStatus,
  adminUploadAllowlistCsv,
} from './admin';
