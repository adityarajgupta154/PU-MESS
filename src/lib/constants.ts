export const APP_NAME = 'PU Mess Today';
export const APP_TAGLINE = 'See today’s food. Know before you eat.';
export const APP_DISCLAIMER = 'Independent student project — not affiliated with Parul University.';
export const APP_VERSION = '1.2.0';
export const TIME_ZONE = 'Asia/Kolkata';

/** LOCKED routes from PRD Section 11 plus required legal pages (DECISIONS.md D-25). */
export const ROUTES = {
  welcome: '/',
  login: '/login',
  verify: '/verify',
  completeProfile: '/complete-profile',
  authAction: '/auth/action',
  selectCategory: '/select-category',
  selectHostel: '/select-hostel',
  dashboard: '/dashboard',
  menuDetail: '/menu/:mealId',
  reviews: '/reviews/:mealId',
  upload: '/upload',
  profile: '/profile',
  settings: '/settings',
  admin: '/admin',
  adminLogin: '/admin/login',
  adminOverview: '/admin/overview',
  adminActivity: '/admin/activity',
  adminApprovals: '/admin/approvals',
  adminSettings: '/admin/settings',
  adminMenus: '/admin/menus',
  adminReviews: '/admin/reviews',
  adminReports: '/admin/reports',
  adminStudents: '/admin/students',
  adminStudentDetail: '/admin/students/:uid',
  adminHostels: '/admin/hostels',
  adminStorage: '/admin/storage',
  privacy: '/privacy',
  rules: '/rules',
  designSystem: '/_design',
} as const;
