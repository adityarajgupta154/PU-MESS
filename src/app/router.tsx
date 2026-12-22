import { Navigate, createBrowserRouter } from 'react-router-dom';
import { lazy } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { RoutePlaceholder } from '@/components/common/RoutePlaceholder';
import { Lazy } from '@/components/common/RouteFallback';
import { WelcomePage } from '@/features/auth/WelcomePage';
import {
  PublicEntryGuard,
  RequireAdmin,
  RequireAuth,
  RequireHostel,
  RequireVerified,
} from '@/features/auth/RouteGuards';
import { ROUTES } from '@/lib/constants';

// Route-level code splitting: students never download admin bundles (PRD §11 & §10 perf).
// WelcomePage is eagerly bundled for instant FCP/LCP on `/`.
const LoginPage = lazy(() =>
  import('@/features/auth/LoginPage').then((m) => ({ default: m.LoginPage })),
);
const VerifyPage = lazy(() =>
  import('@/features/auth/VerifyPage').then((m) => ({ default: m.VerifyPage })),
);
const CompleteProfilePage = lazy(() =>
  import('@/features/auth/CompleteProfilePage').then((m) => ({ default: m.CompleteProfilePage })),
);
const AuthActionPage = lazy(() =>
  import('@/features/auth/AuthActionPage').then((m) => ({ default: m.AuthActionPage })),
);
const SelectCategoryPage = lazy(() =>
  import('@/features/hostels/SelectCategoryPage').then((m) => ({ default: m.SelectCategoryPage })),
);
const SelectHostelPage = lazy(() =>
  import('@/features/hostels/SelectHostelPage').then((m) => ({ default: m.SelectHostelPage })),
);
const DashboardPage = lazy(() =>
  import('@/features/menu/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const MealDetailPage = lazy(() =>
  import('@/features/reviews/MealDetailPage').then((m) => ({ default: m.MealDetailPage })),
);
const ReviewsPage = lazy(() =>
  import('@/features/reviews/ReviewsPage').then((m) => ({ default: m.ReviewsPage })),
);
const UploadPage = lazy(() =>
  import('@/features/uploads/UploadPage').then((m) => ({ default: m.UploadPage })),
);
const ProfilePage = lazy(() =>
  import('@/features/profile/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
const SettingsPage = lazy(() =>
  import('@/features/hostels/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const PrivacyPage = lazy(() =>
  import('@/features/profile/PrivacyPage').then((m) => ({ default: m.PrivacyPage })),
);
const CommunityRulesPage = lazy(() =>
  import('@/features/profile/CommunityRulesPage').then((m) => ({ default: m.CommunityRulesPage })),
);
const DesignSystemPage = lazy(() =>
  import('@/features/design-system/DesignSystemPage').then((m) => ({
    default: m.DesignSystemPage,
  })),
);

const AdminLayout = lazy(() =>
  import('@/features/admin/AdminLayout').then((m) => ({ default: m.AdminLayout })),
);
const AdminLoginPage = lazy(() =>
  import('@/features/admin/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage })),
);
const AdminActivityPage = lazy(() =>
  import('@/features/admin/AdminActivityPage').then((m) => ({ default: m.AdminActivityPage })),
);
const AdminApprovalsPage = lazy(() =>
  import('@/features/admin/AdminApprovalsPage').then((m) => ({ default: m.AdminApprovalsPage })),
);
const AdminSettingsPage = lazy(() =>
  import('@/features/admin/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage })),
);
const AdminStudentDetailPage = lazy(() =>
  import('@/features/admin/AdminStudentDetailPage').then((m) => ({
    default: m.AdminStudentDetailPage,
  })),
);
const AdminOverviewPage = lazy(() =>
  import('@/features/admin/AdminOverviewPage').then((m) => ({ default: m.AdminOverviewPage })),
);
const AdminMenusPage = lazy(() =>
  import('@/features/admin/AdminMenusPage').then((m) => ({ default: m.AdminMenusPage })),
);
const AdminReviewsPage = lazy(() =>
  import('@/features/admin/AdminReviewsPage').then((m) => ({ default: m.AdminReviewsPage })),
);
const AdminReportsPage = lazy(() =>
  import('@/features/admin/AdminReportsPage').then((m) => ({ default: m.AdminReportsPage })),
);
const AdminStudentsPage = lazy(() =>
  import('@/features/admin/AdminStudentsPage').then((m) => ({ default: m.AdminStudentsPage })),
);
const AdminHostelsPage = lazy(() =>
  import('@/features/admin/AdminHostelsPage').then((m) => ({ default: m.AdminHostelsPage })),
);
const AdminStoragePage = lazy(() =>
  import('@/features/admin/AdminStoragePage').then((m) => ({ default: m.AdminStoragePage })),
);

export const router = createBrowserRouter([
  {
    path: ROUTES.welcome,
    element: (
      <main className="min-h-[100dvh] w-full overflow-x-hidden bg-cream">
        <PublicEntryGuard>
          <WelcomePage />
        </PublicEntryGuard>
      </main>
    ),
  },
  {
    path: ROUTES.login,
    element: (
      <main className="min-h-[100dvh] w-full overflow-x-hidden bg-cream">
        <PublicEntryGuard>
          <Lazy>
            <LoginPage />
          </Lazy>
        </PublicEntryGuard>
      </main>
    ),
  },
  {
    path: ROUTES.verify,
    element: (
      <main className="min-h-[100dvh] bg-cream px-4 sm:px-6">
        <RequireAuth>
          <Lazy>
            <VerifyPage />
          </Lazy>
        </RequireAuth>
      </main>
    ),
  },
  {
    path: ROUTES.completeProfile,
    element: (
      <main className="min-h-[100dvh] bg-cream px-4 sm:px-6">
        <RequireAuth>
          <Lazy>
            <CompleteProfilePage />
          </Lazy>
        </RequireAuth>
      </main>
    ),
  },
  {
    path: ROUTES.authAction,
    element: (
      <main className="min-h-[100dvh] bg-cream px-4 sm:px-6">
        <Lazy>
          <AuthActionPage />
        </Lazy>
      </main>
    ),
  },
  {
    path: ROUTES.adminLogin,
    element: (
      <main className="min-h-[100dvh] bg-cream px-4 sm:px-6">
        <Lazy>
          <AdminLoginPage />
        </Lazy>
      </main>
    ),
  },
  {
    path: ROUTES.selectCategory,
    element: (
      <main className="mx-auto min-h-[100dvh] max-w-3xl bg-cream px-4 py-8 sm:px-6">
        <RequireVerified>
          <Lazy>
            <SelectCategoryPage />
          </Lazy>
        </RequireVerified>
      </main>
    ),
  },
  {
    path: ROUTES.selectHostel,
    element: (
      <main className="mx-auto min-h-[100dvh] max-w-3xl bg-cream px-4 py-8 sm:px-6">
        <RequireVerified>
          <Lazy>
            <SelectHostelPage />
          </Lazy>
        </RequireVerified>
      </main>
    ),
  },
  {
    element: <AppShell />,
    children: [
      {
        path: ROUTES.dashboard,
        element: (
          <RequireHostel>
            <Lazy>
              <DashboardPage />
            </Lazy>
          </RequireHostel>
        ),
      },
      {
        path: ROUTES.menuDetail,
        element: (
          <RequireHostel>
            <Lazy>
              <MealDetailPage />
            </Lazy>
          </RequireHostel>
        ),
      },
      {
        path: ROUTES.reviews,
        element: (
          <RequireHostel>
            <Lazy>
              <ReviewsPage />
            </Lazy>
          </RequireHostel>
        ),
      },
      {
        path: ROUTES.upload,
        element: (
          <RequireHostel>
            <Lazy>
              <UploadPage />
            </Lazy>
          </RequireHostel>
        ),
      },
      {
        path: ROUTES.profile,
        element: (
          <RequireVerified>
            <Lazy>
              <ProfilePage />
            </Lazy>
          </RequireVerified>
        ),
      },
      {
        path: ROUTES.settings,
        element: (
          <RequireVerified>
            <Lazy>
              <SettingsPage />
            </Lazy>
          </RequireVerified>
        ),
      },
      {
        path: ROUTES.admin,
        element: (
          <RequireAdmin>
            <Lazy>
              <AdminLayout />
            </Lazy>
          </RequireAdmin>
        ),
        children: [
          { index: true, element: <Navigate to={ROUTES.adminActivity} replace /> },
          {
            path: 'activity',
            element: (
              <Lazy>
                <AdminActivityPage />
              </Lazy>
            ),
          },
          {
            path: 'approvals',
            element: (
              <Lazy>
                <AdminApprovalsPage />
              </Lazy>
            ),
          },
          {
            path: 'settings',
            element: (
              <Lazy>
                <AdminSettingsPage />
              </Lazy>
            ),
          },
          {
            path: 'overview',
            element: (
              <Lazy>
                <AdminOverviewPage />
              </Lazy>
            ),
          },
          {
            path: 'menus',
            element: (
              <Lazy>
                <AdminMenusPage />
              </Lazy>
            ),
          },
          {
            path: 'reviews',
            element: (
              <Lazy>
                <AdminReviewsPage />
              </Lazy>
            ),
          },
          {
            path: 'reports',
            element: (
              <Lazy>
                <AdminReportsPage />
              </Lazy>
            ),
          },
          {
            path: 'students',
            element: (
              <Lazy>
                <AdminStudentsPage />
              </Lazy>
            ),
          },
          {
            path: 'students/:uid',
            element: (
              <Lazy>
                <AdminStudentDetailPage />
              </Lazy>
            ),
          },
          {
            path: 'hostels',
            element: (
              <Lazy>
                <AdminHostelsPage />
              </Lazy>
            ),
          },
          {
            path: 'storage',
            element: (
              <Lazy>
                <AdminStoragePage />
              </Lazy>
            ),
          },
        ],
      },
      {
        path: ROUTES.privacy,
        element: (
          <Lazy>
            <PrivacyPage />
          </Lazy>
        ),
      },
      {
        path: ROUTES.rules,
        element: (
          <Lazy>
            <CommunityRulesPage />
          </Lazy>
        ),
      },
      ...(import.meta.env.DEV
        ? [
            {
              path: ROUTES.designSystem,
              element: (
                <Lazy>
                  <DesignSystemPage />
                </Lazy>
              ),
            },
          ]
        : []),
      {
        path: '*',
        element: (
          <RoutePlaceholder
            title="Page not found"
            route="*"
            taskLabel="404"
            description="The page you asked for does not exist. Head back to the welcome screen."
            showRouteIndex
          />
        ),
      },
    ],
  },
]);
