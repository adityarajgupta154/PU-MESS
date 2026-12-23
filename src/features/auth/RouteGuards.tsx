import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { auth } from '@/lib/firebase';
import { ROUTES } from '@/lib/constants';
import { Skeleton } from '@/components/ui';
import { useAuth } from './AuthContext';

function AuthLoadingFallback({ label = 'Signing you in…' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="mx-auto flex min-h-[50dvh] max-w-md flex-col items-center justify-center gap-3 px-4 text-center"
    >
      <p className="font-serif text-lg font-semibold text-charcoal">{label}</p>
      <Skeleton className="h-4 w-56" />
      <Skeleton className="mt-2 h-11 w-full rounded-xl" />
    </div>
  );
}

/** Requires signed-in user (allows pending users, e.g., on /verify). */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { authReady, isAuthenticated } = useAuth();
  const location = useLocation();

  if (!authReady) return <AuthLoadingFallback />;
  if (!isAuthenticated) {
    return <Navigate to={ROUTES.login} state={{ from: location.pathname }} replace />;
  }
  return <>{children}</>;
}

/** Requires signed-in + verified OR pending first-year (after completing enrollment). */
export function RequireVerified({ children }: { children: ReactNode }) {
  const { authReady, isAuthenticated, isVerified, isPending, isIncomplete, profile } = useAuth();

  if (!authReady) return <AuthLoadingFallback />;
  if (!isAuthenticated) return <Navigate to={ROUTES.login} replace />;
  if (isIncomplete) return <Navigate to={ROUTES.completeProfile} replace />;
  if (!isVerified && !(isPending && profile?.accountType === 'first_year')) {
    return <Navigate to={ROUTES.verify} replace />;
  }
  return <>{children}</>;
}

/** Requires signed-in + hostel selected. Pending first-year users may browse read-only. */
export function RequireHostel({ children }: { children: ReactNode }) {
  const { authReady, isAuthenticated, isVerified, isPending, isIncomplete, needsHostel, profile } =
    useAuth();

  if (!authReady) return <AuthLoadingFallback label="Loading your hostel…" />;
  if (!isAuthenticated) return <Navigate to={ROUTES.login} replace />;
  if (isIncomplete) return <Navigate to={ROUTES.completeProfile} replace />;
  if (!isVerified && !(isPending && profile?.accountType === 'first_year')) {
    return <Navigate to={ROUTES.verify} replace />;
  }
  if (needsHostel) return <Navigate to={ROUTES.selectCategory} replace />;
  return <>{children}</>;
}

/**
 * UX-side guard for /admin/* routes.
 * Forces a fresh ID token check via getIdTokenResult(true) and never trusts users/{uid}.role alone.
 * True security is enforced by the same custom claim in Firestore rules & server API routes.
 */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { loading, isAuthenticated, firebaseUser } = useAuth();
  const [claimState, setClaimState] = useState<'checking' | 'allowed' | 'denied'>('checking');

  useEffect(() => {
    let active = true;
    async function verifyClaim() {
      if (loading) return;
      if (!isAuthenticated || !firebaseUser || !auth.currentUser) {
        if (active) setClaimState('denied');
        return;
      }
      try {
        const result = await auth.currentUser.getIdTokenResult(true);
        const role = String(result.claims.role ?? '');
        if (!active) return;
        setClaimState(
          role === 'super_admin' || role === 'moderator' || role === 'hostel_admin'
            ? 'allowed'
            : 'denied',
        );
      } catch {
        if (active) setClaimState('denied');
      }
    }
    void verifyClaim();
    return () => {
      active = false;
    };
  }, [loading, isAuthenticated, firebaseUser]);

  if (loading || claimState === 'checking') return <AuthLoadingFallback />;
  if (!isAuthenticated) return <Navigate to={ROUTES.adminLogin} replace />;
  if (claimState !== 'allowed') return <Navigate to={ROUTES.dashboard} replace />;
  return <>{children}</>;
}

/** Returning verified users skip onboarding and land directly on /dashboard (PRD §3.8). */
export function PublicEntryGuard({ children }: { children: ReactNode }) {
  const {
    authReady,
    finishingRedirect,
    isAuthenticated,
    isVerified,
    isPending,
    isIncomplete,
    needsHostel,
    profile,
  } = useAuth();

  if (finishingRedirect) {
    return <AuthLoadingFallback label="Signing you in…" />;
  }
  if (authReady && isAuthenticated) {
    if (isIncomplete) return <Navigate to={ROUTES.completeProfile} replace />;
    if (isVerified || (isPending && profile?.accountType === 'first_year')) {
      return <Navigate to={needsHostel ? ROUTES.selectCategory : ROUTES.dashboard} replace />;
    }
  }
  return <>{children}</>;
}
