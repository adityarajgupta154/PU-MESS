import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  GoogleAuthProvider,
  browserPopupRedirectResolver,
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
import { auth, startedSignedIn } from '@/lib/firebase';
import { env } from '@/lib/env';
import { readCachedProfile, writeCachedProfile } from '@/lib/profileCache';
import { clearScreens } from '@/lib/screenCache';
import { whenIdle } from '@/lib/whenIdle';
import type { SafeUserProfile, VerificationStatus } from '@/types/domain';
import { fetchServerProfile } from './profileSync';
import { normalizeEmail, toSafeAuthError } from './validators';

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
  // A returning student's screens open from the saved profile while the session is restored.
  const [profile, setProfile] = useState<SafeUserProfile | null>(() =>
    startedSignedIn ? readCachedProfile() : null,
  );
  const [loading, setLoading] = useState(!startedSignedIn);
  const syncInFlight = useRef<{ uid: string; result: Promise<SafeUserProfile> } | null>(null);
  const [pendingGoogleCredential, setPendingGoogleCredential] = useState<AuthCredential | null>(
    null,
  );
  const [pendingLinkEmail, setPendingLinkEmail] = useState<string | null>(null);
  const [finishingRedirect, setFinishingRedirect] = useState(false);
  const [authRedirectError, setAuthRedirectError] = useState<string | null>(null);

  const loadServerProfile = useCallback(async (user: User, nickname?: string) => {
    const result = fetchServerProfile(user, nickname);
    syncInFlight.current = { uid: user.uid, result };
    try {
      const next = await result;
      setProfile((prev) => ({
        ...next,
        hostelChangedAt:
          next.hostelChangedAt ?? (prev?.uid === next.uid ? prev.hostelChangedAt : null),
      }));
      return next;
    } finally {
      if (syncInFlight.current?.result === result) syncInFlight.current = null;
    }
  }, []);

  /** Signing in also triggers onAuthStateChanged. This joins its request instead of a second one. */
  const joinServerProfile = useCallback(
    async (user: User) => {
      const pending = syncInFlight.current;
      if (pending?.uid === user.uid) await pending.result;
      else await loadServerProfile(user);
    },
    [loadServerProfile],
  );

  useEffect(() => {
    if (profile) writeCachedProfile(profile);
  }, [profile]);

  // App Check loads after the first paint. Firestore and Functions start it themselves.
  useEffect(() => {
    if (env.appCheckSiteKey) whenIdle(() => void import('@/lib/appCheck'));
  }, []);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    function listenToAuthState() {
      unsubscribe = onAuthStateChanged(auth, async (user) => {
        if (cancelled) return;
        setFirebaseUser(user);

        const cached = readCachedProfile();
        if (cached && cached.uid !== user?.uid) {
          writeCachedProfile(null);
          clearScreens();
          setProfile(null);
          setLoading(true);
        }
        if (!user) {
          setProfile(null);
          setLoading(false);
          return;
        }

        await loadServerProfile(user);
        if (!cancelled) setLoading(false);
      });
    }

    async function bootstrapAuth() {
      // Only a page that Google sign-in just returned to has a redirect result to wait for.
      const hadRedirectFlag = readRedirectFlag();
      if (!hadRedirectFlag) {
        listenToAuthState();
        return;
      }
      setFinishingRedirect(true);

      let redirectUser: User | null = null;
      try {
        const result = await Promise.race([
          getRedirectResult(auth, browserPopupRedirectResolver),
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
        setRedirectFlag(false);
        if (!cancelled) setFinishingRedirect(false);
      }

      if (cancelled) return;

      if (!redirectUser && !auth.currentUser) {
        setAuthRedirectError(
          'Google sign-in did not finish because this browser blocked redirect storage. Please tap "Continue with Google" again (or open in Chrome).',
        );
      }

      listenToAuthState();
    }

    void bootstrapAuth();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [loadServerProfile]);

  // Live listener on owner's own users/{uid} doc so admin approval unlocks posting
  // immediately without logging the student out or requiring a manual refresh.
  const profileUid = profile?.uid;
  useEffect(() => {
    if (!firebaseUser || profileUid !== firebaseUser.uid) return;
    let stopped = false;
    let unsubscribe: (() => void) | undefined;

    void import('./profileDoc')
      .then(({ watchProfileDoc }) => {
        if (stopped) return;
        let lastStatus: VerificationStatus | null = null;
        unsubscribe = watchProfileDoc(firebaseUser.uid, (update) => {
          if (update.verificationStatus === 'verified' && lastStatus && lastStatus !== 'verified') {
            // Refresh the ID token so the new custom claim is active immediately
            void firebaseUser.getIdToken(true).catch(() => undefined);
          }
          lastStatus = update.verificationStatus;
          setProfile((prev) => {
            if (!prev) return prev;
            const next = {
              ...prev,
              verificationStatus: update.verificationStatus,
              verificationLevel: update.verificationLevel ?? prev.verificationLevel,
              hostelId: update.hostelId ?? prev.hostelId,
              hostelCategory: update.hostelCategory ?? prev.hostelCategory,
              hostelChangedAt: update.hostelChangedAt ?? prev.hostelChangedAt,
            };
            const isSame = (Object.keys(next) as (keyof SafeUserProfile)[]).every(
              (key) => next[key] === prev[key],
            );
            return isSame ? prev : next;
          });
        });
      })
      .catch(() => undefined);

    return () => {
      stopped = true;
      unsubscribe?.();
    };
  }, [firebaseUser, profileUid]);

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
      await signInWithRedirect(auth, provider, browserPopupRedirectResolver);
      return 'redirecting';
    }

    try {
      const cred = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
      await joinServerProfile(cred.user);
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
        await signInWithRedirect(auth, provider, browserPopupRedirectResolver);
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
  }, [joinServerProfile]);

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
        // The linked Google account can change the profile, so read it again.
        await loadServerProfile(cred.user);
        return;
      }
      await joinServerProfile(cred.user);
    },
    [joinServerProfile, loadServerProfile, pendingGoogleCredential],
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
    writeCachedProfile(null);
    clearScreens();
    setProfile(null);
    setPendingGoogleCredential(null);
    setPendingLinkEmail(null);
  }, []);

  // A profile without a Firebase user means the saved session is still being restored.
  const isAuthenticated = Boolean(firebaseUser || profile);
  const isSuspended = profile?.verificationStatus === 'suspended';
  const isIncomplete = Boolean(
    isAuthenticated &&
    profile?.accountType === 'first_year' &&
    profile.verificationStatus === 'incomplete',
  );
  const isVerified = Boolean(
    profile &&
    profile.verificationStatus === 'verified' &&
    (profile.accountType === 'first_year' || !firebaseUser || firebaseUser.emailVerified),
  );
  const isPending = isAuthenticated && !isVerified && !isSuspended && !isIncomplete;
  const needsCompleteProfile = isIncomplete;
  const needsHostel = Boolean(
    (isVerified || (isPending && profile?.accountType === 'first_year')) && !profile?.hostelId,
  );

  // Without this, every update here would redraw every screen that uses the profile.
  const value = useMemo(
    () => ({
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
    }),
    [
      firebaseUser,
      profile,
      loading,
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
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
