import { useMemo, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  IdCard,
  Info,
  LogOut,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import { useToast } from '@/components/ui';
import { callFreeApi } from '@/lib/apiClient';
import { APP_NAME, ROUTES } from '@/lib/constants';
import { checkProfanity } from '@/features/reviews/profanity';
import { useAuth } from './AuthContext';
import { isValidEnrollment, toSafeAuthError } from './validators';

function suggestNickname(fullName: string): string {
  const first = fullName.trim().split(/\s+/)[0] ?? 'Hosteler';
  const clean = first.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || 'Hosteler';
  return `${clean}${Math.floor(100 + Math.random() * 900)}`.slice(0, 20);
}

export function CompleteProfilePage() {
  const { firebaseUser, profile, needsCompleteProfile, reloadProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const defaultNick = useMemo(
    () =>
      profile?.nickname && !profile.nickname.startsWith('Hosteler')
        ? profile.nickname.slice(0, 20)
        : suggestNickname(firebaseUser?.displayName ?? profile?.fullName ?? ''),
    [profile?.nickname, profile?.fullName, firebaseUser?.displayName],
  );

  const [fullName, setFullName] = useState(
    profile?.fullName || firebaseUser?.displayName || '',
  );
  const [enrollment, setEnrollment] = useState('');
  const [nickname, setNickname] = useState(defaultNick);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!needsCompleteProfile) {
    return (
      <Navigate
        to={profile?.hostelId ? ROUTES.dashboard : ROUTES.selectCategory}
        replace
      />
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedName = fullName.trim().replace(/\s+/g, ' ');
    const normalizedEnroll = enrollment.trim().toUpperCase();
    const trimmedNick = nickname.trim().replace(/\s+/g, ' ');

    if (trimmedName.length < 2) {
      setError('Enter your full name.');
      return;
    }
    if (!isValidEnrollment(normalizedEnroll)) {
      setError('Enter 26UG followed by 6 digits (example: 26UG050693).');
      return;
    }
    if (trimmedNick.length < 3 || trimmedNick.length > 20) {
      setError('Nickname must be between 3 and 20 characters.');
      return;
    }
    if (trimmedNick.includes('@') || /\d{6,}/.test(trimmedNick)) {
      setError('Do not include emails or enrollment/phone numbers in your nickname.');
      return;
    }
    if (checkProfanity(trimmedNick).hasProfanity || checkProfanity(trimmedName).hasProfanity) {
      setError('Please choose a respectful name and nickname.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await callFreeApi<{
        verificationStatus: 'verified' | 'pending';
        verificationLevel: string | null;
      }>('/api/submit-enrollment', {
        fullName: trimmedName,
        enrollmentNumber: normalizedEnroll,
        nickname: trimmedNick,
      });

      await reloadProfile();

      if (res.verificationStatus === 'verified') {
        showToast({
          tone: 'success',
          title: 'Profile verified',
          description: 'Next, choose your hostel to see today’s meals.',
        });
        navigate(ROUTES.selectCategory, { replace: true });
      } else {
        showToast({
          tone: 'info',
          title: 'Submitted for admin approval',
          description: 'You can browse menus while an admin reviews your enrollment.',
        });
        navigate(ROUTES.selectCategory, { replace: true });
      }
    } catch (err) {
      setError(toSafeAuthError(err, 'Could not submit your enrollment details right now.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col justify-between overflow-x-clip bg-[#FCF7F0]">
      {/* Decorative organic cream gradients & burgundy waves */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 18% 22%, rgba(255,244,230,0.95) 0%, rgba(252,247,240,0.88) 42%, #FAF5EE 100%)',
          }}
        />

        {/* Subtle pale sparkles behind desktop panda */}
        <svg
          viewBox="0 0 500 500"
          className="absolute left-0 top-12 hidden h-[480px] w-[480px] opacity-60 lg:block"
        >
          <path d="M90,110 l4,10 l10,4 l-10,4 l-4,10 l-4,-10 l-10,-4 l10,-4 z" fill="#F2DEC5" />
          <path d="M350,90 l3,8 l8,3 l-8,3 l-3,8 l-3,-8 l-8,-3 l8,-3 z" fill="#F2DEC5" />
          <path d="M405,220 l3,7 l7,3 l-7,3 l-3,7 l-3,-7 l-7,-3 l7,-3 z" fill="#F2DEC5" />
        </svg>

        {/* Top-left sweeping burgundy ribbon wave (desktop) */}
        <svg
          viewBox="0 0 420 130"
          preserveAspectRatio="none"
          className="absolute left-0 top-0 hidden h-[104px] w-[310px] lg:block"
        >
          <path d="M0,0 L420,0 C315,24 225,84 115,78 C55,75 20,98 0,126 Z" fill="#9A1F28" />
          <path d="M0,0 L350,0 C255,22 178,64 88,58 C42,55 15,74 0,94 Z" fill="#77161E" opacity="0.55" />
        </svg>

        {/* Bottom-left sweeping layered burgundy waves (desktop — hugs corner beneath chef panda) */}
        <svg
          viewBox="0 0 760 220"
          preserveAspectRatio="none"
          className="absolute bottom-0 left-0 hidden h-[195px] w-[52%] lg:block"
        >
          <path
            d="M0,26 C110,92 175,118 265,130 C395,148 530,184 745,220 L0,220 Z"
            fill="#A11F2A"
          />
          <path
            d="M0,84 C118,136 225,152 340,174 C440,192 520,206 600,220 L0,220 Z"
            fill="#812F35"
          />
          <path
            d="M0,138 C110,164 210,186 355,208 L440,220 L0,220 Z"
            fill="#66141A"
            opacity="0.72"
          />
        </svg>
      </div>

      {/* Main Content */}
      <div className="relative z-10 mx-auto flex w-full max-w-[1260px] flex-1 flex-col px-0 pb-0 pt-3.5 sm:px-6 lg:px-14 lg:pb-8 lg:pt-6">
        {/* Top Header */}
        <header className="flex items-center justify-between gap-4 px-4 pt-[env(safe-area-inset-top)] sm:px-2 lg:px-0">
          <Link
            to={ROUTES.welcome}
            className="flex items-center gap-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-burgundy lg:ml-6 lg:mt-14"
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

          {/* Right security badge icon on mobile matching mockup */}
          <div
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#8A1E25] lg:hidden"
            aria-hidden="true"
          >
            <ShieldCheck className="h-6 w-6 stroke-[2]" />
          </div>
        </header>

        {/* Layout: Mobile stacked chef panda over wave -> full-width white rounded-t card; Desktop side-by-side */}
        <div className="relative mt-1 flex flex-1 flex-col items-center justify-start lg:-mt-8 lg:flex-row lg:items-center lg:justify-center lg:gap-10 xl:gap-16">
          {/* MOBILE Chef Panda + Sweeping Burgundy Wave Backdrop */}
          <div className="relative z-10 w-full overflow-hidden pb-6 pt-2 lg:hidden">
            {/* Soft mobile sparkles */}
            <svg
              viewBox="0 0 390 180"
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[180px] w-full opacity-70"
            >
              <path d="M56,42 l3,7 l7,3 l-7,3 l-3,7 l-3,-7 l-7,-3 l7,-3 z" fill="#F0DBC2" />
              <path d="M322,38 l3,7 l7,3 l-7,3 l-3,7 l-3,-7 l-7,-3 l7,-3 z" fill="#F0DBC2" />
              <circle cx="336" cy="96" r="2.5" fill="#F0DBC2" />
            </svg>

            {/* Half-body Chef Panda with Wooden Spoon */}
            <div className="relative z-10 mx-auto w-[235px] max-w-[66vw] select-none sm:w-[260px]">
              <motion.img
                src="/images/auth/chef-panda-mobile.png"
                alt="Friendly winking chef panda mascot holding a wooden spoon"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: 'easeOut' }}
                className="mb-[-18%] block h-auto w-full object-contain drop-shadow-[0_10px_18px_rgba(65,18,22,0.16)]"
              />
            </div>

            {/* Mobile sweeping burgundy wave behind bottom edge of panda (extends below rounded card corners) */}
            <svg
              viewBox="0 0 420 110"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-2 left-0 z-0 h-[108px] w-full"
            >
              <path
                d="M0,26 C85,2 175,68 290,42 C348,28 390,14 420,24 L420,110 L0,110 Z"
                fill="#A11F2A"
              />
              <path
                d="M0,52 C110,24 220,80 340,46 C375,36 400,32 420,38 L420,110 L0,110 Z"
                fill="#7D1820"
                opacity="0.72"
              />
            </svg>
          </div>

          {/* DESKTOP Full-body Chef Panda with Wooden Spoon */}
          <div className="pointer-events-none relative z-10 hidden select-none lg:-mb-2 lg:block lg:w-[385px] lg:shrink-0 lg:self-end xl:w-[430px]">
            {/* Two burgundy motion strokes beside chef hat/ear */}
            <svg
              viewBox="0 0 56 56"
              aria-hidden="true"
              className="absolute right-6 top-28 h-12 w-12 text-[#A11F2A]"
            >
              <path d="M12,34 L22,10 L30,14 Z" fill="currentColor" />
              <path d="M22,38 L44,24 L48,32 Z" fill="currentColor" />
            </svg>

            <motion.img
              src="/images/auth/chef-panda-desktop.png"
              alt="Friendly winking chef panda mascot wearing a chef hat and holding a wooden spoon"
              initial={{ opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.45, ease: 'easeOut' }}
              className="block h-auto w-full object-contain drop-shadow-[0_14px_24px_rgba(65,18,22,0.16)]"
            />
          </div>

          {/* Complete Profile Form Card */}
          <div className="relative z-20 -mt-6 w-full flex-1 sm:mt-0 lg:mt-0 lg:max-w-[460px] lg:flex-none">
            {/* Three burgundy burst strokes floating outside top-right corner of card (desktop) */}
            <svg
              viewBox="0 0 64 60"
              aria-hidden="true"
              className="pointer-events-none absolute -right-5 -top-7 hidden h-14 w-14 text-[#A11F2A] lg:block"
            >
              <path d="M10,38 L16,8 L26,12 Z" fill="currentColor" />
              <path d="M22,42 L44,18 L51,26 Z" fill="currentColor" />
              <path d="M28,48 L56,40 L57,50 Z" fill="currentColor" />
            </svg>

            <div className="h-full rounded-t-[28px] border border-[#EFE7DB] bg-[#FFFFFF] px-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] pt-6 shadow-[0_-8px_30px_-14px_rgba(41,39,36,0.14)] sm:mx-auto sm:max-w-[480px] sm:rounded-[28px] sm:px-8 sm:pb-8 sm:pt-8 sm:shadow-[0_18px_46px_-18px_rgba(41,39,36,0.18)] lg:max-w-none lg:px-9 lg:py-8">
              <header className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#8A1E25]">
                  <ShieldCheck className="h-4 w-4 stroke-[2.2]" aria-hidden="true" />
                  <span>First-year verification</span>
                </div>
                <h1 className="font-sans text-[1.85rem] font-extrabold leading-[1.15] tracking-[-0.025em] text-[#1F1C19] sm:text-[2.15rem]">
                  Complete your <span className="text-[#8A1E25]">profile</span>
                </h1>
                <p className="pt-0.5 text-[13.5px] leading-relaxed text-[#4E463F]">
                  Add your enrollment number once so our team can verify your campus account.
                </p>
              </header>

              <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4" noValidate>
                {/* Full name */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="cp-full-name"
                    className="block text-[13.5px] font-semibold text-[#2E2A26]"
                  >
                    Full name <span className="text-[#8A1E25]">*</span>
                  </label>
                  <div className="relative">
                    <User
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B6259]"
                      aria-hidden="true"
                    />
                    <input
                      id="cp-full-name"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Enter your full name"
                      maxLength={80}
                      required
                      autoComplete="name"
                      className="min-h-[46px] w-full rounded-xl border border-[#DDD4C8] bg-[#FCFBF9] pl-10 pr-3.5 text-[16px] text-[#292724] placeholder:text-[#8E8479] focus:border-[#812F35] focus:outline-none focus:ring-2 focus:ring-[#812F35]/20 sm:text-[14.5px]"
                    />
                  </div>
                </div>

                {/* Enrollment number */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="cp-enrollment"
                    className="block text-[13.5px] font-semibold text-[#2E2A26]"
                  >
                    Enrollment number <span className="text-[#8A1E25]">*</span>
                  </label>
                  <div className="relative">
                    <IdCard
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B6259]"
                      aria-hidden="true"
                    />
                    <input
                      id="cp-enrollment"
                      type="text"
                      autoCapitalize="characters"
                      value={enrollment}
                      onChange={(e) => setEnrollment(e.target.value.toUpperCase())}
                      placeholder="Enter your enrollment number"
                      maxLength={10}
                      required
                      className="min-h-[46px] w-full rounded-xl border border-[#DDD4C8] bg-[#FCFBF9] pl-10 pr-3.5 text-[16px] uppercase tracking-[0.02em] text-[#292724] placeholder:normal-case placeholder:tracking-normal placeholder:text-[#8E8479] focus:border-[#812F35] focus:outline-none focus:ring-2 focus:ring-[#812F35]/20 sm:text-[14.5px]"
                    />
                  </div>
                  <p className="text-[12px] text-[#575049]">
                    Format: 26UG050693 (followed by 6 digits, 10 characters total).
                  </p>
                </div>

                {/* Warm peach privacy callout */}
                <div className="flex items-start gap-2.5 rounded-xl border border-[#F3DECA] bg-[#FBEFE2] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-[#4E3B2B]">
                  <Info
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#8A1E25]"
                    aria-hidden="true"
                  />
                  <span>
                    Only administrators can see your enrollment number. It is never shown to other
                    students.
                  </span>
                </div>

                {/* Public nickname */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="cp-nickname"
                    className="block text-[13.5px] font-semibold text-[#2E2A26]"
                  >
                    Public nickname <span className="text-[#8A1E25]">*</span>
                  </label>
                  <div className="relative">
                    <Users
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B6259]"
                      aria-hidden="true"
                    />
                    <input
                      id="cp-nickname"
                      type="text"
                      value={nickname}
                      onChange={(e) => setNickname(e.target.value)}
                      placeholder="Choose a public nickname"
                      maxLength={20}
                      required
                      className="min-h-[46px] w-full rounded-xl border border-[#DDD4C8] bg-[#FCFBF9] pl-10 pr-3.5 text-[16px] text-[#292724] placeholder:text-[#8E8479] focus:border-[#812F35] focus:outline-none focus:ring-2 focus:ring-[#812F35]/20 sm:text-[14.5px]"
                    />
                  </div>
                  <p className="text-[12px] text-[#575049]">
                    3 to 20 characters, unique. Shown beside your comments and photos.
                  </p>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-xl border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger-text"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-1 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#981F28] to-[#7B1820] px-6 text-[15px] font-semibold text-white shadow-[0_8px_20px_-8px_rgba(129,47,53,0.65)] transition-all hover:from-[#8C1B23] hover:to-[#6D141B] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65"
                >
                  <span>{submitting ? 'Submitting…' : 'Submit & continue'}</span>
                  {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                </button>
              </form>

              {/* Subtle "or" divider */}
              <div className="my-3.5 flex items-center gap-3">
                <div className="h-px flex-1 bg-[#EAE2D6]" />
                <span className="text-xs font-medium text-[#7A7168]">or</span>
                <div className="h-px flex-1 bg-[#EAE2D6]" />
              </div>

              <button
                type="button"
                onClick={() => void signOut().then(() => navigate(ROUTES.login, { replace: true }))}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full border border-[#DDD3C6] bg-[#FCFBF9] px-6 text-[14.5px] font-semibold text-[#8A1E25] transition-colors hover:border-[#8A1E25]/40 hover:bg-[#FAF2F2] active:bg-[#F3E7E7]"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
