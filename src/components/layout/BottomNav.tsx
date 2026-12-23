import { Link, useLocation } from 'react-router-dom';
import { preloadOnIntent } from '@/app/pages';
import { Camera, Home, MessageSquareText, User } from 'lucide-react';
import { cn } from '@/lib/cn';
import { ROUTES } from '@/lib/constants';
import { isInSection } from './navSection';

const NAV_ITEMS = [
  { label: 'Home', to: ROUTES.dashboard, icon: Home },
  { label: 'Reviews', to: '/reviews/today', icon: MessageSquareText },
  { label: 'Upload', to: ROUTES.upload, icon: Camera },
  { label: 'Profile', to: ROUTES.profile, icon: User },
] as const;

/** Mobile bottom navigation (< 1024px) per PRD Section 5. */
export function BottomNav({ className }: { className?: string }) {
  const { pathname } = useLocation();
  return (
    <nav
      aria-label="Mobile navigation"
      className={cn(
        'fixed inset-x-0 bottom-0 z-30 border-t border-cream-border bg-white lg:hidden',
        className,
      )}
    >
      <ul className="mx-auto grid max-w-lg grid-cols-4 px-1 pb-[env(safe-area-inset-bottom)]">
        {NAV_ITEMS.map(({ label, to, icon: Icon }) => {
          const isActive = isInSection(pathname, to);
          return (
            <li key={to}>
              <Link
                to={to}
                aria-current={isActive ? 'page' : undefined}
                {...preloadOnIntent(to)}
                className={cn(
                  'relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 text-[11px] font-medium',
                  isActive ? 'text-burgundy' : 'text-charcoal-muted hover:text-charcoal',
                )}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 h-0.5 w-8 rounded-full bg-burgundy"
                  />
                )}
                <Icon className={cn('h-5 w-5', isActive && 'stroke-[2.3]')} aria-hidden="true" />
                <span>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
