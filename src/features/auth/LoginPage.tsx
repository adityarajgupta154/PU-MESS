import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useToast } from '@/components/ui';
import { APP_NAME, ROUTES } from '@/lib/constants';
import { auth } from '@/lib/firebase';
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
    <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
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
  const [showPassword, setShowPassword] = useState(false);
  const [nickname, setNickname] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [showCancelHint, setShowCancelHint] = useState(false);
  const googleAttemptRef = useRef(0);

  const navigate = useNavigate();
  const { showToast } = useToast();
  const {
    signInWithGoogle,
    signInWithParulEmail,
    signUpWithParulEmail,
    sendParulPasswordReset,
    pendingLinkEmail,
    finishingRedirect,
    authRedirectError,
    clearAuthRedirectError,
  } = useAuth();

  // Surface any error from a returning Google redirect instead of failing silently.
  useEffect(() => {
    if (authRedirectError) {
      setFormError(authRedirectError);
    }
  }, [authRedirectError]);

  // Android Chrome / COOP safety net:
  // When Google's OAuth popup sets Cross-Origin-Opener-Policy, Chrome blocks `window.closed`,
  // so `signInWithPopup` can hang forever after the user closes/backs out of the popup.
  // Release the stuck "Connecting to Google…" state cleanly once the user returns to this tab.
  useEffect(() => {
    if (!googleBusy) {
      setShowCancelHint(false);
      return;
    }

    const hintTimer = window.setTimeout(() => setShowCancelHint(true), 4000);
    let returnTimer: number | undefined;
    let leftPage = false;

    const handleLeave = () => {
      leftPage = true;
      if (returnTimer) window.clearTimeout(returnTimer);
    };

    const handleReturn = () => {
      if (!leftPage || document.visibilityState !== 'visible') return;
      if (returnTimer) window.clearTimeout(returnTimer);
      returnTimer = window.setTimeout(() => {
        if (!auth.currentUser) {
          googleAttemptRef.current += 1;
          setGoogleBusy(false);
        }
      }, 3000);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') handleLeave();
      else handleReturn();
    };

    window.addEventListener('blur', handleLeave);
    window.addEventListener('focus', handleReturn);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearTimeout(hintTimer);
      if (returnTimer) window.clearTimeout(returnTimer);
      window.removeEventListener('blur', handleLeave);
      window.removeEventListener('focus', handleReturn);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [googleBusy]);

  function handleCancelGoogle() {
    googleAttemptRef.current += 1;
    setGoogleBusy(false);
    setShowCancelHint(false);
  }

  async function handleGoogleSignIn() {
    setFormError(null);
    clearAuthRedirectError();
    const attemptId = ++googleAttemptRef.current;
    setGoogleBusy(true);
    try {
      const outcome = await signInWithGoogle();
      if (attemptId !== googleAttemptRef.current) return;
      if (outcome === 'signed_in') {
        navigate(ROUTES.dashboard, { replace: true });
      } else if (outcome === 'needs_link') {
        setFormError(
          `An account already exists for ${pendingLinkEmail ?? 'this email'} with a password. Sign in with your Parul email and password below to link Google automatically.`,
        );
      } else if (outcome === 'closed') {
        showToast({ tone: 'info', title: 'Google sign-in cancelled' });
      }
      if (outcome !== 'redirecting') {
        setGoogleBusy(false);
      }
    } catch (err) {
      if (attemptId !== googleAttemptRef.current) return;
      setFormError(
        toSafeAuthError(err, 'Could not complete Google sign-in. Check your connection and retry.'),
      );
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
    <div className="relative flex min-h-[100dvh] w-full flex-col justify-between overflow-x-clip bg-[#F8F6F0]">
      {/* Background campus photo + organic burgundy waves */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <img
          src="/images/home/campus-bg.jpg"
          alt=""
          className="h-[340px] w-full object-cover object-[20%_32%] opacity-85 lg:h-full lg:object-[center_60%] lg:opacity-90"
        />
        {/* Warm veil */}
        <div
          className="absolute inset-0 lg:hidden"
          style={{
            background:
              'linear-gradient(180deg, rgba(252,247,240,0.86) 0%, rgba(252,247,240,0.35) 20%, rgba(248,246,240,0.92) 38%, #F8F6F0 45%, #F8F6F0 100%)',
          }}
        />
        <div
          className="absolute inset-0 hidden lg:block"
          style={{
            background:
              'linear-gradient(180deg, rgba(252,247,240,0.9) 0%, rgba(252,247,240,0.52) 36%, rgba(248,246,240,0.3) 70%, rgba(248,246,240,0.8) 100%)',
          }}
        />

        {/* Top-left sweeping burgundy ribbon wave (desktop) */}
        <svg
          viewBox="0 0 420 120"
          preserveAspectRatio="none"
          className="absolute left-0 top-0 hidden h-[96px] w-[300px] lg:block"
        >
          <path d="M0,0 L420,0 C310,18 220,76 115,72 C55,70 20,92 0,115 Z" fill="#812F35" />
          <path d="M0,0 L340,0 C250,18 175,58 85,54 C42,52 15,70 0,88 Z" fill="#631F24" opacity="0.45" />
        </svg>

        {/* Bottom-left slim sweeping burgundy wave (desktop — hugs corner below panda sneakers) */}
        <svg
          viewBox="0 0 1100 120"
          preserveAspectRatio="none"
          className="absolute bottom-0 left-0 hidden h-[86px] w-[56%] lg:block"
        >
          <path
            d="M0,18 C110,6 205,58 345,56 C495,54 635,96 790,94 C925,92 1015,108 1090,120 L0,120 Z"
            fill="#812F35"
          />
          <path
            d="M0,56 C135,44 250,82 400,80 C550,78 690,108 860,108 C955,108 1030,115 1085,120 L0,120 Z"
            fill="#631F24"
            opacity="0.42"
          />
        </svg>

        {/* Bottom sweeping burgundy wave (mobile) */}
        <svg
          viewBox="0 0 420 56"
          preserveAspectRatio="none"
          className="absolute bottom-0 left-0 h-[44px] w-full lg:hidden"
        >
          <path
            d="M0,22 C75,8 145,42 225,38 C305,34 365,6 420,18 L420,56 L0,56 Z"
            fill="#812F35"
          />
          <path
            d="M0,38 C85,26 165,48 250,44 C325,40 375,24 420,30 L420,56 L0,56 Z"
            fill="#631F24"
            opacity="0.42"
          />
        </svg>
      </div>

      {/* Main Content */}
      <div className="relative z-10 mx-auto flex w-full max-w-[1280px] flex-1 flex-col px-4 pb-10 pt-3.5 sm:px-8 lg:px-14 lg:pb-8 lg:pt-6">
        {/* Top Header */}
        <header className="flex items-start justify-between gap-4 pt-[env(safe-area-inset-top)]">
          <Link
            to={ROUTES.welcome}
            className="flex items-center gap-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-burgundy lg:ml-4 lg:mt-4"
          >
            <img
              src="/images/home/pu-mess-logo.png"
              alt={APP_NAME}
              className="h-11 w-auto shrink-0 object-contain drop-shadow-sm sm:h-12 lg:h-14"
            />
            <span className="hidden h-7 w-px bg-burgundy/25 lg:inline-block" aria-hidden="true" />
            <span className="hidden font-serif text-lg font-semibold tracking-[-0.015em] text-burgundy lg:inline">
              {APP_NAME}
            </span>
          </Link>

          <Link
            to={ROUTES.welcome}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full px-2 text-xs font-semibold text-[#64191E] transition-colors hover:bg-burgundy-soft sm:text-sm lg:mr-20 lg:mt-2"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span className="lg:hidden">Back to PU Mess</span>
            <span className="hidden lg:inline">Back to PU Mess Today</span>
          </Link>
        </header>

        {/* Layout: Mobile stacked peeking panda -> card; Desktop side-by-side full-body panda -> card */}
        <div className="relative mt-2 flex flex-1 flex-col items-center justify-start lg:mt-0 lg:flex-row lg:items-center lg:justify-center lg:gap-10 xl:gap-14">
          {/* MOBILE Peeking Panda (exact -23.2% inner img offset locks hoodie edge flush on card border at ALL phone widths) */}
          <div className="relative z-20 mx-auto w-[265px] max-w-[82vw] select-none sm:w-[295px] lg:hidden">
            {/* Two cute hand-drawn hearts floating to right of head */}
            <svg
              viewBox="0 0 60 56"
              aria-hidden="true"
              className="pointer-events-none absolute -right-4 top-8 h-12 w-12 text-[#812F35]"
            >
              <path
                d="M28,22 C28,15 39,14 39,22 C39,29 28,35 28,35 C28,35 17,29 17,22 C17,14 28,15 28,22 Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinejoin="round"
                transform="rotate(-14 28 24)"
              />
              <path
                d="M12,38 C12,34 19,33 19,38 C19,42 12,46 12,46 C12,46 5,42 5,38 C5,33 12,34 12,38 Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
                transform="rotate(12 12 40)"
              />
            </svg>
            <motion.img
              src="/images/auth/panda-peeking.png"
              alt="Friendly winking panda mascot peeking over the sign in card"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: 'easeOut' }}
              className="mb-[-23.2%] block h-auto w-full object-contain drop-shadow-[0_10px_18px_rgba(65,18,22,0.16)]"
            />
          </div>

          {/* DESKTOP Full-body Standing Panda (matches Image 3: shoes clearly above slim bottom wave) */}
          <div className="pointer-events-none relative z-10 hidden select-none lg:mb-4 lg:block lg:w-[390px] lg:shrink-0 lg:self-end xl:mb-5 xl:w-[440px]">
            <motion.img
              src="/images/auth/panda-thumbs-up.png"
              alt="Friendly winking panda mascot giving a thumbs up"
              initial={{ opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.45, ease: 'easeOut' }}
              className="block h-auto w-full object-contain drop-shadow-[0_14px_24px_rgba(65,18,22,0.16)]"
            />
          </div>

          {/* Sign in Card (Solid Warm White) */}
          <div className="relative z-10 w-full max-w-[430px] lg:max-w-[425px]">
            {/* Yellow sparkle rays floating outside top-right corner of card (desktop) */}
            <svg
              viewBox="0 0 48 48"
              aria-hidden="true"
              className="pointer-events-none absolute -right-4 -top-8 hidden h-11 w-11 lg:block"
            >
              <path d="M12,38 L16,10 L26,13 Z" fill="#F2B949" />
              <path d="M22,40 L37,19 L44,27 Z" fill="#F2B949" />
            </svg>

            <div className="rounded-[28px] border border-[#EFE7DB] bg-[#FFFFFF] px-6 pb-7 pt-10 shadow-[0_18px_46px_-18px_rgba(41,39,36,0.2)] sm:px-8 sm:pb-8 lg:pt-9">
              <header className="text-center lg:text-left">
                <div className="inline-block">
                  <h1 className="font-serif text-[2.1rem] font-bold leading-tight tracking-[-0.025em] text-[#6E1E24] sm:text-[2.35rem]">
                    {action === 'signin' ? 'Sign in' : 'Create account'}
                  </h1>
                  {/* Golden swoosh underline matching mockup */}
                  <svg
                    viewBox="0 0 132 14"
                    aria-hidden="true"
                    className="mx-auto mt-0.5 h-3 w-full max-w-[132px] lg:mx-0"
                  >
                    <path
                      d="M4,10 C42,2 88,2 128,9"
                      fill="none"
                      stroke="#E9B244"
                      strokeWidth="4.2"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>

                <p className="mt-2.5 text-[13.5px] leading-relaxed text-[#4E463F]">
                  Your email and enrollment number stay private and are never shown to other
                  students.
                </p>
              </header>

              {/* Google Sign-In pill button */}
              <div className="mt-5 space-y-2.5">
                <button
                  type="button"
                  disabled={googleBusy || finishingRedirect || submitting}
                  onClick={() => void handleGoogleSignIn()}
                  className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-full border border-[#D9CFC2] bg-white px-5 text-[14.5px] font-semibold text-[#2E2A26] shadow-[0_2px_8px_rgba(41,39,36,0.06)] transition-colors hover:border-[#812F35]/40 hover:bg-[#FAF8F4] active:bg-[#F3EFE8] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <GoogleLogo />
                  <span>
                    {finishingRedirect
                      ? 'Finishing Google sign-in…'
                      : googleBusy
                        ? 'Connecting to Google…'
                        : 'Continue with Google'}
                  </span>
                </button>
                {googleBusy && showCancelHint ? (
                  <p className="text-center text-[12px] text-[#575049]">
                    Popup didn&apos;t open or already closed?{' '}
                    <button
                      type="button"
                      onClick={handleCancelGoogle}
                      className="font-semibold text-[#812F35] underline underline-offset-2"
                    >
                      Cancel and retry
                    </button>
                  </p>
                ) : null}
                <p className="text-center text-[12px] leading-relaxed text-[#575049]">
                  First-year student and no Parul email yet? Continue with Google and add your
                  enrollment number.
                </p>
              </div>

              {/* Subtle "or" divider */}
              <div className="my-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-[#EAE2D6]" />
                <span className="text-xs font-medium text-[#7A7168]">or</span>
                <div className="h-px flex-1 bg-[#EAE2D6]" />
              </div>

              {/* Parul email + password form */}
              <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-email"
                    className="block text-[13px] font-semibold text-[#2E2A26]"
                  >
                    Parul University email <span className="text-[#812F35]">*</span>
                  </label>
                  <div className="relative flex items-center">
                    <Mail
                      className="pointer-events-none absolute left-4 h-4 w-4 text-[#7A7168]"
                      aria-hidden="true"
                    />
                    <input
                      id="login-email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      placeholder="2503051050624@paruluniversity.ac.in"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      className="min-h-[46px] w-full rounded-full border border-[#DDD3C6] bg-[#FAF8F4] pl-11 pr-4 text-base text-[#292724] placeholder:text-[#8E857B] focus:border-[#812F35] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#812F35]/20 lg:text-[13.5px]"
                    />
                  </div>
                  <p className="text-[11.5px] text-[#6E665E]">
                    Must end with @paruluniversity.ac.in.
                  </p>
                </div>

                {action === 'signup' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-nickname"
                      className="block text-[13px] font-semibold text-[#2E2A26]"
                    >
                      Public nickname (optional)
                    </label>
                    <input
                      id="login-nickname"
                      type="text"
                      placeholder="e.g. Aarav_R"
                      maxLength={20}
                      value={nickname}
                      onChange={(e) => setNickname(e.target.value)}
                      className="min-h-[46px] w-full rounded-full border border-[#DDD3C6] bg-[#FAF8F4] px-4 text-base text-[#292724] placeholder:text-[#8E857B] focus:border-[#812F35] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#812F35]/20 lg:text-[13.5px]"
                    />
                    <p className="text-[11.5px] text-[#6E665E]">
                      Shown beside your comments. Leave blank for a generated nickname.
                    </p>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="login-password"
                    className="block text-[13px] font-semibold text-[#2E2A26]"
                  >
                    Password <span className="text-[#812F35]">*</span>
                  </label>
                  <div className="relative flex items-center">
                    <Lock
                      className="pointer-events-none absolute left-4 h-4 w-4 text-[#7A7168]"
                      aria-hidden="true"
                    />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={action === 'signin' ? 'current-password' : 'new-password'}
                      placeholder={
                        action === 'signup' ? 'At least 8 characters' : 'Enter your password'
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      className="min-h-[46px] w-full rounded-full border border-[#DDD3C6] bg-[#FAF8F4] pl-11 pr-11 text-base text-[#292724] placeholder:text-[#8E857B] focus:border-[#812F35] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#812F35]/20 lg:text-[13.5px]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1.5 flex h-10 w-10 items-center justify-center rounded-full text-[#7A7168] transition-colors hover:bg-[#EFE9DF] hover:text-[#292724]"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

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

                <button
                  type="submit"
                  disabled={submitting || googleBusy}
                  className="mt-1 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[#7A1E25] px-6 text-[15px] font-semibold text-white shadow-[0_8px_20px_-6px_rgba(122,30,37,0.45)] transition-transform duration-150 hover:bg-[#62171D] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none"
                >
                  <span>
                    {submitting
                      ? 'Please wait…'
                      : action === 'signin'
                        ? 'Sign in with email'
                        : 'Create email account'}
                  </span>
                  {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                </button>
              </form>

              <div className="mt-4 space-y-2 text-center">
                {action === 'signin' && (
                  <button
                    type="button"
                    onClick={() => void handlePasswordReset()}
                    disabled={submitting}
                    className="min-h-[38px] px-2 text-[12.5px] font-semibold text-[#6E1E24] underline underline-offset-2 hover:opacity-80 disabled:opacity-50"
                  >
                    Forgot password? Send reset link
                  </button>
                )}

                <p className="text-[12.5px] text-[#575049]">
                  {action === 'signin'
                    ? 'New here with a Parul email? '
                    : 'Already have an account? '}
                  <button
                    type="button"
                    onClick={() => {
                      setAction(action === 'signin' ? 'signup' : 'signin');
                      setFormError(null);
                    }}
                    className="font-semibold text-[#6E1E24] underline-offset-2 hover:underline"
                  >
                    {action === 'signin' ? 'Create an account' : 'Sign in instead'}
                  </button>
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
