export const MAX_DELETE_ATTEMPTS_BEFORE_ALERT = 5;

export function computeExpiresAtMs(uploadedAtMs: number, ttlMinutes: number): number {
  return uploadedAtMs + ttlMinutes * 60 * 1000;
}

/** Backup expiry tag format required by PRD Section 8: `expires:<ISO date>`. */
export function formatExpiryTag(expiresAtDate: Date): string {
  return `expires:${expiresAtDate.toISOString()}`;
}

/** Exponential backoff for retrying failed Cloudinary deletions (capped at 24h). */
export function getBackoffMs(deleteAttempts: number): number {
  const hours = Math.min(24, Math.pow(2, Math.max(0, deleteAttempts - 1)));
  return hours * 60 * 60 * 1000;
}

export function isEligibleForRetry(
  status: string,
  deleteAttempts: number,
  lastAttemptMs: number | null,
  nowMs: number,
): boolean {
  if (status === 'active') return true;
  if (status !== 'delete_failed') return false;
  if (!lastAttemptMs) return true;
  return nowMs >= lastAttemptMs + getBackoffMs(deleteAttempts);
}

export interface ExpiredImageRecord {
  id: string;
  cloudinaryPublicId: string;
  imageUrl?: string;
  menuId?: string;
  deleteAttempts: number;
}

export interface CleanupBatchDeps {
  docs: ExpiredImageRecord[];
  deleteResources: (publicIds: string[]) => Promise<{ deleted: Record<string, string> }>;
  removeDocAndRefs: (doc: ExpiredImageRecord) => Promise<void>;
  markFailed: (doc: ExpiredImageRecord, attempts: number, errorMessage: string) => Promise<void>;
  raiseAdminAlert: (doc: ExpiredImageRecord, attempts: number, errorMessage: string) => Promise<void>;
}

export interface CleanupBatchStats {
  attempted: number;
  deleted: number;
  failed: number;
  alerted: number;
}

/**
 * Pure batch orchestrator for `cleanupExpiredImages` (easily unit-tested with simulated failures).
 */
export async function processExpiredImageBatch(deps: CleanupBatchDeps): Promise<CleanupBatchStats> {
  const stats: CleanupBatchStats = { attempted: deps.docs.length, deleted: 0, failed: 0, alerted: 0 };
  if (deps.docs.length === 0) return stats;

  const publicIds = deps.docs.map((d) => d.cloudinaryPublicId);

  try {
    const result = await deps.deleteResources(publicIds);
    for (const item of deps.docs) {
      const outcome = result.deleted?.[item.cloudinaryPublicId];
      if (outcome === 'deleted' || outcome === 'not_found') {
        await deps.removeDocAndRefs(item);
        stats.deleted += 1;
      } else {
        const nextAttempts = item.deleteAttempts + 1;
        const errMsg = `Unexpected Cloudinary outcome: ${String(outcome ?? 'missing')}`;
        await deps.markFailed(item, nextAttempts, errMsg);
        stats.failed += 1;
        if (nextAttempts >= MAX_DELETE_ATTEMPTS_BEFORE_ALERT) {
          await deps.raiseAdminAlert(item, nextAttempts, errMsg);
          stats.alerted += 1;
        }
      }
    }
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    for (const item of deps.docs) {
      const nextAttempts = item.deleteAttempts + 1;
      await deps.markFailed(item, nextAttempts, errMsg);
      stats.failed += 1;
      if (nextAttempts >= MAX_DELETE_ATTEMPTS_BEFORE_ALERT) {
        await deps.raiseAdminAlert(item, nextAttempts, errMsg);
        stats.alerted += 1;
      }
    }
  }

  return stats;
}
