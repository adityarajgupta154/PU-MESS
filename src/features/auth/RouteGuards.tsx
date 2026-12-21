import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ROUTES } from '@/lib/constants';
import { Skeleton } from '@/components/ui';
import { useAuth } from './AuthContext';

function AuthLoadingFallback() {
  return (
    <div
      role="status"
      aria-label="Checking session"
      className="mx-auto flex min-h-[50vh] max-w-md flex-col items-center justify-center gap-3 px-4"
    >
      <Skeleton className="h-6 w-40" />
      <Skeleton className="h-4 w-64" />
      <Skeleton className="mt-2 h-11 w-full rounded-xl" />
    </div>
  );
}

/** Requires signed-in user (allows pending users, e.g., on /verify). */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { loading, isAuthenticated } = useAuth();
  const location = useLocation();

  if (loading) return <AuthLoadingFallback />;
  if (!isAuthenticated) {
    return <Navigate to={ROUTES.login} state={{ from: location.pathname }} replace />;
  }
  return <>{children}</>;
}

/** Requires signed-in + verified student (for /select-category and /select-hostel). */
export function RequireVerified({ children }: { children: ReactNode }) {
  const { loading, isAuthenticated, isVerified } = useAuth();

  if (loading) return <AuthLoadingFallback />;
  if (!isAuthenticated) return <Navigate to={ROUTES.login} replace />;
  if (!isVerified) return <Navigate to={ROUTES.verify} replace />;
  return <>{children}</>;
}

/** Requires signed-in + verified + hostel selected (for /dashboard, /menu, /upload, etc.). */
export function RequireHostel({ children }: { children: ReactNode }) {
  const { loading, isAuthenticated, isVerified, needsHostel } = useAuth();

  if (loading) return <AuthLoadingFallback />;
  if (!isAuthenticated) return <Navigate to={ROUTES.login} replace />;
  if (!isVerified) return <Navigate to={ROUTES.verify} replace />;
  if (needsHostel) return <Navigate to={ROUTES.selectCategory} replace />;
  return <>{children}</>;
}

/**
 * UX-only guard for /admin/* routes.
 * True security is enforced by Firebase custom claims in Firestore rules & Cloud Functions.
 */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { loading, isAuthenticated, isVerified, profile } = useAuth();

  if (loading) return <AuthLoadingFallback />;
  if (!isAuthenticated) return <Navigate to={ROUTES.login} replace />;
  if (!isVerified) return <Navigate to={ROUTES.verify} replace />;
  if (!profile || !['moderator', 'hostel_admin', 'super_admin'].includes(profile.role)) {
    return <Navigate to={ROUTES.dashboard} replace />;
  }
  return <>{children}</>;
}

/** Returning verified users skip onboarding and land directly on /dashboard (PRD §3.8). */
export function PublicEntryGuard({ children }: { children: ReactNode }) {
  const { loading, isAuthenticated, isVerified, needsHostel } = useAuth();

  if (!loading && isAuthenticated && isVerified) {
    return <Navigate to={needsHostel ? ROUTES.selectCategory : ROUTES.dashboard} replace />;
  }
  return <>{children}</>;
}
