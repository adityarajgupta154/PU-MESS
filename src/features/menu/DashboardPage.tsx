import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  Building2,
  Calendar,
  ChevronDown,
  ChevronRight,
  LogOut,
  RefreshCw,
  Settings,
  ShieldCheck,
  ThumbsUp,
  User,
  WifiOff,
} from 'lucide-react';
import { ErrorState, MealCardSkeleton } from '@/components/ui';
import { AnnouncementsModal } from '@/features/notifications/AnnouncementsModal';
import { ROUTES } from '@/lib/constants';
import { cn } from '@/lib/cn';
import { useAuth } from '@/features/auth/AuthContext';
import { resolveHostelName } from '@/features/hostels/useHostels';
import {
  MEAL_LABELS,
  MEAL_ORDER,
  buildMenuId,
  formatTime12h,
  getIstDisplayDate,
  getServingMealInfo,
  resolveMealTimes,
} from './istTime';
import { MealCard } from './MealCard';
import { useDailyMenus } from './useDailyMenus';
import { useMinuteClock } from './useMinuteClock';
import { computeMealVerdict } from './verdict';
import { VoteReactionBar } from '@/features/reviews/VoteReactionBar';

function verdictBadgeClasses(tone: string): string {
  if (tone === 'sage') return 'border-[#C6DBC9] bg-[#E5F1E7] text-[#2F5235]';
  if (tone === 'danger') return 'border-[#EAC2C1] bg-[#FBECEB] text-[#831F1E]';
  if (tone === 'amber' || tone === 'warning') return 'border-[#EBD4B4] bg-[#FBEAD6] text-[#7A4E16]';
  return 'border-[#EBD9C1] bg-[#FBEAD6] text-[#6B4A1E]';
}

