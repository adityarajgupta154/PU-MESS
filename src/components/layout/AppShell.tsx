import { useState } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { Bell, Utensils } from 'lucide-react';
import { APP_DISCLAIMER, APP_NAME, ROUTES } from '@/lib/constants';
import { env } from '@/lib/env';
import { AnnouncementsModal } from '@/features/notifications/AnnouncementsModal';
import { BottomNav } from './BottomNav';
import { SideNav } from './SideNav';

/**
 * Responsive application shell:
 * - Desktop (>= 1024px): fixed-width SideNav + clean content column.
 * - Mobile (< 1024px): compact top header + sticky BottomNav (4 tabs).
 */
export function AppShell() {
  const [notifOpen, setNotifOpen] = useState(false);

  return (
    <div className="flex min-h-[100dvh] bg-cream text-charcoal">
      <SideNav />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-cream-border bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur lg:hidden">
          <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4">
            <Link to={ROUTES.welcome} className="flex min-w-0 items-center gap-2.5">
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-burgundy text-white"
                aria-hidden="true"
              >
                <Utensils className="h-4 w-4" />
              </span>
              <span className="truncate font-serif text-lg font-semibold text-charcoal">
                {APP_NAME}
              </span>
            </Link>

            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label="Announcements"
              className="flex h-[44px] w-[44px] items-center justify-center rounded-xl text-charcoal-muted transition-colors hover:bg-cream hover:text-charcoal"
            >
              <Bell className="h-5 w-5" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-5 sm:px-6 lg:px-8 lg:pb-10 lg:pt-8">
          <Outlet />
        </main>

        <footer className="hidden border-t border-cream-border px-8 py-4 text-xs text-charcoal-muted lg:block">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
            <p>{APP_DISCLAIMER}</p>
            <div className="flex items-center gap-4">
              <Link to={ROUTES.privacy} className="hover:text-burgundy hover:underline">
                Privacy
              </Link>
              <Link to={ROUTES.rules} className="hover:text-burgundy hover:underline">
                Community Rules
              </Link>
              <span className="rounded-full bg-cream-deep px-2.5 py-0.5 text-[11px] font-medium text-charcoal-muted">
                {env.useEmulators ? 'Emulators ON' : 'Live Config'}
              </span>
            </div>
          </div>
        </footer>
      </div>

      <BottomNav />
      <AnnouncementsModal open={notifOpen} onClose={() => setNotifOpen(false)} />
    </div>
  );
}
