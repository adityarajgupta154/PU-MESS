import { useEffect, useRef } from 'react';
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Building2,
  CheckSquare,
  Flag,
  HardDrive,
  LayoutDashboard,
  MessageSquareText,
  Settings,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { StatusBadge, useToast } from '@/components/ui';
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
    label: 'Activity',
    to: ROUTES.adminActivity,
    icon: Activity,
    roles: ['super_admin'],
  },
  {
    label: 'Approvals',
    to: ROUTES.adminApprovals,
    icon: CheckSquare,
    roles: ['super_admin'],
  },
  {
    label: 'Settings',
    to: ROUTES.adminSettings,
    icon: Settings,
    roles: ['super_admin'],
  },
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
    label: 'Photos',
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

const IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes auto sign-out

export function AdminLayout() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { showToast } = useToast();
  const role = profile?.role ?? 'student';
  const visibleTabs = ADMIN_TABS.filter((tab) => tab.roles.includes(role));
  const currentTab = ADMIN_TABS.find((tab) => pathname.startsWith(tab.to));
  // The server refuses these pages anyway; this shows a page the admin can use instead of an error.
  const wrongTab =
    visibleTabs.length > 0 && currentTab !== undefined && !visibleTabs.includes(currentTab);
  const timerRef = useRef<number | null>(null);

  // Auto sign-out after 30 minutes of inactivity in the admin console
  useEffect(() => {
    const resetTimer = () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        void signOut().finally(() => {
          showToast({
            tone: 'info',
            title: 'Signed out due to inactivity',
            description: 'Admin sessions automatically end after 30 minutes idle.',
          });
          navigate(ROUTES.adminLogin, { replace: true });
        });
      }, IDLE_TIMEOUT_MS);
    };

    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [signOut, navigate, showToast]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-cream-border pb-4">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-[-0.02em] text-charcoal">
            Admin console
          </h1>
          <p className="mt-1 text-sm text-charcoal-muted">
            Claim-verified session (30-min idle timeout). All reads &amp; writes are logged to
            auditLogs.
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
                  'inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl px-3.5 text-sm font-medium',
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

      {wrongTab ? <Navigate to={ROUTES.adminOverview} replace /> : <Outlet />}
    </div>
  );
}
