import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Mail, ShieldCheck } from 'lucide-react';
import { Button, Card, Input, useToast } from '@/components/ui';
import { PageMotion } from '@/components/motion/PageMotion';
import { APP_DISCLAIMER, APP_NAME, ROUTES } from '@/lib/constants';
import { useAuth } from './AuthContext';
import {
  isParulEmail,
  toSafeAuthError,
  validateNickname,
  validatePassword,
} from './validators';

type AuthAction = 'signin' | 'signup';

function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export function LoginPage() {
  const [action, setAction] = useState<AuthAction>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  const navigate = useNavigate();
  const { showToast } = useToast();
  const {
    signInWithGoogle,
    signInWithParulEmail,
    signUpWithParulEmail,
    sendParulPasswordReset,
    pendingLinkEmail,
  } = useAuth();

  async function handleGoogleSignIn() {
    setFormError(null);
    setGoogleBusy(true);
    try {
      const outcome = await signInWithGoogle();
      if (outcome === 'signed_in') {
        navigate(ROUTES.dashboard, { replace: true });
      } else if (outcome === 'needs_link') {
        setFormError(
          `An account already exists for ${pendingLinkEmail ?? 'this email'} with a password. Sign in with your Parul email and password below to link Google automatically.`,
        );
      } else if (outcome === 'closed') {
        showToast({ tone: 'info', title: 'Google sign-in cancelled' });
      }
    } catch (err) {
      setFormError(
        toSafeAuthError(err, 'Could not complete Google sign-in. Check your connection and retry.'),
      );
    } finally {
      setGoogleBusy(false);
    }
  }

  async function handlePasswordReset() {
    setFormError(null);
    setResetSent(false);
    if (!isParulEmail(email)) {
      setFormError('Enter your @paruluniversity.ac.in email above to receive a reset link.');
      return;
    }

    setSubmitting(true);
    try {
      await sendParulPasswordReset(email);
      setResetSent(true);
      showToast({
        tone: 'success',
        title: 'Reset link requested',
        description: 'If an account exists for that email, check your Parul inbox.',
      });
    } catch (error) {
      setFormError(toSafeAuthError(error, 'Could not send reset email right now.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    setResetSent(false);

    if (!isParulEmail(email)) {
      setFormError('Use your official email ending with @paruluniversity.ac.in.');
      return;
    }
    const pwError = validatePassword(password);
    if (action === 'signup' && pwError) {
      setFormError(pwError);
      return;
    }
    if (action === 'signup' && nickname.trim().length > 0) {
      const nickError = validateNickname(nickname);
      if (nickError) {
        setFormError(nickError);
        return;
      }
    }

    setSubmitting(true);
    try {
      if (action === 'signup') {
        await signUpWithParulEmail(email, password, nickname.trim() || undefined);
        showToast({
          tone: 'success',
          title: 'Verification email sent',
          description: 'Open your Parul inbox to verify your account before posting.',
        });
        navigate(ROUTES.verify, { replace: true });
      } else {
        await signInWithParulEmail(email, password);
        navigate(ROUTES.dashboard, { replace: true });
      }
    } catch (error) {
      setFormError(toSafeAuthError(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageMotion className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-md flex-col justify-center py-6 sm:py-10">
      <Link
        to={ROUTES.welcome}
        className="mb-5 inline-flex min-h-[44px] w-fit items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-charcoal-muted transition-colors hover:text-burgundy"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to {APP_NAME}
      </Link>

      <Card padding="lg" className="space-y-5">
        <header>
          <h1 className="font-serif text-2xl font-semibold text-charcoal sm:text-3xl">
            {action === 'signin' ? 'Sign in' : 'Create your account'}
          </h1>
          <p className="mt-1.5 text-sm text-charcoal-muted">
            Your email and enrollment number stay private and are never shown to other students.
          </p>
        </header>

        {/* Primary option: Google Sign-In */}
        <div className="space-y-2">
          <button
            type="button"
            disabled={googleBusy || submitting}
            onClick={() => void handleGoogleSignIn()}
            className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl border border-[#dadce0] bg-white px-4 text-sm font-semibold text-[#3c4043] shadow-sm transition-colors hover:bg-[#f8f9fa] active:bg-[#f1f3f4] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <GoogleLogo />
            <span>{googleBusy ? 'Connecting to Google…' : 'Continue with Google'}</span>
          </button>
          <p className="text-center text-xs leading-relaxed text-charcoal-muted">
            First-year student and no Parul email yet? Continue with Google and add your enrollment
            number.
          </p>
        </div>

        <div className="relative flex items-center py-1">
          <div className="flex-1 border-t border-cream-border" />
          <span className="px-3 text-xs text-charcoal-subtle">or Parul email and password</span>
          <div className="flex-1 border-t border-cream-border" />
        </div>

        {/* Secondary option: Existing Parul email + password */}
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <Input
            label="Parul University email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="2503051050624@paruluniversity.ac.in"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            leftIcon={<Mail className="h-4 w-4" />}
            required
            helperText="Must end with @paruluniversity.ac.in."
          />

          {action === 'signup' && (
            <Input
              label="Public nickname (optional)"
              type="text"
              placeholder="e.g. Aarav_R"
              maxLength={20}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              helperText="Shown beside your comments. Leave blank for a generated nickname."
            />
          )}

          <Input
            label="Password"
            type="password"
            autoComplete={action === 'signin' ? 'current-password' : 'new-password'}
            placeholder={action === 'signup' ? 'At least 8 characters' : 'Enter your password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs font-medium leading-relaxed text-danger-text"
            >
              {formError}
            </div>
          )}

          {resetSent && (
            <div
              role="status"
              className="rounded-xl border border-sage-border bg-sage-soft px-3.5 py-2.5 text-xs font-medium leading-relaxed text-sage-text"
            >
              Password reset link requested. Check your Parul University inbox.
            </div>
          )}

          <Button type="submit" variant="primary" size="lg" fullWidth loading={submitting}>
            {action === 'signin' ? 'Sign in with email' : 'Create email account'}
          </Button>
        </form>

        <div className="space-y-2 border-t border-cream-border pt-4 text-center text-sm">
          {action === 'signin' && (
            <button
              type="button"
              onClick={handlePasswordReset}
              disabled={submitting}
              className="min-h-[44px] px-2 text-xs font-medium text-charcoal-muted underline underline-offset-2 hover:text-burgundy disabled:opacity-50"
            >
              Forgot password? Send reset link
            </button>
          )}

          <p className="text-charcoal-muted">
            {action === 'signin' ? 'New here with a Parul email? ' : 'Already have an account? '}
            <button
              type="button"
              onClick={() => {
                setAction(action === 'signin' ? 'signup' : 'signin');
                setFormError(null);
              }}
              className="min-h-[44px] px-1 font-semibold text-burgundy underline-offset-2 hover:underline"
            >
              {action === 'signin' ? 'Create an account' : 'Sign in instead'}
            </button>
          </p>
        </div>
      </Card>

      <div className="mt-5 space-y-2 text-center text-xs text-charcoal-muted">
        <p className="inline-flex items-center justify-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-sage" aria-hidden="true" />
          Protected with server-side trust verification &amp; rate limiting.
        </p>
        <p>{APP_DISCLAIMER}</p>
        <div className="flex justify-center gap-4">
          <Link to={ROUTES.privacy} className="underline hover:text-burgundy">
            Privacy
          </Link>
          <Link to={ROUTES.rules} className="underline hover:text-burgundy">
            Community Rules
          </Link>
        </div>
      </div>
    </PageMotion>
  );
}
