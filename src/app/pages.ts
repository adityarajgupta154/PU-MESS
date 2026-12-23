import { lazyWithRetry } from '@/components/common/lazyWithRetry';
import { ROUTES } from '@/lib/constants';
import { whenIdle } from '@/lib/whenIdle';

/** Pages a visitor or student moves between often. They are downloaded before they are opened. */
export const LoginPage = lazyWithRetry(() =>
  import('@/features/auth/LoginPage').then((m) => ({ default: m.LoginPage })),
);
export const DashboardPage = lazyWithRetry(() =>
  import('@/features/menu/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
export const MealDetailPage = lazyWithRetry(() =>
  import('@/features/reviews/MealDetailPage').then((m) => ({ default: m.MealDetailPage })),
);
export const ReviewsPage = lazyWithRetry(() =>
  import('@/features/reviews/ReviewsPage').then((m) => ({ default: m.ReviewsPage })),
);
export const UploadPage = lazyWithRetry(() =>
  import('@/features/uploads/UploadPage').then((m) => ({ default: m.UploadPage })),
);
export const ProfilePage = lazyWithRetry(() =>
  import('@/features/profile/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
export const SettingsPage = lazyWithRetry(() =>
  import('@/features/hostels/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

const PAGE_BY_SECTION: Record<string, typeof DashboardPage> = {
  [ROUTES.login]: LoginPage,
  [ROUTES.dashboard]: DashboardPage,
  '/menu': MealDetailPage,
  '/reviews': ReviewsPage,
  [ROUTES.upload]: UploadPage,
  [ROUTES.profile]: ProfilePage,
  [ROUTES.settings]: SettingsPage,
};

/** Downloads the page behind a path, for example while a finger is still on its link. */
export function preloadPage(path: string): Promise<unknown> | undefined {
  return PAGE_BY_SECTION[`/${path.split('/')[1]}`]?.preload();
}

/** Handlers for a navigation link: hover, keyboard focus, or the first touch starts the download. */
export function preloadOnIntent(path: string) {
  const start = () => void preloadPage(path);
  return { onPointerEnter: start, onPointerDown: start, onFocus: start };
}

/** Once the first screen is up, downloads the other sections so opening them needs no network. */
export function preloadStudentPages() {
  whenIdle(() => {
    for (const page of [MealDetailPage, ReviewsPage, UploadPage, ProfilePage, DashboardPage]) {
      void page.preload();
    }
  });
}
