import { NavLink, Outlet } from 'react-router-dom';
import {
  Building2,
  Flag,
  HardDrive,
  LayoutDashboard,
  MessageSquareText,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { StatusBadge } from '@/components/ui';
import { PageMotion } from '@/components/motion/PageMotion';
import { cn } from '@/lib/cn';
import { ROUTES } from '@/lib/constants';
import { useAuth } from '@/features/auth/AuthContext';
import type { UserRole } from '@/types/domain';

interface AdminTab {
  label: string;
  to: string;
  icon: typeof LayoutDashboard;
  roles: UserRole[];
}

const ADMIN_TABS: AdminTab[] = [
  {
    label: 'Overview',
    to: ROUTES.adminOverview,
    icon: LayoutDashboard,
    roles: ['super_admin', 'hostel_admin', 'moderator'],
  },
  {
    label: 'Menus',
    to: ROUTES.adminMenus,
    icon: UtensilsCrossed,
    roles: ['super_admin', 'hostel_admin'],
  },
  {
    label: 'Reviews',
    to: ROUTES.adminReviews,
    icon: MessageSquareText,
    roles: ['super_admin', 'moderator'],
  },
  {
    label: 'Reports',
    to: ROUTES.adminReports,
    icon: Flag,
    roles: ['super_admin', 'moderator'],
  },
  {
    label: 'Students',
    to: ROUTES.adminStudents,
    icon: Users,
    roles: ['super_admin'],
  },
  {
    label: 'Hostels',
    to: ROUTES.adminHostels,
    icon: Building2,
    roles: ['super_admin'],
  },
  {
    label: 'Storage',
    to: ROUTES.adminStorage,
    icon: HardDrive,
    roles: ['super_admin'],
  },
];

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  hostel_admin: 'Hostel Admin',
  moderator: 'Moderator',
};

export function AdminLayout() {
  const { profile } = useAuth();
  const role = profile?.role ?? 'student';
  const visibleTabs = ADMIN_TABS.filter((tab) => tab.roles.includes(role));

  return (
    <PageMotion className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-cream-border pb-4">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-[-0.02em] text-charcoal">
            Admin console
          </h1>
          <p className="mt-1 text-sm text-charcoal-muted">
            Every write action is role-verified by custom claims and logged to auditLogs.
          </p>
        </div>
        <StatusBadge tone="burgundy">{ROLE_LABELS[role] ?? role}</StatusBadge>
      </header>

      <nav
        aria-label="Admin sections"
        className="no-scrollbar -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0"
      >
        <div className="inline-flex min-w-full gap-1.5 pb-1 sm:flex-wrap">
          {visibleTabs.map(({ label, to, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl px-3.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-burgundy text-white'
                    : 'bg-white text-charcoal-muted hover:bg-cream-deep hover:text-charcoal',
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>

      <Outlet />
    </PageMotion>
  );
}
