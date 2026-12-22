import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import { AlertTriangle, BadgeCheck, CheckCircle2, Clock, Info, XCircle } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { MealStatus, VerificationStatus } from '@/types/domain';

export type BadgeTone = 'neutral' | 'burgundy' | 'sage' | 'amber' | 'danger' | 'warning' | 'info';

const toneClasses: Record<BadgeTone, string> = {
  neutral: 'bg-cream-deep text-charcoal-muted',
  burgundy: 'bg-burgundy-soft text-burgundy-text',
  sage: 'bg-sage-soft text-sage-text',
  amber: 'bg-amber-soft text-amber-text',
  danger: 'bg-danger-soft text-danger-text',
  warning: 'bg-warning-soft text-warning-text',
  info: 'bg-info-soft text-info-text',
};

export interface StatusBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  icon?: ReactNode;
  size?: 'sm' | 'md';
}

export function StatusBadge({
  tone = 'neutral',
  icon,
  size = 'sm',
  className,
  children,
  ...props
}: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full font-medium whitespace-nowrap',
        size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm',
        toneClasses[tone],
        className,
      )}
      {...props}
    >
      {icon && (
        <span className="inline-flex shrink-0" aria-hidden="true">
          {icon}
        </span>
      )}
      {children}
    </span>
  );
}

const MEAL_STATUS_META: Record<MealStatus, { label: string; tone: BadgeTone; icon: ReactNode }> = {
  available: {
    label: 'Available',
    tone: 'sage',
    icon: <CheckCircle2 className="h-3.5 w-3.5" />,
  },
  scheduled: {
    label: 'Scheduled',
    tone: 'info',
    icon: <Clock className="h-3.5 w-3.5" />,
  },
  changed: {
    label: 'Menu changed',
    tone: 'amber',
    icon: <AlertTriangle className="h-3.5 w-3.5" />,
  },
  finished: {
    label: 'Finished',
    tone: 'neutral',
    icon: <Info className="h-3.5 w-3.5" />,
  },
  not_served: {
    label: 'Not served',
    tone: 'danger',
    icon: <XCircle className="h-3.5 w-3.5" />,
  },
};

export function MealStatusBadge({ status, className }: { status: MealStatus; className?: string }) {
  const meta = MEAL_STATUS_META[status];
  return (
    <StatusBadge tone={meta.tone} icon={meta.icon} className={className}>
      {meta.label}
    </StatusBadge>
  );
}

const VERIFICATION_META: Record<
  VerificationStatus,
  { label: string; tone: BadgeTone; icon: ReactNode }
> = {
  verified: {
    label: 'Verified',
    tone: 'sage',
    icon: <BadgeCheck className="h-3.5 w-3.5" />,
  },
  pending: {
    label: 'Pending approval',
    tone: 'warning',
    icon: <Clock className="h-3.5 w-3.5" />,
  },
  incomplete: {
    label: 'Incomplete profile',
    tone: 'amber',
    icon: <Clock className="h-3.5 w-3.5" />,
  },
  suspended: {
    label: 'Suspended',
    tone: 'danger',
    icon: <XCircle className="h-3.5 w-3.5" />,
  },
};

export function VerificationBadge({
  status,
  className,
}: {
  status: VerificationStatus;
  className?: string;
}) {
  const meta = VERIFICATION_META[status];
  return (
    <StatusBadge tone={meta.tone} icon={meta.icon} className={className}>
      {meta.label}
    </StatusBadge>
  );
}

export interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
  icon?: ReactNode;
}

export function Chip({
  selected = false,
  icon,
  className,
  children,
  type = 'button',
  ...props
}: ChipProps) {
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={cn(
        'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-burgundy disabled:cursor-not-allowed disabled:opacity-50',
        selected
          ? 'border-burgundy bg-burgundy text-white'
          : 'border-charcoal-border bg-white text-charcoal hover:border-burgundy/60 hover:bg-burgundy-soft/50',
        className,
      )}
      {...props}
    >
      {icon && (
        <span className="inline-flex shrink-0" aria-hidden="true">
          {icon}
        </span>
      )}
      {children}
    </button>
  );
}
