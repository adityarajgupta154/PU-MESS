import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getRedirectResult,
  linkWithCredential,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type AuthCredential,
  type User,
} from 'firebase/auth';
import { Timestamp, doc, getDoc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { callFreeApi } from '@/lib/apiClient';
import { env } from '@/lib/env';
import type {
  AccountType,
  HostelCategory,
  UserRole,
  VerificationLevel,
  VerificationStatus,
} from '@/types/domain';
import { isParulEmail, normalizeEmail, toSafeAuthError } from './validators';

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

interface AuthSyncResponse {
  uid: string;
  nickname: string;
  fullName?: string;
  accountType: AccountType;
  verificationStatus: VerificationStatus;
  verificationLevel: VerificationLevel | null;
  hostelCategory: HostelCategory | null;
  hostelId: string | null;
  needsCompleteProfile: boolean;
  needsGoogleMigration?: boolean;
  role: UserRole;
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: SafeUserProfile | null;
  loading: boolean;
  authReady: boolean;
  isAuthenticated: boolean;
  isVerified: boolean;
  isPending: boolean;
  isIncomplete: boolean;
  isSuspended: boolean;
  needsCompleteProfile: boolean;
  needsHostel: boolean;
  pendingGoogleCredential: AuthCredential | null;
  pendingLinkEmail: string | null;
  finishingRedirect: boolean;
  authRedirectError: string | null;
  clearAuthRedirectError: () => void;
  clearPendingGoogleLink: () => void;
  signInWithGoogle: () => Promise<'signed_in' | 'redirecting' | 'needs_link' | 'closed'>;
  signUpWithParulEmail: (email: string, password: string, nickname?: string) => Promise<void>;
  signInWithParulEmail: (email: string, password: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerification: () => Promise<VerificationStatus>;
  sendParulPasswordReset: (email: string) => Promise<void>;
  reloadProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function getActionUrl() {
  return `${window.location.origin}/auth/action`;
}

async function dispatchVerificationEmail(user: User) {
  if (import.meta.env.VITE_EMAIL_PROVIDER === 'custom') {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/send-verification-email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({}),
    });
    if (res.ok) return;
  }
  await sendEmailVerification(user, { url: getActionUrl(), handleCodeInApp: false });
}

const REDIRECT_PENDING_KEY = 'pumess_google_redirect_pending';

function readRedirectFlag(): boolean {
  try {
    return window.sessionStorage.getItem(REDIRECT_PENDING_KEY) === '1';
  } catch {
    return false;
  }
}

function setRedirectFlag(active: boolean) {
  try {
    if (active) {
      window.sessionStorage.setItem(REDIRECT_PENDING_KEY, '1');
    } else {
      window.sessionStorage.removeItem(REDIRECT_PENDING_KEY);
    }
  } catch {
    // Ignore storage access errors in restricted webviews.
  }
}

function shouldPreferRedirect(): boolean {
  if (typeof window === 'undefined') return false;
  const isInApp = /FBAN|FBAV|Instagram|Line|WebView|wv\)/i.test(navigator.userAgent);
  if (isInApp) return true;
  // On standalone PWAs, only auto-prefer redirect when the same-origin `/__/auth/*`
  // reverse proxy is active (authDomain === current host). Otherwise Chrome's
  // third-party storage partitioning breaks cross-origin redirect and causes a
  // silent refresh loop; signInWithPopup works reliably in Android Chrome PWAs.
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches;
  const isSameOriginAuth = env.firebase.authDomain === window.location.hostname;
  return isStandalone && isSameOriginAuth;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<SafeUserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [pendingGoogleCredential, setPendingGoogleCredential] = useState<AuthCredential | null>(
    null,
  );
  const [pendingLinkEmail, setPendingLinkEmail] = useState<string | null>(null);
  const [finishingRedirect, setFinishingRedirect] = useState(false);
  const [authRedirectError, setAuthRedirectError] = useState<string | null>(null);

  const loadServerProfile = useCallback(async (user: User, nickname?: string) => {
    // 1. Server-authoritative trust-level sync (works on free Vercel stack)
    try {
      const synced = await callFreeApi<AuthSyncResponse>('/api/auth-sync', {});
      await user.getIdToken(true);
      const next: SafeUserProfile = {
        uid: user.uid,
        nickname: synced.nickname || nickname?.trim() || 'Student',
        fullName: synced.fullName || user.displayName || '',
        accountType: synced.accountType,
        verificationStatus: synced.verificationStatus,
        verificationLevel: synced.verificationLevel,
        hostelCategory: synced.hostelCategory,
        hostelId: synced.hostelId,
        hostelChangedAt: null,
        needsGoogleMigration: synced.needsGoogleMigration,
        role: synced.role,
      };
      // Also grab hostelChangedAt from owner's Firestore doc if available
      const snap = await getDoc(doc(db, 'users', user.uid)).catch(() => null);
      if (snap?.exists() && snap.data().hostelChangedAt instanceof Timestamp) {
        next.hostelChangedAt = snap.data().hostelChangedAt.toMillis();
      }
      setProfile(next);
      return next;
    } catch {
      // Fallback when running plain local Vite without Vercel /api/*
    }

    try {
      const snap = await getDoc(doc(db, 'users', user.uid));
      if (snap.exists()) {
        const data = snap.data();
        const isVerifiedParul = Boolean(user.emailVerified && isParulEmail(user.email ?? ''));
        const loaded: SafeUserProfile = {
          uid: user.uid,
          nickname: typeof data.nickname === 'string' ? data.nickname : 'Student',
          fullName: typeof data.fullName === 'string' ? data.fullName : (user.displayName ?? ''),
          accountType:
            data.accountType === 'first_year' || !isParulEmail(user.email ?? '')
              ? 'first_year'
              : 'email',
          verificationStatus:
            data.verificationStatus === 'suspended'
              ? 'suspended'
              : data.verificationStatus === 'verified' || isVerifiedParul
                ? 'verified'
                : data.enrollmentNumber
                  ? 'pending'
                  : 'incomplete',
          verificationLevel:
            (data.verificationLevel as VerificationLevel | null | undefined) ??
            (isVerifiedParul ? 'domain_verified' : null),
          hostelCategory:
            data.hostelCategory === 'boys' || data.hostelCategory === 'girls'
              ? data.hostelCategory
              : null,
          hostelId: typeof data.hostelId === 'string' ? data.hostelId : null,
          hostelChangedAt:
            data.hostelChangedAt instanceof Timestamp ? data.hostelChangedAt.toMillis() : null,
          needsGoogleMigration: Boolean(data.needsGoogleMigration),
          role:
            data.role === 'super_admin' || data.role === 'hostel_admin' || data.role === 'moderator'
              ? data.role
              : 'student',
        };
        setProfile(loaded);
        return loaded;
      }
    } catch {
      // Fail closed below
    }

    const isVerifiedParul = Boolean(user.emailVerified && isParulEmail(user.email ?? ''));
    const minimal: SafeUserProfile = {
      uid: user.uid,
      nickname: nickname?.trim() || 'Student',
      fullName: user.displayName ?? '',
      accountType: isParulEmail(user.email ?? '') ? 'email' : 'first_year',
      verificationStatus: isVerifiedParul
        ? 'verified'
        : isParulEmail(user.email ?? '')
          ? 'pending'
          : 'incomplete',
      verificationLevel: isVerifiedParul ? 'domain_verified' : null,
      hostelCategory: null,
      hostelId: null,
      hostelChangedAt: null,
      role: 'student',
    };
    setProfile(minimal);
    return minimal;
  }, []);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    async function bootstrapAuth() {
      const hadRedirectFlag = readRedirectFlag();
      if (hadRedirectFlag) {
        setFinishingRedirect(true);
      }

      let redirectUser: User | null = null;
      try {
        const result = await Promise.race([
          getRedirectResult(auth),
          new Promise<null>((resolve) => {
            window.setTimeout(() => resolve(null), 10000);
          }),
        ]);
        if (result?.user) {
          redirectUser = result.user;
        }
      } catch (err) {
        if (!cancelled) {
          const code = (err as { code?: string })?.code ?? '';
          if (code === 'auth/account-exists-with-different-credential') {
            const pendingCred = GoogleAuthProvider.credentialFromError(
              err as Parameters<typeof GoogleAuthProvider.credentialFromError>[0],
            );
            const email = (err as { customData?: { email?: string } })?.customData?.email ?? null;
            if (pendingCred) {
              setPendingGoogleCredential(pendingCred);
              setPendingLinkEmail(email);
            }
            setAuthRedirectError(
              `An account already exists for ${email ?? 'this email'} with a password. Sign in with your Parul email and password below to link Google automatically.`,
            );
          } else {
            setAuthRedirectError(
              toSafeAuthError(
                err,
                'Google sign-in could not complete after returning to the app. Please try again.',
              ),
            );
          }
        }
      } finally {
        if (hadRedirectFlag) {
          setRedirectFlag(false);
          if (!cancelled) setFinishingRedirect(false);
        }
      }

      if (cancelled) return;

      if (hadRedirectFlag && !redirectUser && !auth.currentUser) {
        setAuthRedirectError(
          'Google sign-in did not finish because this browser blocked redirect storage. Please tap "Continue with Google" again (or open in Chrome).',
        );
      }

      unsubscribe = onAuthStateChanged(auth, async (user) => {
        if (cancelled) return;
        setFirebaseUser(user);
        if (!user) {
          setProfile(null);
          setLoading(false);
          return;
        }

        await loadServerProfile(user);
        if (!cancelled) setLoading(false);
      });
    }

    void bootstrapAuth();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [loadServerProfile]);

  // Live listener on owner's own users/{uid} doc so admin approval unlocks posting
  // immediately without logging the student out or requiring a manual refresh.
  useEffect(() => {
    if (!firebaseUser) return;
    const unsubscribe = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        const nextStatus =
          data.verificationStatus === 'suspended'
            ? 'suspended'
            : data.verificationStatus === 'verified'
              ? 'verified'
              : data.verificationStatus === 'incomplete'
                ? 'incomplete'
                : 'pending';
        const nextLevel = (data.verificationLevel as VerificationLevel | null | undefined) ?? null;

        setProfile((prev) => {
          if (!prev) return prev;
          const statusChanged = prev.verificationStatus !== nextStatus;
          if (statusChanged && nextStatus === 'verified') {
            // Refresh Firebase ID token in background so new custom claim is active immediately
            void firebaseUser.getIdToken(true).catch(() => undefined);
          }
          if (
            prev.verificationStatus === nextStatus &&
            prev.verificationLevel === nextLevel &&
            prev.hostelId === (typeof data.hostelId === 'string' ? data.hostelId : prev.hostelId)
          ) {
            return prev;
          }
          return {
            ...prev,
            verificationStatus: nextStatus,
            verificationLevel: nextLevel ?? prev.verificationLevel,
            hostelId: typeof data.hostelId === 'string' ? data.hostelId : prev.hostelId,
            hostelCategory:
              data.hostelCategory === 'boys' || data.hostelCategory === 'girls'
                ? data.hostelCategory
                : prev.hostelCategory,
          };
        });
      },
      () => undefined,
    );
    return () => unsubscribe();
  }, [firebaseUser]);

  const signInWithGoogle = useCallback(async (): Promise<
    'signed_in' | 'redirecting' | 'needs_link' | 'closed'
  > => {
    const provider = new GoogleAuthProvider();
    provider.addScope('email');
    provider.addScope('profile');
    provider.setCustomParameters({ prompt: 'select_account' });

    setAuthRedirectError(null);

    if (shouldPreferRedirect()) {
      setRedirectFlag(true);
      await signInWithRedirect(auth, provider);
      return 'redirecting';
    }

    try {
      const cred = await signInWithPopup(auth, provider);
      await loadServerProfile(cred.user);
      return 'signed_in';
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return 'closed';
      }
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        setRedirectFlag(true);
        await signInWithRedirect(auth, provider);
        return 'redirecting';
      }
      if (code === 'auth/account-exists-with-different-credential') {
        const pendingCred = GoogleAuthProvider.credentialFromError(
          err as Parameters<typeof GoogleAuthProvider.credentialFromError>[0],
        );
        const email = (err as { customData?: { email?: string } })?.customData?.email ?? null;
        if (pendingCred) {
          setPendingGoogleCredential(pendingCred);
          setPendingLinkEmail(email);
        }
        return 'needs_link';
      }
      throw err;
    }
  }, [loadServerProfile]);

  const signUpWithParulEmail = useCallback(
    async (rawEmail: string, password: string, nickname?: string) => {
      const email = normalizeEmail(rawEmail);
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      if (pendingGoogleCredential) {
        await linkWithCredential(cred.user, pendingGoogleCredential).catch(() => undefined);
        setPendingGoogleCredential(null);
        setPendingLinkEmail(null);
      }
      await dispatchVerificationEmail(cred.user);
      await loadServerProfile(cred.user, nickname);
    },
    [loadServerProfile, pendingGoogleCredential],
  );

  const signInWithParulEmail = useCallback(
    async (rawEmail: string, password: string) => {
      const email = normalizeEmail(rawEmail);
      const cred = await signInWithEmailAndPassword(auth, email, password);
      if (pendingGoogleCredential) {
        await linkWithCredential(cred.user, pendingGoogleCredential).catch(() => undefined);
        setPendingGoogleCredential(null);
        setPendingLinkEmail(null);
      }
      await loadServerProfile(cred.user);
    },
    [loadServerProfile, pendingGoogleCredential],
  );

  const clearAuthRedirectError = useCallback(() => {
    setAuthRedirectError(null);
  }, []);

  const clearPendingGoogleLink = useCallback(() => {
    setPendingGoogleCredential(null);
    setPendingLinkEmail(null);
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) throw new Error('Please sign in first.');
    await dispatchVerificationEmail(auth.currentUser);
  }, []);

  const refreshVerification = useCallback(async (): Promise<VerificationStatus> => {
    if (!auth.currentUser) return 'pending';
    await auth.currentUser.reload();
    const updated = await loadServerProfile(auth.currentUser);
    return updated.verificationStatus;
  }, [loadServerProfile]);

  const sendParulPasswordReset = useCallback(async (rawEmail: string) => {
    await sendPasswordResetEmail(auth, normalizeEmail(rawEmail), {
      url: getActionUrl(),
      handleCodeInApp: false,
    });
  }, []);

  const reloadProfile = useCallback(async () => {
    if (!auth.currentUser) return;
    await loadServerProfile(auth.currentUser);
  }, [loadServerProfile]);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
    setProfile(null);
    setPendingGoogleCredential(null);
    setPendingLinkEmail(null);
  }, []);

  const isAuthenticated = Boolean(firebaseUser);
  const isSuspended = profile?.verificationStatus === 'suspended';
  const isIncomplete = Boolean(
    firebaseUser &&
    profile?.accountType === 'first_year' &&
    profile.verificationStatus === 'incomplete',
  );
  const isVerified = Boolean(
    firebaseUser &&
    profile &&
    profile.verificationStatus === 'verified' &&
    (profile.accountType === 'first_year' || firebaseUser.emailVerified),
  );
  const isPending = Boolean(firebaseUser && !isVerified && !isSuspended && !isIncomplete);
  const needsCompleteProfile = isIncomplete;
  const needsHostel = Boolean(
    (isVerified || (isPending && profile?.accountType === 'first_year')) && !profile?.hostelId,
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        loading,
        authReady: !loading,
        isAuthenticated,
        isVerified,
        isPending,
        isIncomplete,
        isSuspended,
        needsCompleteProfile,
        needsHostel,
        pendingGoogleCredential,
        pendingLinkEmail,
        finishingRedirect,
        authRedirectError,
        clearAuthRedirectError,
        clearPendingGoogleLink,
        signInWithGoogle,
        signUpWithParulEmail,
        signInWithParulEmail,
        resendVerificationEmail,
        refreshVerification,
        sendParulPasswordReset,
        reloadProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
