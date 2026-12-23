import { useCallback, useEffect, useState } from 'react';
import { collection, getDocs, query } from 'firebase/firestore';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
  StatusBadge,
  useToast,
} from '@/components/ui';
import { db } from '@/lib/firestore';
import { toSafeAuthError } from '@/features/auth/validators';
import type { Hostel } from '@/types/domain';
import { adminUpdateHostelFn } from './adminCallables';

export function AdminHostelsPage() {
  const { showToast } = useToast();
  const [hostels, setHostels] = useState<Hostel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const snap = await getDocs(query(collection(db, 'hostels')));
      const rows: Hostel[] = snap.docs
        .map((d) => ({
          id: d.id,
          name: String(d.data().name ?? d.id),
          category: d.data().category === 'girls' ? ('girls' as const) : ('boys' as const),
          isPG: Boolean(d.data().isPG),
          active: d.data().active !== false,
          sortOrder: Number(d.data().sortOrder ?? 999),
        }))
        .sort((a, b) => a.category.localeCompare(b.category) || a.sortOrder - b.sortOrder);
      setHostels(rows);
    } catch {
      setError('Could not load hostels.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleActive(hostel: Hostel) {
    setBusyId(hostel.id);
    try {
      await adminUpdateHostelFn({ hostelId: hostel.id, active: !hostel.active });
      showToast({
        tone: 'success',
        title: `${hostel.name} ${hostel.active ? 'disabled' : 'enabled'}`,
      });
      await load();
    } catch (err) {
      showToast({ tone: 'error', title: 'Update failed', description: toSafeAuthError(err) });
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <Skeleton className="h-64 rounded-card" />;
  if (error) return <ErrorState description={error} onRetry={() => void load()} />;
  if (hostels.length === 0) {
    return (
      <EmptyState
        title="No hostels seeded"
        description="Run scripts/seedHostels.mjs to populate the 40 locked hostels."
      />
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-charcoal-muted">
        Total {hostels.length} hostels ({hostels.filter((h) => h.category === 'boys').length} boys,{' '}
        {hostels.filter((h) => h.category === 'girls').length} girls). Stable slug IDs stay intact.
      </p>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {hostels.map((h) => (
          <Card
            key={h.id}
            variant="flat"
            padding="sm"
            className="flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-sm font-medium text-charcoal">{h.name}</span>
                {h.isPG && <StatusBadge tone="amber">PG</StatusBadge>}
              </div>
              <p className="text-xs capitalize text-charcoal-subtle">
                {h.category} · <code>{h.id}</code>
              </p>
            </div>
            <Button
              size="sm"
              variant={h.active ? 'outline' : 'secondary'}
              loading={busyId === h.id}
              onClick={() => void toggleActive(h)}
            >
              {h.active ? 'Disable' : 'Enable'}
            </Button>
          </Card>
        ))}
      </div>
    </div>
  );
}
