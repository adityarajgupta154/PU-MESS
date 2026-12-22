import type { ReactNode } from 'react';

interface PageMotionProps {
  children: ReactNode;
  className?: string;
}

/** Static wrapper (animations intentionally removed per owner decision in DECISIONS.md). */
export function PageMotion({ children, className }: PageMotionProps) {
  return <div className={className}>{children}</div>;
}
