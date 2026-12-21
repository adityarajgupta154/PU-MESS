import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export type CardVariant = 'elevated' | 'flat' | 'tinted' | 'emphasized';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  interactive?: boolean;
}

/**
 * Single-layer elevation discipline: elevated uses shadow only; flat uses hairline border only.
 */
const variantClasses: Record<CardVariant, string> = {
  elevated: 'bg-white shadow-card',
  flat: 'bg-white border border-cream-border',
  tinted: 'bg-cream-deep',
  emphasized: 'bg-white shadow-elevated ring-2 ring-burgundy/80',
};

const paddingClasses = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6 sm:p-7',
};

export const Card = forwardRef<HTMLDivElement, CardProps>(function Card(
  { variant = 'elevated', padding = 'md', interactive = false, className, ...props },
  ref,
) {
  return (
    <div
      ref={ref}
      className={cn(
        'rounded-card',
        variantClasses[variant],
        paddingClasses[padding],
        interactive &&
          'transition-transform duration-150 ease-editorial hover:-translate-y-0.5 active:translate-y-0',
        className,
      )}
      {...props}
    />
  );
});
