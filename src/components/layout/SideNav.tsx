import { Link, useLocation } from 'react-router-dom';
import {
  Camera,
  Home,
  Lightbulb,
  MessageSquareText,
  Palette,
  Settings,
  ShieldCheck,
  User,
} from 'lucide-react';
import { preloadOnIntent } from '@/app/pages';
import { cn } from '@/lib/cn';
import { APP_DISCLAIMER, APP_NAME, ROUTES } from '@/lib/constants';
import { useAuth } from '@/features/auth/AuthContext';
import { isInSection } from './navSection';

const PRIMARY_ITEMS = [
  { label: 'Home', to: ROUTES.dashboard, icon: Home },
  { label: 'Reviews', to: '/reviews/today', icon: MessageSquareText },
  { label: 'Upload Photo', to: ROUTES.upload, icon: Camera },
  { label: 'Profile', to: ROUTES.profile, icon: User },
] as const;

const SECONDARY_ITEMS = [
  { label: 'Settings', to: ROUTES.settings, icon: Settings },
  ...(import.meta.env.DEV
    ? [{ label: 'Design System', to: ROUTES.designSystem, icon: Palette }]
    : []),
] as const;

/** Desktop sidebar navigation (>= 1024px) styled with curved burgundy header wave. */
export function SideNav({ className }: { className?: string }) {
  const { profile } = useAuth();
  const { pathname } = useLocation();
  const isAdmin = Boolean(
    profile && ['super_admin', 'hostel_admin', 'moderator'].includes(profile.role),
  );
  const secondaryItems = isAdmin
    ? [...SECONDARY_ITEMS, { label: 'Admin', to: ROUTES.adminActivity, icon: ShieldCheck } as const]
    : SECONDARY_ITEMS;

  return (
    <aside
      aria-label="Desktop navigation"
      className={cn(
        'relative hidden w-[236px] shrink-0 flex-col overflow-hidden border-r border-[#EDE4D8] bg-[#FFFFFF] lg:flex',
        className,
      )}
    >
      {/* Top curved burgundy wave housing PU Mess Today logo */}
      <div className="relative flex h-[148px] shrink-0 items-center justify-center px-5 pb-6 pt-3">
        <svg
          viewBox="0 0 240 160"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <path
            d="M0,0 L240,0 L240,98 C195,126 140,148 72,138 C36,132 14,142 0,158 Z"
            fill="#8C1B24"
          />
          <path
            d="M0,0 L215,0 C175,38 118,86 48,108 C26,115 10,126 0,136 Z"
            fill="#6E161D"
            opacity="0.45"
          />
        </svg>

        <Link
          to={ROUTES.welcome}
          className="relative z-10 flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <img
            src="/images/home/pu-mess-logo.webp"
            alt={APP_NAME}
            width={384}
            height={256}
            className="h-[84px] w-auto object-contain"
          />
        </Link>
      </div>

      <div className="flex flex-1 flex-col px-3.5 pb-16 pt-1">
        <nav className="flex flex-1 flex-col gap-1" aria-label="Main">
          {PRIMARY_ITEMS.map(({ label, to, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              aria-current={isInSection(pathname, to) ? 'page' : undefined}
              {...preloadOnIntent(to)}
              className={cn(
                'flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 text-[14.5px] font-medium',
                isInSection(pathname, to)
                  ? 'bg-[#F8E7E8] font-semibold text-[#7A1E25]'
                  : 'text-[#3D3732] hover:bg-[#FCF7F0] hover:text-[#7A1E25]',
              )}
            >
              <Icon className="h-[19px] w-[19px] shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </Link>
          ))}

          <div className="my-4 border-t border-[#EEE6DC]" />

          {secondaryItems.map(({ label, to, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              aria-current={isInSection(pathname, to) ? 'page' : undefined}
              {...preloadOnIntent(to)}
              className={cn(
                'flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 text-[14.5px] font-medium',
                isInSection(pathname, to)
                  ? 'bg-[#F8E7E8] font-semibold text-[#7A1E25]'
                  : 'text-[#3D3732] hover:bg-[#FCF7F0] hover:text-[#7A1E25]',
              )}
            >
              <Icon className="h-[19px] w-[19px] shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </Link>
          ))}
        </nav>

        <div className="mt-6 rounded-2xl border border-[#F3DECA] bg-[#FBEFE2] px-4 py-4 text-center text-[12px] leading-relaxed text-[#4E3E30]">
          <Lightbulb
            className="mx-auto mb-2 h-5 w-5 text-[#8A1E25]"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <p>{APP_DISCLAIMER}</p>
          <div className="mt-2.5 flex justify-center gap-3 font-medium text-[#7A1E25]">
            <Link to={ROUTES.privacy} className="underline hover:opacity-80">
              Privacy
            </Link>
            <Link to={ROUTES.rules} className="underline hover:opacity-80">
              Rules
            </Link>
          </div>
        </div>
      </div>
    </aside>
  );
}
