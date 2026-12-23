import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';

const PAGE_SIZE = 20;

/** A list that draws 20 rows at a time, so a long one stays light on a slow phone. */
export function PagedList<T>({
  items,
  className,
  children,
}: {
  items: T[];
  className?: string;
  children: (item: T) => ReactNode;
}) {
  const [shown, setShown] = useState(PAGE_SIZE);
  return (
    <div className={cn('long-list', className)}>
      {items.slice(0, shown).map(children)}
      {items.length > shown && (
        <div className="flex justify-center p-3">
          <Button variant="outline" onClick={() => setShown((count) => count + PAGE_SIZE)}>
            Show more ({items.length - shown} left)
          </Button>
        </div>
      )}
    </div>
  );
}
