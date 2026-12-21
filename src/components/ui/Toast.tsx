import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { cn } from '@/lib/cn';
import { EDITORIAL_EASE } from '@/components/motion/presets';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: number;
  title: string;
  description?: string;
  tone: ToastTone;
}

interface ToastContextValue {
  showToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: number) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const toastMeta: Record<ToastTone, { icon: ReactNode; classes: string }> = {
  success: {
    icon: <CheckCircle2 className="h-5 w-5 text-sage" aria-hidden="true" />,
    classes: 'bg-white border border-sage-border text-charcoal',
  },
  error: {
    icon: <XCircle className="h-5 w-5 text-danger" aria-hidden="true" />,
    classes: 'bg-white border border-danger-border text-charcoal',
  },
  warning: {
    icon: <AlertTriangle className="h-5 w-5 text-warning" aria-hidden="true" />,
    classes: 'bg-white border border-warning-border text-charcoal',
  },
  info: {
    icon: <Info className="h-5 w-5 text-info" aria-hidden="true" />,
    classes: 'bg-white border border-info-border text-charcoal',
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = nextId.current++;
      setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
      window.setTimeout(() => dismissToast(id), 4200);
    },
    [dismissToast],
  );

  return (
    <ToastContext.Provider value={{ showToast, dismissToast }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed bottom-20 left-1/2 z-[60] flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 flex-col gap-2 lg:bottom-6 lg:left-auto lg:right-6 lg:translate-x-0"
      >
        <AnimatePresence initial={false}>
          {toasts.map((item) => (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.18, ease: EDITORIAL_EASE }}
              className={cn(
                'pointer-events-auto flex items-start gap-3 rounded-xl px-4 py-3 shadow-elevated',
                toastMeta[item.tone].classes,
              )}
              role={item.tone === 'error' ? 'alert' : 'status'}
            >
              <span className="mt-0.5 shrink-0">{toastMeta[item.tone].icon}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-charcoal">{item.title}</p>
                {item.description && (
                  <p className="mt-0.5 text-xs text-charcoal-muted">{item.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(item.id)}
                aria-label="Dismiss notification"
                className="-mr-2 -mt-1.5 flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg text-charcoal-muted hover:text-charcoal"
              >
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
}
