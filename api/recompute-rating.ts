import { sendJson, type ApiRequest, type ApiResponse } from './_lib/auth.js';

/**
 * Deprecated under the one-photo-per-meal like/dislike model.
 * Counts are updated transactionally by /api/vote-photo and /api/comment-photo.
 */
export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }
  return sendJson(res, 410, {
    error: 'Star ratings have been replaced by like/dislike voting via /api/vote-photo.',
  });
}
