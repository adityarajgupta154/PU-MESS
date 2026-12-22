import { Link, NavLink } from 'react-router-dom';
import {
  Camera,
  Home,
  MessageSquareText,
  Palette,
  Settings,
  ShieldCheck,
  User,
  Utensils,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { APP_DISCLAIMER, APP_NAME, ROUTES } from '@/lib/constants';
import { useAuth } from '@/features/auth/AuthContext';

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

/** Desktop sidebar navigation (>= 1024px) per PRD Section 5. */
export function SideNav({ className }: { className?: string }) {
  const { profile } = useAuth();
  const isAdmin = Boolean(
    profile && ['super_admin', 'hostel_admin', 'moderator'].includes(profile.role),
  );
  const secondaryItems = isAdmin
    ? [
        ...SECONDARY_ITEMS,
        { label: 'Admin', to: ROUTES.adminActivity, icon: ShieldCheck } as const,
      ]
    : SECONDARY_ITEMS;
  return (
    <aside
      aria-label="Desktop navigation"
      className={cn(
        'hidden w-64 shrink-0 flex-col border-r border-cream-border bg-white lg:flex',
        className,
      )}
    >
      <div className="flex h-full flex-col px-4 py-6">
        <Link to={ROUTES.welcome} className="mb-8 flex items-center gap-3 px-2">
          <span
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-burgundy text-white"
            aria-hidden="true"
          >
            <Utensils className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <span className="block truncate font-serif text-lg font-semibold leading-tight text-charcoal">
              {APP_NAME}
            </span>
            <span className="block text-xs text-charcoal-muted">Campus mess guide</span>
          </div>
        </Link>

        <nav className="flex flex-1 flex-col gap-1" aria-label="Main">
          {PRIMARY_ITEMS.map(({ label, to, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors duration-150',
                  isActive
                    ? 'bg-burgundy-soft text-burgundy'
                    : 'text-charcoal-muted hover:bg-cream hover:text-charcoal',
                )
              }
            >
              <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}

          <div className="my-4 border-t border-cream-border" />

          {secondaryItems.map(({ label, to, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors duration-150',
                  isActive
                    ? 'bg-burgundy-soft text-burgundy'
                    : 'text-charcoal-muted hover:bg-cream hover:text-charcoal',
                )
              }
            >
              <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="mt-6 rounded-xl bg-cream p-3.5 text-xs leading-relaxed text-charcoal-muted">
          <p>{APP_DISCLAIMER}</p>
          <div className="mt-2 flex gap-3">
            <Link to={ROUTES.privacy} className="underline hover:text-burgundy">
              Privacy
            </Link>
            <Link to={ROUTES.rules} className="underline hover:text-burgundy">
              Rules
            </Link>
          </div>
        </div>
      </div>
    </aside>
  );
}
