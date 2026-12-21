import { useState } from 'react';
import { motion } from 'framer-motion';
import { Star } from 'lucide-react';
import { cn } from '@/lib/cn';
import { starPopVariants } from '@/components/motion/presets';

export interface StarRatingProps {
  value: number;
  onChange?: (value: number) => void;
  label: string;
  size?: 'sm' | 'md' | 'lg';
  readOnly?: boolean;
  showValue?: boolean;
  className?: string;
}

const iconSizeClasses = {
  sm: 'h-4 w-4',
  md: 'h-6 w-6',
  lg: 'h-7 w-7',
};

const RATING_LABELS = ['', 'Poor', 'Fair', 'Okay', 'Good', 'Great'] as const;

export function StarRating({
  value,
  onChange,
  label,
  size = 'md',
  readOnly = false,
  showValue = true,
  className,
}: StarRatingProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const [lastPopped, setLastPopped] = useState<number | null>(null);

  const displayed = hovered ?? value;

  if (readOnly) {
    return (
      <div
        className={cn('inline-flex items-center gap-1', className)}
        role="img"
        aria-label={`${label}: ${value.toFixed(1)} out of 5 stars`}
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = star <= Math.round(value);
          return (
            <Star
              key={star}
              aria-hidden="true"
              className={cn(
                iconSizeClasses[size],
                filled ? 'fill-amber text-amber' : 'fill-transparent text-charcoal-border',
              )}
            />
          );
        })}
        {showValue && (
          <span className="ml-1 text-sm font-semibold tabular-nums text-charcoal">
            {value.toFixed(1)}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-2', className)}>
      <span className="text-sm font-medium text-charcoal">{label}</span>

      <div className="flex items-center gap-1">
        <div role="radiogroup" aria-label={label} className="inline-flex items-center">
          {[1, 2, 3, 4, 5].map((star) => {
            const active = star <= displayed;
            return (
              <motion.button
                key={star}
                type="button"
                role="radio"
                aria-checked={value === star}
                aria-label={`${star} star${star === 1 ? '' : 's'} — ${RATING_LABELS[star]}`}
                variants={starPopVariants}
                animate={lastPopped === star ? 'pop' : 'idle'}
                onAnimationComplete={() => {
                  if (lastPopped === star) setLastPopped(null);
                }}
                onMouseEnter={() => setHovered(star)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => {
                  setLastPopped(star);
                  onChange?.(star);
                }}
                className="flex h-[44px] w-[44px] items-center justify-center rounded-xl transition-colors hover:bg-amber-soft/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-burgundy"
              >
                <Star
                  aria-hidden="true"
                  className={cn(
                    iconSizeClasses[size],
                    'transition-colors duration-150',
                    active ? 'fill-amber text-amber' : 'fill-transparent text-charcoal-border',
                  )}
                />
              </motion.button>
            );
          })}
        </div>

        {showValue && (
          <span className="min-w-[54px] text-right text-xs font-medium text-charcoal-muted">
            {displayed > 0 ? RATING_LABELS[displayed] : 'Rate'}
          </span>
        )}
      </div>
    </div>
  );
}
