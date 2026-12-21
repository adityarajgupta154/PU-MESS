export const COMMENT_EDIT_WINDOW_MS = 30 * 60 * 1000;
export const MAX_COMMENT_LENGTH = 500;
export const MAX_REVIEW_COMMENT_LENGTH = MAX_COMMENT_LENGTH;

export const REPORT_REASONS = [
  'Wrong photo',
  'Fake or downloaded photo',
  'Photo shows people',
  'Wrong hostel or meal',
  'Spam or inappropriate',
] as const;

export function formatRelativeTime(timestampMs: number, nowMs = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function getEditMinutesRemaining(editableUntilMs: number, nowMs = Date.now()): number {
  if (nowMs >= editableUntilMs) return 0;
  return Math.max(1, Math.ceil((editableUntilMs - nowMs) / 60000));
}
