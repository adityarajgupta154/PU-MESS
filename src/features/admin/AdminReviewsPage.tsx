import { useCallback, useEffect, useState } from 'react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { Eye, EyeOff, Trash2 } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
  StatusBadge,
  useToast,
} from '@/components/ui';
import { db } from '@/lib/firebase';
import { toSafeAuthError } from '@/features/auth/validators';
import { adminModerateReviewFn } from './adminCallables';

interface AdminReviewRow {
  id: string;
  hostelId: string;
  authorNickname: string;
  overall: number;
  comment: string;
  status: string;
}

export function AdminReviewsPage() {
  const { showToast } = useToast();
  const [rows, setRows] = useState<AdminReviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const snap = await getDocs(
        query(collection(db, 'foodReviews'), orderBy('createdAt', 'desc'), limit(40)),
      );
      setRows(
        snap.docs.map((d) => ({
          id: d.id,
          hostelId: String(d.data().hostelId ?? ''),
          authorNickname: String(d.data().authorNickname ?? 'Student'),
          overall: Number(d.data().overall ?? 0),
          comment: String(d.data().comment ?? ''),
          status: String(d.data().status ?? 'visible'),
        })),
      );
    } catch {
      setError('Could not load reviews.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function moderate(reviewId: string, action: 'hide' | 'restore' | 'delete') {
    setBusyId(reviewId);
    try {
      await adminModerateReviewFn({ reviewId, action });
      showToast({
        tone: 'success',
        title: `Review ${action === 'delete' ? 'deleted' : `${action}d`}`,
      });
      await load();
    } catch (err) {
      showToast({ tone: 'error', title: 'Action failed', description: toSafeAuthError(err) });
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <Skeleton className="h-64 rounded-card" />;
  if (error) return <ErrorState description={error} onRetry={() => void load()} />;
  if (rows.length === 0) {
    return (
      <EmptyState title="No reviews yet" description="Recent student reviews will appear here." />
    );
  }

  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <Card key={r.id} variant="flat" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <strong className="text-charcoal">{r.authorNickname}</strong>
              <span className="text-xs text-charcoal-muted">{r.hostelId}</span>
              <span className="text-xs font-semibold tabular-nums text-amber-text">
                {r.overall.toFixed(1)} ★
              </span>
            </div>
            <StatusBadge tone={r.status === 'visible' ? 'sage' : 'danger'}>{r.status}</StatusBadge>
          </div>
          {r.comment && <p className="text-sm text-charcoal-muted">{r.comment}</p>}
          <div className="flex flex-wrap gap-2">
            {r.status === 'visible' ? (
              <Button
                size="sm"
                variant="outline"
                loading={busyId === r.id}
                leftIcon={<EyeOff className="h-4 w-4" />}
                onClick={() => void moderate(r.id, 'hide')}
              >
                Hide
              </Button>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                loading={busyId === r.id}
                leftIcon={<Eye className="h-4 w-4" />}
                onClick={() => void moderate(r.id, 'restore')}
              >
                Restore
              </Button>
            )}
            <Button
              size="sm"
              variant="danger"
              loading={busyId === r.id}
              leftIcon={<Trash2 className="h-4 w-4" />}
              onClick={() => void moderate(r.id, 'delete')}
            >
              Delete
            </Button>
          </div>
        </Card>
      ))}
    </div>
  );
}
