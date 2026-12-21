import type { ReactNode } from 'react';
import { UtensilsCrossed } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface EmptyStateProps {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  title,
  description,
  icon = <UtensilsCrossed className="h-6 w-6 text-burgundy" />,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-card border border-dashed border-charcoal-border bg-white px-6 py-10 text-center',
        className,
      )}
    >
      <div
        className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-burgundy-soft"
        aria-hidden="true"
      >
        {icon}
      </div>
      <h3 className="font-serif text-lg font-semibold text-charcoal">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-charcoal-muted">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