export function DashboardPage() {
  const { profile, isPending, signOut } = useAuth();
  const navigate = useNavigate();
  const hostelId = profile?.hostelId ?? null;
  const hostelName = resolveHostelName(hostelId);
  useMinuteClock();
  const displayDate = getIstDisplayDate();

  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [profileMenuOpen]);

  const {
    dateKey,
    menus,
    configs,
    coverPhotos,
    loading,
    refreshing,
    error,
    offlineFallback,
    reload,
  } = useDailyMenus(hostelId);

  const { currentMeal, nextMeal } = getServingMealInfo(configs);

  const featuredMealType = currentMeal ?? nextMeal ?? 'dinner';
  const featuredMenu = menus[featuredMealType];
  const featuredVerdict = useMemo(() => computeMealVerdict(featuredMenu), [featuredMenu]);
  const featuredTimes = resolveMealTimes(configs, featuredMealType);
  const featuredMenuId =
    featuredMenu?.id ?? (hostelId ? buildMenuId(dateKey, hostelId, featuredMealType) : null);

  async function handleSignOut() {
    setProfileMenuOpen(false);
    await signOut();
    navigate(ROUTES.login, { replace: true });
  }

  return (
    <div className="lg:space-y-6">
      {/* MOBILE Chef-Panda Hero Banner (100% matching mockup) */}
      <div className="relative overflow-hidden bg-[#FCF7F0] pb-6 pt-1 lg:hidden">
        <svg
          viewBox="0 0 390 120"
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[120px] w-full opacity-75"
        >
          <path d="M48,26 l3,6 l6,3 l-6,3 l-3,6 l-3,-6 l-6,-3 l6,-3 z" fill="#F0DBC2" />
          <path d="M336,42 l3,6 l6,3 l-6,3 l-3,6 l-3,-6 l-6,-3 l6,-3 z" fill="#F0DBC2" />
        </svg>

        <div className="relative z-10 mx-auto w-[212px] max-w-[58vw] select-none">
          {/* Golden burst rays beside chef panda ear */}
          <svg
            viewBox="0 0 48 48"
            aria-hidden="true"
            className="pointer-events-none absolute -right-5 top-14 h-10 w-10 text-[#F2B949]"
          >
            <path d="M8,30 L18,8 L25,13 Z" fill="currentColor" />
            <path d="M16,35 L38,20 L42,27 Z" fill="currentColor" />
            <path d="M22,40 L44,37 L44,44 Z" fill="currentColor" />
          </svg>

          <img
            src="/images/auth/chef-panda-mobile.webp"
            alt="Friendly winking chef panda mascot holding a wooden spoon"
            width={520}
            height={612}
            loading="lazy"
            className="mb-[-14%] block h-auto w-full object-contain"
          />
        </div>

        {/* Sweeping layered burgundy wave tucked behind verdict card */}
        <svg
          viewBox="0 0 420 96"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-1 left-0 z-0 h-[92px] w-full"
        >
          <path d="M0,34 C90,4 175,66 290,34 C345,18 390,8 420,20 L420,96 L0,96 Z" fill="#9A1F2A" />
          <path
            d="M0,58 C105,30 225,84 345,48 C378,38 402,34 420,40 L420,96 L0,96 Z"
            fill="#7A1820"
            opacity="0.72"
          />
        </svg>
      </div>

      {/* Content Container (rounded-t white sheet overlaps burgundy wave on mobile) */}
      <div className="relative z-20 -mt-8 lg:mt-0 lg:px-0">
        {/* DESKTOP Header (outside mobile space-y stack so it adds zero mobile top gap) */}
        <header className="hidden flex-wrap items-start justify-between gap-3 lg:mb-6 lg:flex">
          <div className="min-w-0 space-y-1.5">
            <h1 className="font-serif text-[2.35rem] font-bold leading-tight tracking-[-0.025em] text-[#6E161D]">
              Today’s Mess
            </h1>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[14px] text-[#3D3732]">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Calendar className="h-4 w-4 text-[#8A1E25]" aria-hidden="true" />
                {displayDate}
              </span>
              <Link
                to={ROUTES.settings}
                className="inline-flex items-center gap-1.5 font-medium text-[#3D3732] hover:text-[#7A1E25]"
              >
                <Building2 className="h-4 w-4 text-[#8A1E25]" aria-hidden="true" />
                <span className="truncate">{hostelName}</span>
              </Link>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void reload()}
              aria-label="Refresh today’s meals"
              disabled={refreshing}
              className="flex h-[44px] w-[44px] items-center justify-center rounded-full text-[#3D3732] hover:bg-white hover:text-[#7A1E25] disabled:opacity-50"
            >
              <RefreshCw className="h-5 w-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label="Announcements"
              className="flex h-[44px] w-[44px] items-center justify-center rounded-full text-[#3D3732] hover:bg-white hover:text-[#7A1E25]"
            >
              <Bell className="h-5 w-5" />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                aria-label="Profile menu"
                aria-expanded={profileMenuOpen}
                className="flex h-[44px] items-center gap-2 rounded-full border border-[#E5DDD2] bg-white px-4 text-sm font-medium text-[#292724] hover:border-[#812F35]/50"
              >
                <User className="h-4 w-4 text-[#7A1E25]" aria-hidden="true" />
                <span className="max-w-[120px] truncate">{profile?.nickname ?? 'Student'}</span>
                <ChevronDown className="h-4 w-4 text-[#6F665D]" aria-hidden="true" />
              </button>

              {profileMenuOpen && (
                <>
                  <button
                    type="button"
                    aria-label="Close profile menu"
                    onClick={() => setProfileMenuOpen(false)}
                    className="fixed inset-0 z-20 cursor-default bg-transparent"
                  />
                  <div
                    role="menu"
                    className="absolute right-0 top-12 z-30 w-48 overflow-hidden rounded-2xl border border-[#EAE2D6] bg-white py-1"
                  >
                    <Link
                      to={ROUTES.profile}
                      role="menuitem"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex min-h-[44px] items-center gap-2.5 px-4 text-sm text-charcoal hover:bg-[#FCF7F0]"
                    >
                      <User className="h-4 w-4 text-charcoal-muted" />
                      Profile
                    </Link>
                    <Link
                      to={ROUTES.settings}
                      role="menuitem"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex min-h-[44px] items-center gap-2.5 px-4 text-sm text-charcoal hover:bg-[#FCF7F0]"
                    >
                      <Settings className="h-4 w-4 text-charcoal-muted" />
                      Settings
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleSignOut()}
                      className="flex min-h-[44px] w-full items-center gap-2.5 px-4 text-left text-sm text-danger-text hover:bg-danger-soft"
                    >
                      <LogOut className="h-4 w-4" />
                      Sign out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <div className="space-y-3.5 rounded-t-[28px] bg-white px-4 pb-4 pt-4 lg:space-y-6 lg:rounded-none lg:bg-transparent lg:px-0 lg:pb-0 lg:pt-0">
          {isPending && (
            <div
              role="status"
              className="rounded-xl border border-warning-border bg-warning-soft px-4 py-3 text-xs font-medium text-warning-text"
            >
              Waiting for admin approval — you can browse today’s menus and photos, but uploading,
              voting, commenting, and reporting are locked until approved.
            </div>
          )}

          {offlineFallback && (
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-xl border border-warning-border bg-warning-soft px-4 py-2.5 text-xs font-medium text-warning-text"
            >
              <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Showing cached meals from earlier today while offline.</span>
            </div>
          )}

          {/* Featured Verdict Card (mobile overlaps wave cleanly; desktop has yellow burst rays) */}
          {loading ? (
            <div
              role="status"
              aria-label="Loading verdict"
              className="h-[138px] rounded-[24px] border border-[#EDE4D8] bg-white p-5"
            >
              <div className="h-4 w-40 rounded-lg skeleton-track" />
              <div className="mt-3 h-7 w-56 rounded-lg skeleton-track" />
              <div className="mt-2 h-4 w-72 max-w-full rounded-lg skeleton-track" />
            </div>
          ) : (
            !error && (
              <div className="relative">
                {/* Desktop golden burst strokes floating outside top-right of card */}
                <svg
                  viewBox="0 0 60 56"
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-6 -top-8 hidden h-12 w-12 text-[#F2B949] lg:block"
                >
                  <path d="M8,36 L16,6 L26,11 Z" fill="currentColor" />
                  <path d="M22,40 L44,18 L51,26 Z" fill="currentColor" />
                  <path d="M28,46 L56,39 L57,49 Z" fill="currentColor" />
                </svg>

                <div
                  className={cn(
                    'rounded-[24px] border bg-white p-5 lg:px-6 lg:py-5',
                    currentMeal ? 'border-2 border-[#8A1E25]' : 'border-[#EDE4D8]',
                  )}
                >
                  <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#292724]">
                          <ShieldCheck className="h-4 w-4 text-[#8A1E25]" aria-hidden="true" />
                          {currentMeal
                            ? `Should I go for ${MEAL_LABELS[currentMeal]}?`
                            : nextMeal
                              ? `Next up: ${MEAL_LABELS[nextMeal]} (${formatTime12h(featuredTimes.startTime)})`
                              : 'Today’s final meal'}
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[12px] font-medium',
                            verdictBadgeClasses(featuredVerdict.tone),
                          )}
                        >
                          {featuredVerdict.label}
                        </span>
                      </div>

                      <h2 className="font-sans text-[1.45rem] font-extrabold leading-tight tracking-[-0.02em] text-[#1F1C19] lg:text-[1.7rem]">
                        {featuredVerdict.headline}
                      </h2>
                      <p className="text-[13.5px] text-[#575049]">{featuredVerdict.detail}</p>
                      {featuredVerdict.totalVotes > 0 && (
                        <VoteReactionBar
                          likeCount={featuredVerdict.likeCount}
                          dislikeCount={featuredVerdict.dislikeCount}
                          compact
                          className="max-w-xs pt-1"
                        />
                      )}
                    </div>

                    <div className="flex w-full shrink-0 flex-col gap-3 sm:flex-row sm:items-center lg:w-auto">
                      {featuredVerdict.totalVotes > 0 && (
                        <div className="flex items-baseline justify-center gap-1.5 rounded-xl bg-[#FCF7F0] px-4 py-2">
                          <ThumbsUp className="h-4 w-4 self-center text-sage" aria-hidden="true" />
                          <span className="font-serif text-xl font-semibold tabular-nums text-charcoal">
                            {featuredVerdict.likePercent}%
                          </span>
                          <span className="text-xs tabular-nums text-charcoal-muted">
                            ({featuredVerdict.totalVotes})
                          </span>
                        </div>
                      )}

                      {featuredMenuId && (
                        <Link
                          to={`/menu/${featuredMenuId}`}
                          className="inline-flex min-h-[46px] w-full items-center justify-center gap-1.5 rounded-full bg-gradient-to-b from-[#981F28] to-[#7A1820] px-6 text-[14.5px] font-semibold text-white hover:from-[#8C1B23] hover:to-[#6D141B] lg:w-auto"
                        >
                          <span>{featuredMenu?.activePhotoId ? 'See photo' : 'Open meal'}</span>
                          <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          )}

          {/* Meal Cards: stacked compact rows on mobile, 3-col pastel cards on desktop */}
          {loading ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
              {MEAL_ORDER.map((m) => (
                <MealCardSkeleton key={m} />
              ))}
            </div>
          ) : error ? (
            <ErrorState description={error} onRetry={() => void reload()} />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
              {MEAL_ORDER.map((mealType) => {
                const menu = menus[mealType];
                const times = resolveMealTimes(configs, mealType);
                return (
                  <div key={mealType} className="h-full">
                    <MealCard
                      dateKey={dateKey}
                      hostelId={hostelId ?? 'unknown'}
                      mealType={mealType}
                      menu={menu}
                      coverPhotoUrl={menu ? coverPhotos[menu.id] : undefined}
                      startTime={times.startTime}
                      endTime={times.endTime}
                      isCurrent={currentMeal === mealType}
                      isNext={nextMeal === mealType}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {notifOpen && (
        <AnnouncementsModal open onClose={() => setNotifOpen(false)} hostelName={hostelName} />
      )}
    </div>
  );
}
