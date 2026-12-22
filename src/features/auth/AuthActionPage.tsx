import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  applyActionCode,
  confirmPasswordReset,
  verifyPasswordResetCode,
} from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  MailWarning,
  Send,
} from 'lucide-react';
import { Button, Card, Input, useToast } from '@/components/ui';
import { PageMotion } from '@/components/motion/PageMotion';
import { auth } from '@/lib/firebase';
import { APP_DISCLAIMER, APP_NAME, ROUTES } from '@/lib/constants';
import { useAuth } from './AuthContext';
import { isValidPassword, toSafeAuthError } from './validators';

type VerifyViewState = 'verifying' | 'success' | 'expired' | 'error';
type ResetViewState = 'checking' | 'form' | 'reset_done' | 'expired' | 'error';

const RESEND_COOLDOWN_SECONDS = 60;

export function AuthActionPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { isAuthenticated, needsHostel, refreshVerification, resendVerificationEmail } = useAuth();

  const mode = searchParams.get('mode') ?? '';
  const oobCode = searchParams.get('oobCode') ?? '';

  const [verifyState, setVerifyState] = useState<VerifyViewState>('verifying');
  const [verifyMessage, setVerifyMessage] = useState('');
  const [resetState, setResetState] = useState<ResetViewState>('checking');
  const [resetEmail, setResetEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [submittingReset, setSubmittingReset] = useState(false);

  const [resending, setResending] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setTimeout(() => setCooldownSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldownSeconds]);

  useEffect(() => {
    let active = true;

    async function handleVerifyEmail() {
      if (!oobCode) {
        if (active) {
          setVerifyState('expired');
          setVerifyMessage('This verification link is incomplete or invalid.');
        }
        return;
      }

      try {
        await applyActionCode(auth, oobCode);
        if (auth.currentUser) {
          await refreshVerification().catch(() => undefined);
        }
        if (active) setVerifyState('success');
      } catch (err) {
        const code = (err as { code?: string })?.code ?? '';
        if (!active) return;
        if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
          setVerifyState('expired');
          setVerifyMessage(
            code === 'auth/expired-action-code'
              ? 'This verification link has expired. Request a fresh link to finish verifying your account.'
              : 'This verification link has already been used or is no longer valid.',
          );
        } else {
          setVerifyState('error');
          setVerifyMessage(
            toSafeAuthError(err, 'We could not verify your email right now. Please try again.'),
          );
        }
      }
    }

    async function handleCheckResetCode() {
      if (!oobCode) {
        if (active) setResetState('expired');
        return;
      }
      try {
        const email = await verifyPasswordResetCode(auth, oobCode);
        if (active) {
          setResetEmail(email);
          setResetState('form');
        }
      } catch {
        if (active) setResetState('expired');
      }
    }

    if (mode === 'verifyEmail') {
      void handleVerifyEmail();
    } else if (mode === 'resetPassword') {
      void handleCheckResetCode();
    }

    return () => {
      active = false;
    };
  }, [mode, oobCode, refreshVerification]);

  async function handleSendNewLink() {
    if (!isAuthenticated) {
      navigate(ROUTES.login);
      return;
    }
    setResending(true);
    try {
      await resendVerificationEmail();
      setCooldownSeconds(RESEND_COOLDOWN_SECONDS);
      showToast({
        tone: 'success',
        title: 'New verification email sent',
        description: 'Check your Parul inbox and spam folder.',
      });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Could not send link',
        description: toSafeAuthError(err),
      });
    } finally {
      setResending(false);
    }
  }

  async function handlePasswordResetSubmit(e: FormEvent) {
    e.preventDefault();
    setResetError(null);
    const pwErr = isValidPassword(newPassword);
    if (pwErr) {
      setResetError(pwErr);
      return;
    }
    if (newPassword !== confirmPassword) {
      setResetError('Passwords do not match.');
      return;
    }
    setSubmittingReset(true);
    try {
      await confirmPasswordReset(auth, oobCode, newPassword);
      setResetState('reset_done');
    } catch (err) {
      setResetError(toSafeAuthError(err, 'Could not reset password. The link may have expired.'));
    } finally {
      setSubmittingReset(false);
    }
  }

  function handleContinueAfterVerify() {
    if (!isAuthenticated) {
      navigate(ROUTES.login, { replace: true });
      return;
    }
    navigate(needsHostel ? ROUTES.selectCategory : ROUTES.dashboard, { replace: true });
  }

  return (
    <PageMotion className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-md flex-col justify-center py-8">
      <div className="mb-6 text-center">
        <span className="font-serif text-xl font-semibold text-burgundy">{APP_NAME}</span>
      </div>

      <Card padding="lg" className="space-y-5 text-center">
        {mode === 'verifyEmail' ? (
          verifyState === 'verifying' ? (
            <>
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-burgundy-soft text-burgundy">
                <Loader2 className="h-7 w-7 animate-spin" aria-hidden="true" />
              </div>
              <h1 className="font-serif text-2xl font-semibold text-charcoal">
                Verifying your email…
              </h1>
              <p className="text-sm text-charcoal-muted">
                Hold on a moment while we confirm your Parul University address.
              </p>
            </>
          ) : verifyState === 'success' ? (
            <>
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sage-soft text-sage">
                <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
              </div>
              <h1 className="font-serif text-2xl font-semibold text-charcoal">Email verified</h1>
              <p className="text-sm leading-relaxed text-charcoal-muted">
                Your @paruluniversity.ac.in account is now verified and ready to use.
              </p>
              <Button size="lg" fullWidth onClick={handleContinueAfterVerify}>
                {isAuthenticated
                  ? 'Email verified, continue to PU Mess Today'
                  : 'Continue to sign in'}
              </Button>
            </>
          ) : verifyState === 'expired' ? (
            <>
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-warning-soft text-warning">
                <MailWarning className="h-7 w-7" aria-hidden="true" />
              </div>
              <h1 className="font-serif text-2xl font-semibold text-charcoal">
                Link expired or already used
              </h1>
              <p className="text-sm leading-relaxed text-charcoal-muted">{verifyMessage}</p>
              <div className="space-y-2.5">
                <Button
                  size="lg"
                  fullWidth
                  disabled={cooldownSeconds > 0}
                  loading={resending}
                  leftIcon={<Send className="h-4 w-4" />}
                  onClick={() => void handleSendNewLink()}
                >
                  {cooldownSeconds > 0
                    ? `Send a new link (${cooldownSeconds}s)`
                    : isAuthenticated
                      ? 'Send a new link'
                      : 'Sign in to send a new link'}
                </Button>
                <Link to={ROUTES.login} className="block">
                  <Button variant="ghost" fullWidth>
                    Back to login
                  </Button>
                </Link>
              </div>
            </>
          ) : (
            <>
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-danger-soft text-danger">
                <AlertCircle className="h-7 w-7" aria-hidden="true" />
              </div>
              <h1 className="font-serif text-2xl font-semibold text-charcoal">
                Verification failed
              </h1>
              <p className="text-sm text-charcoal-muted">{verifyMessage}</p>
              <Link to={ROUTES.verify} className="block">
                <Button variant="primary" fullWidth>
                  Go to verification page
                </Button>
              </Link>
            </>
          )
        ) : mode === 'resetPassword' ? (
          resetState === 'checking' ? (
            <>
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-burgundy-soft text-burgundy">
                <Loader2 className="h-7 w-7 animate-spin" aria-hidden="true" />
              </div>
              <h1 className="font-serif text-2xl font-semibold text-charcoal">
                Checking reset link…
              </h1>
            </>
          ) : resetState === 'form' ? (
            <form onSubmit={(e) => void handlePasswordResetSubmit(e)} className="space-y-4 text-left">
              <div className="text-center">
                <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-burgundy-soft text-burgundy">
                  <KeyRound className="h-7 w-7" aria-hidden="true" />
                </div>
                <h1 className="font-serif text-2xl font-semibold text-charcoal">
                  Choose a new password
                </h1>
                {resetEmail && (
                  <p className="mt-1 text-xs text-charcoal-muted">For {resetEmail}</p>
                )}
              </div>

              <Input
                type="password"
                label="New password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="At least 8 characters"
              />
              <Input
                type="password"
                label="Confirm new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Repeat new password"
              />

              {resetError && (
                <div
                  role="alert"
                  className="rounded-xl border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger-text"
                >
                  {resetError}
                </div>
              )}

              <Button type="submit" size="lg" fullWidth loading={submittingReset}>
                Reset password
              </Button>
            </form>
          ) : resetState === 'reset_done' ? (
            <>
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sage-soft text-sage">
                <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
              </div>
              <h1 className="font-serif text-2xl font-semibold text-charcoal">Password updated</h1>
              <p className="text-sm text-charcoal-muted">
                You can now sign in to {APP_NAME} with your new password.
              </p>
              <Link to={ROUTES.login} className="block">
                <Button size="lg" fullWidth>
                  Sign in
                </Button>
              </Link>
            </>
          ) : (
            <>
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-warning-soft text-warning">
                <MailWarning className="h-7 w-7" aria-hidden="true" />
              </div>
              <h1 className="font-serif text-2xl font-semibold text-charcoal">
                Reset link expired
              </h1>
              <p className="text-sm text-charcoal-muted">
                This password reset link is expired or was already used. Request a fresh one from
                the login screen.
              </p>
              <Link to={ROUTES.login} className="block">
                <Button size="lg" fullWidth>
                  Back to login
                </Button>
              </Link>
            </>
          )
        ) : (
          <>
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-cream-deep text-charcoal-muted">
              <AlertCircle className="h-7 w-7" aria-hidden="true" />
            </div>
            <h1 className="font-serif text-2xl font-semibold text-charcoal">Invalid action link</h1>
            <p className="text-sm text-charcoal-muted">
              We didn’t recognize this link. Please open the latest email from {APP_NAME} or sign
              in below.
            </p>
            <Link to={ROUTES.login} className="block">
              <Button size="lg" fullWidth>
                Go to login
              </Button>
            </Link>
          </>
        )}
      </Card>

      <p className="mt-6 text-center text-xs text-charcoal-subtle">{APP_DISCLAIMER}</p>
    </PageMotion>
  );
}
