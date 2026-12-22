import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  Ban,
  Clock,
  ExternalLink,
  LogOut,
  MailCheck,
  RefreshCw,
  Send,
} from 'lucide-react';
import { Button, Card, VerificationBadge, useToast } from '@/components/ui';
import { PageMotion } from '@/components/motion/PageMotion';
import { ROUTES } from '@/lib/constants';
import { useAuth } from './AuthContext';
import { toSafeAuthError } from './validators';

const RESEND_COOLDOWN_SECONDS = 60;

export function VerifyPage() {
  const {
    profile,
    isSuspended,
    isVerified,
    needsCompleteProfile,
    needsHostel,
    resendVerificationEmail,
    refreshVerification,
    signOut,
  } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setTimeout(() => setCooldownSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldownSeconds]);

  if (needsCompleteProfile) {
    return <Navigate to={ROUTES.completeProfile} replace />;
  }
  if (isVerified) {
    return <Navigate to={needsHostel ? ROUTES.selectCategory : ROUTES.dashboard} replace />;
  }

  const isFirstYear = profile?.accountType === 'first_year';

  async function handleCheckStatus() {
    setChecking(true);
    try {
      const status = await refreshVerification();
      if (status === 'verified') {
        showToast({
          tone: 'success',
          title: 'Account verified',
          description: 'Welcome! Next, choose your hostel.',
        });
        navigate(ROUTES.selectCategory, { replace: true });
      } else {
        showToast({
          tone: 'info',
          title: isFirstYear ? 'Still pending approval' : 'Email not verified yet',
          description: isFirstYear
            ? 'An admin hasn’t approved your enrollment number yet.'
            : 'Click the link in your Parul inbox, then check again.',
        });
      }
    } catch (error) {
      showToast({
        tone: 'error',
        title: 'Could not refresh status',
        description: toSafeAuthError(error),
      });
    } finally {
      setChecking(false);
    }
  }

  async function handleResend() {
    setResending(true);
    try {
      await resendVerificationEmail();
      setCooldownSeconds(RESEND_COOLDOWN_SECONDS);
      showToast({
        tone: 'success',
        title: 'Verification email resent',
        description: 'Check your inbox and Spam folder for the link.',
      });
    } catch (error) {
      showToast({
        tone: 'error',
        title: 'Could not resend email',
        description: toSafeAuthError(error),
      });
    } finally {
      setResending(false);
    }
  }

  async function handleSignOut() {
    await signOut();
    navigate(ROUTES.login, { replace: true });
  }

  return (
    <PageMotion className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-md flex-col justify-center py-8">
      <Card padding="lg" className="space-y-5 text-center">
        <div
          className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-burgundy-soft text-burgundy"
          aria-hidden="true"
        >
          {isSuspended ? (
            <Ban className="h-7 w-7 text-danger" />
          ) : isFirstYear ? (
            <Clock className="h-7 w-7 text-warning" />
          ) : (
            <MailCheck className="h-7 w-7 text-burgundy" />
          )}
        </div>

        <div className="flex justify-center">
          <VerificationBadge status={isSuspended ? 'suspended' : 'pending'} />
        </div>

        <h1 className="font-serif text-2xl font-semibold text-charcoal">
          {isSuspended
            ? 'Account suspended'
            : isFirstYear
              ? 'Waiting for admin approval'
              : 'Verify your Parul email'}
        </h1>

        <p className="text-sm leading-relaxed text-charcoal-muted">
          {isSuspended
            ? 'Your account has been suspended by campus moderation and cannot access menus or post comments.'
            : isFirstYear
              ? 'Your enrollment number wasn’t found on the active allowlist yet. Once approved by an admin, tap Check my status below.'
              : 'We sent a verification link to your @paruluniversity.ac.in inbox. Open the email, tap the link, and return here.'}
        </p>

        {!isSuspended && !isFirstYear && (
          <div className="rounded-xl bg-cream px-4 py-3 text-left text-xs leading-relaxed text-charcoal-muted">
            <strong className="text-charcoal">Can’t find it?</strong> Check your{' '}
            <strong className="text-charcoal">Spam or Junk</strong> folder for a message from{' '}
            <strong className="text-charcoal">PU Mess Today</strong>.
          </div>
        )}

        {!isSuspended && (
          <div className="space-y-2.5 pt-1">
            {!isFirstYear && (
              <a
                href="https://mail.google.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="block"
              >
                <Button
                  size="lg"
                  fullWidth
                  leftIcon={<ExternalLink className="h-4 w-4" />}
                >
                  Open Gmail
                </Button>
              </a>
            )}

            <Button
              variant={isFirstYear ? 'primary' : 'secondary'}
              size="lg"
              fullWidth
              loading={checking}
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={handleCheckStatus}
            >
              Check my status
            </Button>

            {!isFirstYear && (
              <Button
                variant="outline"
                fullWidth
                disabled={cooldownSeconds > 0}
                loading={resending}
                leftIcon={<Send className="h-4 w-4" />}
                onClick={handleResend}
              >
                {cooldownSeconds > 0
                  ? `Resend email (${cooldownSeconds}s)`
                  : 'Resend email'}
              </Button>
            )}
            {isFirstYear && (
              <Button
                variant="outline"
                fullWidth
                onClick={() => navigate(needsHostel ? ROUTES.selectCategory : ROUTES.dashboard)}
              >
                Browse today’s menu (read-only)
              </Button>
            )}
          </div>
        )}

        <div className="border-t border-cream-border pt-4">
          <Button
            variant="ghost"
            fullWidth
            leftIcon={<LogOut className="h-4 w-4" />}
            onClick={handleSignOut}
          >
            Sign out
          </Button>
        </div>
      </Card>
    </PageMotion>
  );
}
