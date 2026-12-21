/** Shared domain types mirroring PRD Section 6 Firestore schema. */

export type UserRole = 'student' | 'moderator' | 'hostel_admin' | 'super_admin';
export type AccountType = 'email' | 'first_year';
export type VerificationStatus = 'verified' | 'pending' | 'suspended';
export type HostelCategory = 'boys' | 'girls';
export type MealType = 'breakfast' | 'lunch' | 'evening_snacks' | 'dinner';
export type MealStatus = 'scheduled' | 'available' | 'finished' | 'changed' | 'not_served';
export type ReviewStatus = 'visible' | 'hidden';
export type ImageStatus = 'active' | 'expired' | 'delete_failed' | 'hidden';

export interface UserProfile {
  uid: string;
  nickname: string;
  accountType: AccountType;
  verificationStatus: VerificationStatus;
  hostelCategory: HostelCategory | null;
  hostelId: string | null;
  hostelChangedAt: string | null;
  role: UserRole;
  createdAt: string;
}

export interface Hostel {
  id: string;
  name: string;
  category: HostelCategory;
  isPG: boolean;
  active: boolean;
  sortOrder: number;
}

export interface MealConfig {
  id: string;
  hostelId: string;
  mealType: MealType;
  startTime: string;
  endTime: string;
  enabled: boolean;
}

export interface DailyMenu {
  id: string;
  hostelId: string;
  date: string; // YYYY-MM-DD (Asia/Kolkata)
  mealType: MealType;
  foodItems: string[];
  status: MealStatus;
  menuGroupId?: string;
  officialImageUrl?: string;
  ratingAvg: number;
  ratingCount: number;
  tasteAvg: number;
  appearanceAvg: number;
  freshnessAvg: number;
  createdBy: string;
  updatedAt: string;
}
