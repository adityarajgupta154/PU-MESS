import { Suspense, lazy, useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { APP_DISCLAIMER, APP_NAME, ROUTES } from '@/lib/constants';
import { env } from '@/lib/env';
import { cn } from '@/lib/cn';
import { preloadStudentPages } from '@/app/pages';
import { BottomNav } from './BottomNav';
import { SideNav } from './SideNav';

const AnnouncementsModal = lazy(() =>
  import('@/features/notifications/AnnouncementsModal').then((m) => ({
    default: m.AnnouncementsModal,
  })),
);

/**
 * Responsive application shell:
 * - Desktop (>= 1024px): curved burgundy SideNav + organic wave backdrop.
 * - Mobile (< 1024px): clean header with PU Mess Today logo + sticky BottomNav (4 tabs).
 */
export function AppShell() {
  const [notifOpen, setNotifOpen] = useState(false);
  const { pathname } = useLocation();
  const isDashboard = pathname === ROUTES.dashboard;

  useEffect(preloadStudentPages, []);

  return (
    <div className="relative flex min-h-[100dvh] overflow-x-clip bg-[#FCF7F0] text-charcoal">
      {/* Desktop top-left corner burgundy wave accent */}
      <div
        className="pointer-events-none fixed inset-0 z-0 hidden overflow-hidden lg:block"
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 260 80"
          preserveAspectRatio="none"
          className="absolute left-[236px] top-0 h-[54px] w-[190px]"
        >
          <path d="M0,0 L260,0 C175,28 110,62 0,58 Z" fill="#8C1B24" />
        </svg>
      </div>

      {/* Desktop full-width sweeping bottom burgundy wave (flows smoothly across sidebar + content) */}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-20 hidden overflow-hidden lg:block"
        aria-hidden="true"
      >
        <svg viewBox="0 0 1440 120" preserveAspectRatio="none" className="h-[52px] w-full">
          <path
            d="M0,58 C185,18 360,92 585,54 C825,12 1085,78 1440,28 L1440,120 L0,120 Z"
            fill="#8C1B24"
          />
          <path
            d="M0,80 C225,40 460,108 745,70 C1025,34 1245,92 1440,52 L1440,120 L0,120 Z"
            fill="#6E161D"
            opacity="0.58"
          />
        </svg>
      </div>

      <div className="relative z-10 flex w-full min-w-0 flex-1">
        <SideNav />

        <div className="flex min-w-0 flex-1 flex-col">
          <header
            className={cn(
              'sticky top-0 z-20 pt-[env(safe-area-inset-top)] lg:hidden',
              isDashboard ? 'bg-[#FCF7F0]' : 'border-b border-[#EDE4D8] bg-white',
            )}
          >
            <div className="mx-auto flex h-[58px] max-w-5xl items-center justify-between gap-3 px-4">
              <Link to={ROUTES.welcome} className="flex min-w-0 items-center">
                <img
                  src="/images/home/pu-mess-logo.webp"
                  alt={APP_NAME}
                  width={384}
                  height={256}
                  className="h-11 w-auto shrink-0 object-contain"
                />
              </Link>

              <button
                type="button"
                onClick={() => setNotifOpen(true)}
                aria-label="Announcements"
                className="flex h-[44px] w-[44px] items-center justify-center rounded-full text-[#7A1E25] hover:bg-[#F8E7E8]"
              >
                <Bell className="h-5 w-5" />
              </button>
            </div>
          </header>

          <main
            className={cn(
              'mx-auto w-full max-w-[1120px] flex-1 lg:px-9 lg:pb-16 lg:pt-8',
              isDashboard
                ? 'px-0 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-0'
                : 'px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-5 sm:px-6',
            )}
          >
            <Outlet />
          </main>

          <footer className="hidden border-t border-[#E9DFD2] px-9 pb-16 pt-4 text-xs text-[#5E544B] lg:block">
            <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-4">
              <p>{APP_DISCLAIMER}</p>
              <div className="flex items-center gap-4">
                <Link to={ROUTES.privacy} className="hover:text-[#7A1E25] hover:underline">
                  Privacy
                </Link>
                <Link to={ROUTES.rules} className="hover:text-[#7A1E25] hover:underline">
                  Community Rules
                </Link>
                <span className="rounded-full bg-[#EFE6DA] px-2.5 py-0.5 text-[11px] font-medium text-[#574C43]">
                  {env.useEmulators ? 'Emulators ON' : 'Live Config'}
                </span>
              </div>
            </div>
          </footer>
        </div>
      </div>

      <BottomNav />
      {notifOpen && (
        <Suspense fallback={null}>
          <AnnouncementsModal open onClose={() => setNotifOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
