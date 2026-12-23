import { useCallback, useEffect, useState } from 'react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { Check, EyeOff, Trash2 } from 'lucide-react';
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
import { callFreeApi } from '@/lib/apiClient';
import { adminResolveReportFn } from './adminCallables';
import { PagedList } from './PagedList';

interface ReportRow {
  id: string;
  targetType: 'review' | 'image';
  targetId: string;
  hostelId: string;
  reason: string;
  note: string;
  status: string;
}

export function AdminReportsPage() {
  const { showToast } = useToast();
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const snap = await getDocs(
        query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(50)),
      );
      setRows(
        snap.docs.map((d) => ({
          id: d.id,
          targetType: d.data().targetType === 'image' ? 'image' : 'review',
          targetId: String(d.data().targetId ?? ''),
          hostelId: String(d.data().hostelId ?? ''),
          reason: String(d.data().reason ?? ''),
          note: String(d.data().note ?? ''),
          status: String(d.data().status ?? 'open'),
        })),
      );
    } catch {
      setError('Could not load reports queue.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function resolve(
    reportId: string,
    action: 'dismiss' | 'hide_target' | 'delete_target',
    row?: ReportRow,
  ) {
    setBusyId(reportId);
    try {
      if (row?.targetType === 'image' && (action === 'hide_target' || action === 'delete_target')) {
        await callFreeApi('/api/delete-photo', {
          photoId: row.targetId,
          mode: action === 'hide_target' ? 'hide' : 'delete',
        });
        showToast({ tone: 'success', title: 'Photo removed & slot reopened' });
      } else {
        await adminResolveReportFn({ reportId, action });
        showToast({ tone: 'success', title: 'Report updated' });
      }
      await load();
    } catch (err) {
      showToast({ tone: 'error', title: 'Action failed', description: toSafeAuthError(err) });
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <Skeleton className="h-56 rounded-card" />;
  if (error) return <ErrorState description={error} onRetry={() => void load()} />;
  if (rows.length === 0) {
    return (
      <EmptyState
        title="Reports queue is clear"
        description="Student reports for misleading photos or abusive reviews appear here."
      />
    );
  }

  return (
    <PagedList className="space-y-3" items={rows}>
      {(row) => (
        <Card key={row.id} variant="flat" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <StatusBadge tone="amber">{row.targetType}</StatusBadge>
              <strong className="text-charcoal">{row.reason}</strong>
              <span className="text-xs text-charcoal-subtle">{row.hostelId}</span>
            </div>
            <StatusBadge tone={row.status === 'open' ? 'danger' : 'sage'}>{row.status}</StatusBadge>
          </div>
          {row.note && <p className="text-sm text-charcoal-muted">{row.note}</p>}
          <p className="text-xs text-charcoal-subtle">
            Target ID: <code className="break-all">{row.targetId}</code>
          </p>
          {row.status === 'open' && (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                loading={busyId === row.id}
                leftIcon={<Check className="h-4 w-4" />}
                onClick={() => void resolve(row.id, 'dismiss')}
              >
                Dismiss
              </Button>
              <Button
                size="sm"
                variant="outline"
                loading={busyId === row.id}
                leftIcon={<EyeOff className="h-4 w-4" />}
                onClick={() => void resolve(row.id, 'hide_target', row)}
              >
                Hide content
              </Button>
              <Button
                size="sm"
                variant="danger"
                loading={busyId === row.id}
                leftIcon={<Trash2 className="h-4 w-4" />}
                onClick={() => void resolve(row.id, 'delete_target', row)}
              >
                Delete content
              </Button>
            </div>
          )}
        </Card>
      )}
    </PagedList>
  );
}
