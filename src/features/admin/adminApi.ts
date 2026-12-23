import { callFreeApi } from '@/lib/apiClient';
import type { MealStatus, MealType, UserRole } from '@/types/domain';

const post = <T>(action: string, body: object) =>
  callFreeApi<T>('/api/admin-activity', { action, ...body });

interface MenuTarget {
  date: string;
  mealType: MealType;
  hostelIds: string[];
}

export const saveMenu = (
  menu: MenuTarget & { foodItems: string[]; status: MealStatus; officialImageUrl?: string },
) => post<{ count: number; menuGroupId: string | null }>('save_menu', menu);

/** `photosKept`: meals whose dishes were cleared but whose student photo stays visible. */
export const deleteMenu = (menu: MenuTarget) =>
  post<{ count: number; photosKept: number }>('delete_menu', menu);

export const updateMealConfig = (config: {
  hostelId: string;
  mealType: MealType;
  startTime: string;
  endTime: string;
  enabled: boolean;
}) => post('update_meal_config', config);

export const setHostelActive = (hostelId: string, active: boolean) =>
  post('update_hostel', { hostelId, active });

export type ReportResolution = 'dismiss' | 'hide_target' | 'delete_target';

export const resolveReport = (reportId: string, resolution: ReportResolution) =>
  post('resolve_report', { reportId, resolution });

export const setUserRole = (uid: string, role: UserRole, hostelIds: string[]) =>
  post('set_user_role', { uid, role, hostelIds });

export const setStudentSuspended = (uid: string, suspended: boolean) =>
  post('update_student_status', { uid, status: suspended ? 'suspend' : 'reactivate' });

export const approveStudent = (uid: string) =>
  callFreeApi('/api/admin-approvals', { action: 'approve', uid });

const ENROLLMENT = /^26UG\d{6}$/i;
/** The server takes at most this many rows per request. */
const ALLOWLIST_CHUNK = 500;

/** Reads "number" or "number,name" lines, and also several numbers on one line. */
export function parseAllowlist(text: string) {
  const rows = new Map<string, { enrollmentNumber: string; name?: string }>();
  let invalidCount = 0;
  for (const line of text.split(/\r?\n/)) {
    const cells = line
      .split(/[,;]/)
      .map((cell) => cell.trim().replace(/^["']|["']$/g, ''))
      .filter(Boolean);
    if (cells.length === 0 || /^enrollment/i.test(cells[0])) continue; // empty line or header
    const numbers = cells.filter((cell) => ENROLLMENT.test(cell));
    if (numbers.length === 0) invalidCount += 1;
    const name = numbers.length === 1 && cells[0] === numbers[0] ? cells[1] : undefined;
    for (const number of numbers) {
      const enrollmentNumber = number.toUpperCase();
      rows.set(enrollmentNumber, name ? { enrollmentNumber, name } : { enrollmentNumber });
    }
  }
  return { rows: Array.from(rows.values()), invalidCount };
}

export async function uploadAllowlist(rows: { enrollmentNumber: string; name?: string }[]) {
  let added = 0;
  for (let i = 0; i < rows.length; i += ALLOWLIST_CHUNK) {
    const res = await callFreeApi<{ added: number }>('/api/admin-approvals', {
      action: 'upload_allowlist',
      rows: rows.slice(i, i + ALLOWLIST_CHUNK),
    });
    added += res.added;
  }
  return added;
}
