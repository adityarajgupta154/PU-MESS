import {
  forwardRef,
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  leftIcon?: ReactNode;
  rightSlot?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, helperText, error, leftIcon, rightSlot, className, id, type = 'text', ...props },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const helperId = `${inputId}-helper`;
  const errorId = `${inputId}-error`;
  const [showPassword, setShowPassword] = useState(false);

  const isPassword = type === 'password';
  const resolvedType = isPassword && showPassword ? 'text' : type;

  return (
    <div className="flex w-full flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-charcoal">
          {label}
          {props.required && (
            <span className="ml-0.5 text-danger" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}

      <div className="relative flex items-center">
        {leftIcon && (
          <span
            className="pointer-events-none absolute left-3.5 inline-flex text-charcoal-subtle"
            aria-hidden="true"
          >
            {leftIcon}
          </span>
        )}

        <input
          ref={ref}
          id={inputId}
          type={resolvedType}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? errorId : helperText ? helperId : undefined}
          className={cn(
            'min-h-[44px] w-full rounded-xl border bg-white px-3.5 py-2.5 text-base text-charcoal lg:text-sm placeholder:text-charcoal-subtle transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-0 disabled:cursor-not-allowed disabled:bg-cream-deep disabled:text-charcoal-subtle',
            error
              ? 'border-danger focus-visible:outline-danger'
              : 'border-charcoal-border hover:border-charcoal-subtle focus-visible:border-burgundy focus-visible:outline-burgundy/40',
            Boolean(leftIcon) && 'pl-10',
            (isPassword || Boolean(rightSlot)) && 'pr-11',
            className,
          )}
          {...props}
        />

        {isPassword ? (
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            className="absolute right-0.5 flex h-[44px] w-[44px] items-center justify-center rounded-xl text-charcoal-muted transition-colors hover:text-charcoal"
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        ) : (
          rightSlot && <div className="absolute right-2 flex items-center">{rightSlot}</div>
        )}
      </div>

      {error ? (
        <p id={errorId} role="alert" className="text-xs font-medium text-danger-text">
          {error}
        </p>
      ) : (
        helperText && (
          <p id={helperId} className="text-xs text-charcoal-muted">
            {helperText}
          </p>
        )
      )}
    </div>
  );
});

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  helperText?: string;
  error?: string;
  showCount?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, helperText, error, showCount = false, maxLength, value, className, id, ...props },
  ref,
) {
  const generatedId = useId();
  const textareaId = id ?? generatedId;
  const helperId = `${textareaId}-helper`;
  const errorId = `${textareaId}-error`;
  const currentLength = typeof value === 'string' ? value.length : 0;

  return (
    <div className="flex w-full flex-col gap-1.5">
      {label && (
        <div className="flex items-baseline justify-between gap-2">
          <label htmlFor={textareaId} className="text-sm font-medium text-charcoal">
            {label}
          </label>
          {showCount && maxLength && (
            <span className="text-xs tabular-nums text-charcoal-subtle">
              {currentLength}/{maxLength}
            </span>
          )}
        </div>
      )}

      <textarea
        ref={ref}
        id={textareaId}
        maxLength={maxLength}
        value={value}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={error ? errorId : helperText ? helperId : undefined}
        className={cn(
          'min-h-[104px] w-full resize-y rounded-xl border bg-white px-3.5 py-2.5 text-base text-charcoal lg:text-sm placeholder:text-charcoal-subtle transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-0 disabled:cursor-not-allowed disabled:bg-cream-deep',
          error
            ? 'border-danger focus-visible:outline-danger'
            : 'border-charcoal-border hover:border-charcoal-subtle focus-visible:border-burgundy focus-visible:outline-burgundy/40',
          className,
        )}
        {...props}
      />

      {error ? (
        <p id={errorId} role="alert" className="text-xs font-medium text-danger-text">
          {error}
        </p>
      ) : (
        helperText && (
          <p id={helperId} className="text-xs text-charcoal-muted">
            {helperText}
          </p>
        )
      )}
    </div>
  );
});
