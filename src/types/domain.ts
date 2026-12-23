/** Shared domain types for PU Mess Today (updated for single-photo-per-meal like/dislike). */

export type UserRole = 'student' | 'moderator' | 'hostel_admin' | 'super_admin';
export type AccountType = 'email' | 'first_year';
export type VerificationStatus = 'verified' | 'pending' | 'incomplete' | 'suspended';
export type VerificationLevel =
  'domain_verified' | 'allowlist_verified' | 'admin_approved' | 'self_declared';
export type HostelCategory = 'boys' | 'girls';
export type MealType = 'breakfast' | 'lunch' | 'dinner';
export type MealStatus = 'scheduled' | 'available' | 'finished' | 'changed' | 'not_served';
export type ReviewStatus = 'visible' | 'hidden';
export type ImageStatus = 'active' | 'expired' | 'delete_failed' | 'hidden' | 'deleted';
export type VoteValue = 'like' | 'dislike';

export interface UserProfile {
  uid: string;
  nickname: string;
  fullName?: string;
  authProvider?: string;
  accountType: AccountType;
  verificationStatus: VerificationStatus;
  verificationLevel?: VerificationLevel | null;
  hostelCategory: HostelCategory | null;
  hostelId: string | null;
  hostelChangedAt: string | null;
  role: UserRole;
  createdAt: string;
}

/** The signed-in student's own profile, without email or enrollment number. */
export interface SafeUserProfile {
  uid: string;
  nickname: string;
  fullName?: string;
  accountType: AccountType;
  verificationStatus: VerificationStatus;
  verificationLevel: VerificationLevel | null;
  hostelCategory: HostelCategory | null;
  hostelId: string | null;
  hostelChangedAt: number | null;
  needsGoogleMigration?: boolean;
  role: UserRole;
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

export interface ReviewRatings {
  taste: number;
  appearance: number;
  freshness: number;
}

/** Copy of the photo uploader's review kept on the meal for the dashboard card. */
export interface UploaderReviewSummary {
  overall: number;
  snippet: string;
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
  activePhotoId?: string | null;
  activePhotoUrl?: string | null;
  activePhotoUploaderUid?: string | null;
  activePhotoUploaderNickname?: string | null;
  activePhotoUploadedAtMs?: number | null;
  activePhotoExpiresAtMs?: number | null;
  uploaderReview?: UploaderReviewSummary | null;
  likeCount: number;
  dislikeCount: number;
  totalVotes?: number;
  likePercent?: number;
  commentCount: number;
  hiddenUploaderUids?: string[];
  createdBy: string;
  updatedAt: string;
}

export interface MealPhoto {
  id: string;
  slotId: string;
  menuId: string;
  hostelId: string;
  date: string;
  mealType: MealType;
  imageUrl: string;
  cloudinaryPublicId: string;
  uploadedBy: string;
  authorNickname: string;
  authorVerified: boolean;
  uploadedAtMs: number;
  expiresAtMs: number;
  status: ImageStatus;
  likeCount: number;
  dislikeCount: number;
  totalVotes?: number;
  likePercent?: number;
  commentCount: number;
  reportCount: number;
}

export interface VoteBucket {
  id: string;
  hourStartMs: number;
  likes: number;
  dislikes: number;
}

export interface PhotoComment {
  id: string;
  photoId: string;
  slotId: string;
  hostelId: string;
  uid: string;
  authorNickname: string;
  authorVerified: boolean;
  authorHostelId?: string;
  isUploaderReview?: boolean;
  helpfulCount?: number;
  photoExpiresAtMs?: number | null;
  photoThumbnailUrl?: string | null;
  ratings?: ReviewRatings | null;
  comment: string;
  status: ReviewStatus;
  createdAtMs: number;
  updatedAtMs: number;
  editableUntilMs: number;
}
