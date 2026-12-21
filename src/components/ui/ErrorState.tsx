import type { ReactNode } from 'react';
import { AlertCircle, RefreshCw, WifiOff } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from './Button';

export interface ErrorStateProps {
  title?: string;
  description: string;
  offline?: boolean;
  onRetry?: () => void;
  retryLabel?: string;
  action?: ReactNode;
  className?: string;
}

export function ErrorState({
  title,
  description,
  offline = false,
  onRetry,
  retryLabel = 'Try again',
  action,
  className,
}: ErrorStateProps) {
  const resolvedTitle = title ?? (offline ? 'You appear to be offline' : 'Something went wrong');

  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center rounded-card px-6 py-10 text-center',
        offline
          ? 'border border-warning-border bg-warning-soft'
          : 'border border-danger-border bg-danger-soft',
        className,
      )}
    >
      <div
        className={cn(
          'mb-4 flex h-12 w-12 items-center justify-center rounded-2xl',
          offline ? 'bg-white text-warning-text' : 'bg-white text-danger-text',
        )}
        aria-hidden="true"
      >
        {offline ? <WifiOff className="h-6 w-6" /> : <AlertCircle className="h-6 w-6" />}
      </div>
      <h3 className="font-serif text-lg font-semibold text-charcoal">{resolvedTitle}</h3>
      <p
        className={cn(
          'mt-1.5 max-w-sm text-sm leading-relaxed',
          offline ? 'text-warning-text' : 'text-danger-text',
        )}
      >
        {description}
      </p>
      {(onRetry || action) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {onRetry && (
            <Button
              variant={offline ? 'outline' : 'danger'}
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={onRetry}
            >
              {retryLabel}
            </Button>
          )}
          {action}
        </div>
      )}
    </div>
  );
}
