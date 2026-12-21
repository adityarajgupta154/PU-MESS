import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { Timestamp, doc, getDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { auth, db, functions } from '@/lib/firebase';
import { env } from '@/lib/env';
import type { AccountType, HostelCategory, UserRole, VerificationStatus } from '@/types/domain';
import {
  enrollmentToInternalEmail,
  isParulEmail,
  normalizeEmail,
  normalizeEnrollment,
} from './validators';

/**
 * Safe client-side profile projection (never exposes raw email or enrollmentNumber in UI state).
 */
export interface SafeUserProfile {
  uid: string;
  nickname: string;
  accountType: AccountType;
  verificationStatus: VerificationStatus;
  hostelCategory: HostelCategory | null;
  hostelId: string | null;
  hostelChangedAt: number | null;
  role: UserRole;
}

interface RegisterFirstYearResponse {
  customToken: string;
  verificationStatus: 'verified' | 'pending';
}

interface SyncVerificationResponse {
  verificationStatus: VerificationStatus;
  role: UserRole;
  accountType: AccountType;
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: SafeUserProfile | null;
  loading: boolean;
  isAuthenticated: boolean;
  isVerified: boolean;
  isPending: boolean;
  isSuspended: boolean;
  needsHostel: boolean;
  signUpWithParulEmail: (email: string, password: string, nickname?: string) => Promise<void>;
  signInWithParulEmail: (email: string, password: string) => Promise<void>;
  registerWithEnrollment: (
    enrollment: string,
    password: string,
    nickname?: string,
  ) => Promise<VerificationStatus>;
  signInWithEnrollment: (enrollment: string, password: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerification: () => Promise<VerificationStatus>;
  sendParulPasswordReset: (email: string) => Promise<void>;
  reloadProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const ensureProfileFn = httpsCallable<{ nickname?: string }, SafeUserProfile>(
  functions,
  'ensureUserProfile',
);
const registerFirstYearFn = httpsCallable<
  { enrollmentNumber: string; password: string; nickname?: string },
  RegisterFirstYearResponse
>(functions, 'registerFirstYear');
const syncVerificationFn = httpsCallable<void, SyncVerificationResponse>(
  functions,
  'syncVerificationStatus',
);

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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<SafeUserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadServerProfile = useCallback(async (user: User, nickname?: string) => {
    if (env.useFunctionsHostel) {
      try {
        const result = await ensureProfileFn(nickname ? { nickname } : {});
        setProfile(result.data);
        return result.data;
      } catch {
        // Fall through to direct Firestore read on Spark / unreachable functions.
      }
    }

    // Spark-safe fallback: read owner's own users/{uid} doc directly (rules lock to owner/admin).
    try {
      const snap = await getDoc(doc(db, 'users', user.uid));
      if (snap.exists()) {
        const data = snap.data();
        const isVerifiedParul = Boolean(user.emailVerified && isParulEmail(user.email ?? ''));
        const loaded: SafeUserProfile = {
          uid: user.uid,
          nickname: typeof data.nickname === 'string' ? data.nickname : 'Student',
          accountType:
            data.accountType === 'first_year' || user.email?.endsWith('@enroll.pumess.internal')
              ? 'first_year'
              : 'email',
          verificationStatus:
            data.verificationStatus === 'suspended'
              ? 'suspended'
              : data.verificationStatus === 'verified' || isVerifiedParul
                ? 'verified'
                : 'pending',
          hostelCategory:
            data.hostelCategory === 'boys' || data.hostelCategory === 'girls'
              ? data.hostelCategory
              : null,
          hostelId: typeof data.hostelId === 'string' ? data.hostelId : null,
          hostelChangedAt:
            data.hostelChangedAt instanceof Timestamp ? data.hostelChangedAt.toMillis() : null,
          role:
            data.role === 'super_admin' || data.role === 'hostel_admin' || data.role === 'moderator'
              ? data.role
              : 'student',
        };
        setProfile(loaded);
        return loaded;
      }
    } catch {
      // Ignore read errors if rules deny before verification.
    }

    const isVerifiedParul = Boolean(user.emailVerified && isParulEmail(user.email ?? ''));
    const minimal: SafeUserProfile = {
      uid: user.uid,
      nickname: nickname?.trim() || 'Student',
      accountType: user.email?.endsWith('@enroll.pumess.internal') ? 'first_year' : 'email',
      verificationStatus: isVerifiedParul ? 'verified' : 'pending',
      hostelCategory: null,
      hostelId: null,
      hostelChangedAt: null,
      role: 'student',
    };
    setProfile(minimal);
    return minimal;
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setLoading(false);
        return;
      }

      await loadServerProfile(user);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [loadServerProfile]);

  const signUpWithParulEmail = useCallback(
    async (rawEmail: string, password: string, nickname?: string) => {
      const email = normalizeEmail(rawEmail);
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await dispatchVerificationEmail(cred.user);
      await loadServerProfile(cred.user, nickname);
    },
    [loadServerProfile],
  );

  const signInWithParulEmail = useCallback(
    async (rawEmail: string, password: string) => {
      const email = normalizeEmail(rawEmail);
      const cred = await signInWithEmailAndPassword(auth, email, password);
      await loadServerProfile(cred.user);
    },
    [loadServerProfile],
  );

  const registerWithEnrollment = useCallback(
    async (rawEnrollment: string, password: string, nickname?: string) => {
      const enrollmentNumber = normalizeEnrollment(rawEnrollment);
      const result = await registerFirstYearFn({
        enrollmentNumber,
        password,
        ...(nickname ? { nickname } : {}),
      });
      const cred = await signInWithCustomToken(auth, result.data.customToken);
      await cred.user.getIdToken(true);
      await loadServerProfile(cred.user);
      return result.data.verificationStatus;
    },
    [loadServerProfile],
  );

  const signInWithEnrollment = useCallback(
    async (rawEnrollment: string, password: string) => {
      const internalEmail = enrollmentToInternalEmail(rawEnrollment);
      const cred = await signInWithEmailAndPassword(auth, internalEmail, password);
      await loadServerProfile(cred.user);
    },
    [loadServerProfile],
  );

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) throw new Error('Please sign in first.');
    await dispatchVerificationEmail(auth.currentUser);
  }, []);

  const refreshVerification = useCallback(async (): Promise<VerificationStatus> => {
    if (!auth.currentUser) return 'pending';
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);

    try {
      const res = await syncVerificationFn();
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              verificationStatus: res.data.verificationStatus,
              role: res.data.role,
            }
          : prev,
      );
      return res.data.verificationStatus;
    } catch {
      const fallbackStatus: VerificationStatus =
        auth.currentUser.emailVerified && isParulEmail(auth.currentUser.email ?? '')
          ? 'verified'
          : 'pending';
      setProfile((prev) => (prev ? { ...prev, verificationStatus: fallbackStatus } : prev));
      return fallbackStatus;
    }
  }, []);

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
  }, []);

  const isAuthenticated = Boolean(firebaseUser);
  const isSuspended = profile?.verificationStatus === 'suspended';
  const isVerified = Boolean(
    firebaseUser &&
    profile &&
    profile.verificationStatus === 'verified' &&
    (profile.accountType === 'first_year' || firebaseUser.emailVerified),
  );
  const isPending = Boolean(firebaseUser && !isVerified && !isSuspended);
  const needsHostel = Boolean(isVerified && !profile?.hostelId);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        loading,
        isAuthenticated,
        isVerified,
        isPending,
        isSuspended,
        needsHostel,
        signUpWithParulEmail,
        signInWithParulEmail,
        registerWithEnrollment,
        signInWithEnrollment,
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
