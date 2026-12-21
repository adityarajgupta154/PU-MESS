import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, IdCard, Mail, ShieldCheck } from 'lucide-react';
import { Button, Card, Input, useToast } from '@/components/ui';
import { PageMotion } from '@/components/motion/PageMotion';
import { APP_DISCLAIMER, APP_NAME, ROUTES } from '@/lib/constants';
import { cn } from '@/lib/cn';
import { useAuth } from './AuthContext';
import {
  isParulEmail,
  isValidEnrollment,
  toSafeAuthError,
  validateNickname,
  validatePassword,
} from './validators';

type AuthMode = 'email' | 'enrollment';
type AuthAction = 'signin' | 'signup';

export function LoginPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialMode: AuthMode = searchParams.get('mode') === 'enrollment' ? 'enrollment' : 'email';

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [action, setAction] = useState<AuthAction>('signin');

  const [email, setEmail] = useState('');
  const [enrollment, setEnrollment] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');

  const [formError, setFormError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const navigate = useNavigate();
  const { showToast } = useToast();
  const {
    signInWithParulEmail,
    signUpWithParulEmail,
    signInWithEnrollment,
    registerWithEnrollment,
    sendParulPasswordReset,
  } = useAuth();

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setFormError(null);
    setResetSent(false);
    setSearchParams(nextMode === 'enrollment' ? { mode: 'enrollment' } : {}, { replace: true });
  }

  function switchAction(nextAction: AuthAction) {
    setAction(nextAction);
    setFormError(null);
    setResetSent(false);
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

    if (mode === 'email') {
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
            description: 'Open your Parul inbox to verify your account before viewing menus.',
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
      return;
    }

    // First-year enrollment path (`26UG` + 6 digits)
    if (!isValidEnrollment(enrollment)) {
      setFormError('Enter 26UG followed by 6 digits (for example 26UG050693).');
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
        const status = await registerWithEnrollment(
          enrollment,
          password,
          nickname.trim() || undefined,
        );
        if (status === 'verified') {
          showToast({
            tone: 'success',
            title: 'Account created',
            description: 'Choose your hostel category to view today’s menu.',
          });
          navigate(ROUTES.selectCategory, { replace: true });
        } else {
          showToast({
            tone: 'info',
            title: 'Account pending approval',
            description:
              'An admin needs to approve your enrollment before you can post or view menus.',
          });
          navigate(ROUTES.verify, { replace: true });
        }
      } else {
        await signInWithEnrollment(enrollment, password);
        navigate(ROUTES.dashboard, { replace: true });
      }
    } catch (error) {
      setFormError(toSafeAuthError(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageMotion className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md flex-col justify-center py-6 sm:py-10">
      <Link
        to={ROUTES.welcome}
        className="mb-5 inline-flex min-h-[44px] w-fit items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-charcoal-muted transition-colors hover:text-burgundy"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to {APP_NAME}
      </Link>

      <Card padding="lg" className="space-y-6">
        <header>
          <h1 className="font-serif text-2xl font-semibold text-charcoal sm:text-3xl">
            {action === 'signin' ? 'Sign in' : 'Create your account'}
          </h1>
          <p className="mt-1.5 text-sm text-charcoal-muted">
            Verified students only. Your email and enrollment number stay private and are never
            shown on reviews.
          </p>
        </header>

        {/* Two-mode selector: Parul email vs First-year enrollment */}
        <div
          role="tablist"
          aria-label="Login method"
          className="grid grid-cols-2 gap-1 rounded-xl bg-cream-deep p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'email'}
            onClick={() => switchMode('email')}
            className={cn(
              'flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-2 text-sm font-medium transition-colors',
              mode === 'email'
                ? 'bg-white text-burgundy shadow-card'
                : 'text-charcoal-muted hover:text-charcoal',
            )}
          >
            <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Parul email</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'enrollment'}
            onClick={() => switchMode('enrollment')}
            className={cn(
              'flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-2 text-sm font-medium transition-colors',
              mode === 'enrollment'
                ? 'bg-white text-burgundy shadow-card'
                : 'text-charcoal-muted hover:text-charcoal',
            )}
          >
            <IdCard className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>First-year</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {mode === 'email' ? (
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
          ) : (
            <Input
              label="Enrollment number"
              type="text"
              autoComplete="username"
              autoCapitalize="characters"
              placeholder="26UG050693"
              maxLength={10}
              value={enrollment}
              onChange={(e) => setEnrollment(e.target.value.toUpperCase())}
              leftIcon={<IdCard className="h-4 w-4" />}
              required
              helperText="Format: 26UG followed by 6 digits. Verified against the campus allowlist."
            />
          )}

          {action === 'signup' && (
            <Input
              label="Public nickname (optional)"
              type="text"
              placeholder="e.g. Aarav_R"
              maxLength={24}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              helperText="Shown beside your reviews. Leave blank for a generated nickname."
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

          <Button type="submit" size="lg" fullWidth loading={submitting}>
            {action === 'signin' ? 'Sign in' : 'Create account'}
          </Button>
        </form>

        <div className="space-y-3 border-t border-cream-border pt-4 text-center text-sm">
          {action === 'signin' && mode === 'email' && (
            <button
              type="button"
              onClick={handlePasswordReset}
              disabled={submitting}
              className="min-h-[44px] px-2 text-xs font-medium text-charcoal-muted underline underline-offset-2 hover:text-burgundy disabled:opacity-50"
            >
              Forgot password? Send reset link
            </button>
          )}

          {action === 'signin' && mode === 'enrollment' && (
            <p className="rounded-xl bg-cream px-3 py-2.5 text-left text-xs leading-relaxed text-charcoal-muted">
              Forgot a first-year password? Ask a campus Super Admin for an assisted reset, or link
              your <span className="font-medium text-charcoal">@paruluniversity.ac.in</span> email
              once issued.
            </p>
          )}

          <p className="text-charcoal-muted">
            {action === 'signin' ? 'New here? ' : 'Already have an account? '}
            <button
              type="button"
              onClick={() => switchAction(action === 'signin' ? 'signup' : 'signin')}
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
          Protected with server-side domain checks &amp; rate limiting.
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
