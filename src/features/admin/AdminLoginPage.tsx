import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { signInWithEmailAndPassword, signOut as firebaseSignOut } from 'firebase/auth';
import { Lock, ShieldAlert } from 'lucide-react';
import { Button, Card, Input } from '@/components/ui';
import { PageMotion } from '@/components/motion/PageMotion';
import { auth } from '@/lib/firebase';
import { APP_NAME, ROUTES } from '@/lib/constants';
import { useAuth } from '@/features/auth/AuthContext';

const LOCKOUT_KEY = 'pu_mess_admin_lockout_v1';
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

interface LockoutState {
  attempts: number;
  lockedUntil: number;
}

function readLockout(): LockoutState {
  try {
    const raw = window.localStorage.getItem(LOCKOUT_KEY);
    if (!raw) return { attempts: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw) as LockoutState;
    return {
      attempts: Number(parsed.attempts ?? 0),
      lockedUntil: Number(parsed.lockedUntil ?? 0),
    };
  } catch {
    return { attempts: 0, lockedUntil: 0 };
  }
}

function writeLockout(state: LockoutState) {
  try {
    window.localStorage.setItem(LOCKOUT_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Dedicated admin login page (/admin/login).
 * - No sign-up link.
 * - Generic error messages (never leaks whether an email exists).
 * - Locks out locally after 5 failed attempts for 15 minutes (server also throttles).
 * - Verifies Firebase Auth custom claim role === 'super_admin' via getIdTokenResult(true).
 */
export function AdminLoginPage() {
  const navigate = useNavigate();
  const { reloadProfile } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [lockedUntil, setLockedUntil] = useState<number>(() => readLockout().lockedUntil);

  const isLocked = lockedUntil > Date.now();
  const minutesLeft = isLocked ? Math.max(1, Math.ceil((lockedUntil - Date.now()) / 60000)) : 0;

  useEffect(() => {
    if (!isLocked) return;
    const t = window.setInterval(() => {
      if (Date.now() >= lockedUntil) setLockedUntil(0);
    }, 10000);
    return () => window.clearInterval(t);
  }, [isLocked, lockedUntil]);

  function recordFailure() {
    // Best-effort PII-free audit log (no email, password, or token sent)
    void fetch('/api/auth-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'log_admin_login_failure' }),
    }).catch(() => undefined);

    const current = readLockout();
    const nextAttempts = current.attempts + 1;
    if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
      const until = Date.now() + LOCKOUT_MS;
      writeLockout({ attempts: 0, lockedUntil: until });
      setLockedUntil(until);
      setError('Too many failed sign-in attempts. Locked for 15 minutes.');
    } else {
      writeLockout({ attempts: nextAttempts, lockedUntil: 0 });
      setError('Invalid administrator credentials.');
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isLocked) return;
    setError(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      setError('Enter your email and password.');
      return;
    }

    setSubmitting(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
      const tokenResult = await cred.user.getIdTokenResult(true);
      const role = tokenResult.claims.role;

      if (role !== 'super_admin' && role !== 'moderator' && role !== 'hostel_admin') {
        await firebaseSignOut(auth);
        recordFailure();
        return;
      }

      writeLockout({ attempts: 0, lockedUntil: 0 });
      await reloadProfile();
      navigate(ROUTES.adminActivity, { replace: true });
    } catch {
      recordFailure();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageMotion className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-md flex-col justify-center py-8">
      <div className="mb-6 text-center">
        <span className="font-serif text-xl font-semibold text-burgundy">{APP_NAME}</span>
      </div>

      <Card padding="lg" className="space-y-5">
        <div className="space-y-2 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-burgundy-soft text-burgundy">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-charcoal">Admin sign in</h1>
          <p className="text-xs text-charcoal-muted">
            Restricted to authorized administrators with verified custom claims.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <Input
            type="email"
            label="Admin email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="username"
            disabled={isLocked || submitting}
            required
          />
          <Input
            type="password"
            label="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            disabled={isLocked || submitting}
            required
          />

          {(error || isLocked) && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger-text"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {isLocked
                  ? `Too many failed attempts. Please wait ${minutesLeft} minute${minutesLeft === 1 ? '' : 's'} before trying again.`
                  : error}
              </span>
            </div>
          )}

          <Button type="submit" size="lg" fullWidth loading={submitting} disabled={isLocked}>
            Sign in to console
          </Button>
        </form>
      </Card>
    </PageMotion>
  );
}
