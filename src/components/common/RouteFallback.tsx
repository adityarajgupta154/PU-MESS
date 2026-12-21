import { Suspense, type ReactNode } from 'react';
import { Skeleton } from '@/components/ui';

function RouteSkeleton() {
  return (
    <div role="status" aria-label="Loading page" className="space-y-4 py-6">
      <Skeleton className="h-9 w-56" />
      <Skeleton className="h-4 w-72 max-w-full" />
      <Skeleton className="h-44 w-full rounded-card" />
    </div>
  );
}

export function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<RouteSkeleton />}>{children}</Suspense>;
}
