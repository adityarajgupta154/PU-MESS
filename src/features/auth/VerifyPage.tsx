import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Ban, Clock, LogOut, MailCheck, RefreshCw, Send } from 'lucide-react';
import { Button, Card, VerificationBadge, useToast } from '@/components/ui';
import { PageMotion } from '@/components/motion/PageMotion';
import { ROUTES } from '@/lib/constants';
import { useAuth } from './AuthContext';
import { toSafeAuthError } from './validators';

export function VerifyPage() {
  const {
    profile,
    isSuspended,
    isVerified,
    needsHostel,
    resendVerificationEmail,
    refreshVerification,
    signOut,
  } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(false);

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
      setCooldown(true);
      showToast({
        tone: 'success',
        title: 'Verification email resent',
        description: 'Check your inbox and spam folder for the link.',
      });
      window.setTimeout(() => setCooldown(false), 30000);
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
    <PageMotion className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md flex-col justify-center py-8">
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
            ? 'Your account has been suspended by campus moderation and cannot access menus or post reviews.'
            : isFirstYear
              ? 'Your enrollment number wasn’t found on the active allowlist yet. While pending, you cannot view menus, post reviews, or upload food photos. Once approved by an admin, refresh this screen to continue.'
              : 'We sent a verification link to your @paruluniversity.ac.in inbox. Menus and reviews stay locked until your email is verified.'}
        </p>

        {!isSuspended && (
          <div className="space-y-2.5 pt-2">
            <Button
              size="lg"
              fullWidth
              loading={checking}
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={handleCheckStatus}
            >
              {isFirstYear ? 'Check approval status' : 'I’ve verified — continue'}
            </Button>

            {!isFirstYear && (
              <Button
                variant="outline"
                fullWidth
                disabled={cooldown}
                loading={resending}
                leftIcon={<Send className="h-4 w-4" />}
                onClick={handleResend}
              >
                {cooldown ? 'Wait 30s before resending' : 'Resend verification email'}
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
