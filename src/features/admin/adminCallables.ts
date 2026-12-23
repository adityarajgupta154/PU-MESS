import { httpsCallable } from 'firebase/functions';
import { functions } from '@/lib/functions';
import type { HostelCategory, MealStatus, MealType, UserRole } from '@/types/domain';

export const adminSaveMenuFn = httpsCallable<
  {
    date: string;
    mealType: MealType;
    hostelIds: string[];
    foodItems?: string[];
    status?: MealStatus;
    officialImageUrl?: string;
    action?: 'save' | 'delete';
  },
  { count: number; menuGroupId?: string | null; action?: string }
>(functions, 'adminSaveMenu');

export const adminUpdateMealConfigFn = httpsCallable<
  {
    hostelId: string;
    mealType: MealType;
    startTime: string;
    endTime: string;
    enabled: boolean;
  },
  { id: string; startTime: string; endTime: string; enabled: boolean }
>(functions, 'adminUpdateMealConfig');

export const adminModerateReviewFn = httpsCallable<
  { reviewId: string; action: 'hide' | 'restore' | 'delete'; reason?: string },
  { ok: boolean; action: string }
>(functions, 'adminModerateReview');

export const adminResolveReportFn = httpsCallable<
  { reportId: string; action: 'dismiss' | 'hide_target' | 'delete_target' },
  { ok: boolean }
>(functions, 'adminResolveReport');

export const adminUpdateStudentStatusFn = httpsCallable<
  { uid: string; status: 'verified' | 'suspended' },
  { uid: string; status: string }
>(functions, 'adminUpdateStudentStatus');

export const adminSetUserRoleFn = httpsCallable<
  { uid: string; role: UserRole; hostelIds?: string[] },
  { uid: string; role: string; hostelIds: string[] }
>(functions, 'adminSetUserRole');

export const adminUploadAllowlistCsvFn = httpsCallable<
  { csvText: string },
  { added: number; invalidCount: number }
>(functions, 'adminUploadAllowlistCsv');

export const adminUpdateHostelFn = httpsCallable<
  { hostelId: string; name?: string; category?: HostelCategory; isPG?: boolean; active?: boolean },
  { ok: boolean; hostelId: string }
>(functions, 'adminUpdateHostel');
