import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Bell, Building2, LogOut, RefreshCw, Settings, Star, User, WifiOff } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  MealCardSkeleton,
  StatusBadge,
} from '@/components/ui';
import { AnnouncementsModal } from '@/features/notifications/AnnouncementsModal';
import { PageMotion } from '@/components/motion/PageMotion';
import { cardStaggerContainer, cardStaggerItem } from '@/components/motion/presets';
import { ROUTES } from '@/lib/constants';
import { useAuth } from '@/features/auth/AuthContext';
import { resolveHostelName } from '@/features/hostels/useHostels';
import {
  MEAL_LABELS,
  MEAL_ORDER,
  formatTime12h,
  getIstDisplayDate,
  getServingMealInfo,
  resolveMealTimes,
} from './istTime';
import { MealCard } from './MealCard';
import { useDailyMenus } from './useDailyMenus';
import { computeMealVerdict } from './verdict';

export function DashboardPage() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const hostelId = profile?.hostelId ?? null;
  const hostelName = resolveHostelName(hostelId);
  const displayDate = useMemo(() => getIstDisplayDate(), []);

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

  const { currentMeal, nextMeal } = useMemo(() => getServingMealInfo(configs), [configs]);

  const featuredMealType = currentMeal ?? nextMeal ?? 'dinner';
  const featuredMenu = menus[featuredMealType];
  const featuredVerdict = useMemo(() => computeMealVerdict(featuredMenu), [featuredMenu]);
  const featuredTimes = resolveMealTimes(configs, featuredMealType);
  const hasAnyMenu = Object.keys(menus).length > 0;

  async function handleSignOut() {
    setProfileMenuOpen(false);
    await signOut();
    navigate(ROUTES.login, { replace: true });
  }

  return (
    <PageMotion className="space-y-6">
      {/* Dashboard header: hostel, IST date & weekday, notifications placeholder, profile menu */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="font-serif text-3xl font-semibold tracking-[-0.02em] text-charcoal sm:text-4xl">
            Today’s Mess
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-charcoal-muted">
            <span className="font-medium text-charcoal">{displayDate}</span>
            <Link
              to={ROUTES.settings}
              className="inline-flex items-center gap-1 rounded-full bg-cream-deep px-2.5 py-0.5 text-xs font-medium text-charcoal transition-colors hover:text-burgundy"
            >
              <Building2 className="h-3.5 w-3.5 text-burgundy" aria-hidden="true" />
              <span className="truncate">{hostelName}</span>
            </Link>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void reload()}
            aria-label="Refresh today’s menu"
            disabled={refreshing}
            className="flex h-[44px] w-[44px] items-center justify-center rounded-xl text-charcoal-muted transition-colors hover:bg-white hover:text-burgundy disabled:opacity-50"
          >
            <RefreshCw className={`h-5 w-5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => setNotifOpen(true)}
            aria-label="Announcements"
            className="hidden h-[44px] w-[44px] items-center justify-center rounded-xl text-charcoal-muted transition-colors hover:bg-white hover:text-burgundy lg:flex"
          >
            <Bell className="h-5 w-5" />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setProfileMenuOpen((prev) => !prev)}
              aria-label="Profile menu"
              aria-expanded={profileMenuOpen}
              className="flex h-[44px] items-center gap-2 rounded-xl border border-cream-border bg-white px-3 text-sm font-medium text-charcoal transition-colors hover:border-burgundy/60"
            >
              <User className="h-4 w-4 text-burgundy" aria-hidden="true" />
              <span className="hidden max-w-[110px] truncate sm:inline">
                {profile?.nickname ?? 'Student'}
              </span>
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
                  className="absolute right-0 top-12 z-30 w-48 overflow-hidden rounded-xl border border-cream-border bg-white py-1 shadow-elevated"
                >
                  <Link
                    to={ROUTES.profile}
                    role="menuitem"
                    onClick={() => setProfileMenuOpen(false)}
                    className="flex min-h-[44px] items-center gap-2.5 px-4 text-sm text-charcoal hover:bg-cream"
                  >
                    <User className="h-4 w-4 text-charcoal-muted" />
                    Profile
                  </Link>
                  <Link
                    to={ROUTES.settings}
                    role="menuitem"
                    onClick={() => setProfileMenuOpen(false)}
                    className="flex min-h-[44px] items-center gap-2.5 px-4 text-sm text-charcoal hover:bg-cream"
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

      {/* Offline cache banner */}
      {offlineFallback && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-warning-border bg-warning-soft px-4 py-2.5 text-xs font-medium text-warning-text"
        >
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Showing cached menu from earlier today while offline.</span>
        </div>
      )}

      {/* "Should I go?" Verdict Widget (with matching skeleton to prevent CLS) */}
      {loading ? (
        <div
          role="status"
          aria-label="Loading verdict"
          className="h-[118px] rounded-card bg-white p-5 shadow-card"
        >
          <div className="h-4 w-40 rounded-lg skeleton-track" />
          <div className="mt-3 h-7 w-56 rounded-lg skeleton-track" />
          <div className="mt-2 h-4 w-72 max-w-full rounded-lg skeleton-track" />
        </div>
      ) : (
        !error && (
          <Card variant={currentMeal ? 'emphasized' : 'elevated'} padding="md">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-charcoal-muted">
                    {currentMeal
                      ? `Should I go for ${MEAL_LABELS[currentMeal]}?`
                      : nextMeal
                        ? `Next up: ${MEAL_LABELS[nextMeal]} (${formatTime12h(featuredTimes.startTime)})`
                        : 'Today’s final meal'}
                  </span>
                  <StatusBadge tone={featuredVerdict.tone}>{featuredVerdict.label}</StatusBadge>
                </div>

                <h2 className="font-serif text-2xl font-semibold text-charcoal">
                  {featuredVerdict.headline}
                </h2>
                <p className="text-sm text-charcoal-muted">{featuredVerdict.detail}</p>
              </div>

              <div className="flex shrink-0 items-center gap-4">
                {featuredVerdict.ratingCount > 0 && (
                  <div className="flex items-baseline gap-1 rounded-xl bg-cream px-4 py-2.5">
                    <Star
                      className="h-4 w-4 self-center fill-amber text-amber"
                      aria-hidden="true"
                    />
                    <span className="font-serif text-2xl font-semibold tabular-nums text-charcoal">
                      {featuredVerdict.ratingAvg.toFixed(1)}
                    </span>
                    <span className="text-xs tabular-nums text-charcoal-muted">
                      / {featuredVerdict.ratingCount}
                    </span>
                  </div>
                )}

                {featuredMenu && hostelId && (
                  <Link to={`/menu/${featuredMenu.id}`}>
                    <Button variant="primary">See meal</Button>
                  </Link>
                )}
              </div>
            </div>
          </Card>
        )
      )}

      {/* Meal cards grid */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {MEAL_ORDER.map((m) => (
            <MealCardSkeleton key={m} />
          ))}
        </div>
      ) : error ? (
        <ErrorState description={error} onRetry={() => void reload()} />
      ) : !hasAnyMenu ? (
        <EmptyState
          title="No menu published for today yet"
          description={`Nothing has been posted for ${hostelName} (${displayDate}) yet. Check back shortly before Breakfast or Lunch.`}
          action={
            <Button variant="secondary" onClick={() => void reload()}>
              Refresh menu
            </Button>
          }
        />
      ) : (
        <motion.div
          variants={cardStaggerContainer}
          initial="initial"
          animate="animate"
          className="grid gap-4 sm:grid-cols-2"
        >
          {MEAL_ORDER.map((mealType) => {
            const menu = menus[mealType];
            const times = resolveMealTimes(configs, mealType);
            return (
              <motion.div key={mealType} variants={cardStaggerItem} className="h-full">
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
              </motion.div>
            );
          })}
        </motion.div>
      )}

      {/* In-app announcements modal (no push in v1) */}
      <AnnouncementsModal
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        hostelName={hostelName}
      />
    </PageMotion>
  );
}
