import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCheck, CheckCircle2, XCircle } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
  StatusBadge,
  useToast,
} from '@/components/ui';
import { callFreeApi } from '@/lib/apiClient';
import { toSafeAuthError } from '@/features/auth/validators';
import { resolveHostelName } from '@/features/hostels/useHostels';
import { PagedList } from './PagedList';

interface PendingRow {
  uid: string;
  fullName: string;
  nickname: string;
  email: string;
  enrollmentNumber: string;
  hostelId: string;
  isDuplicateFlagged: boolean;
}

interface DuplicateAlert {
  id: string;
  enrollmentNumber: string;
  attemptedByUid: string;
  existingOwnerUid: string;
}

export function AdminApprovalsPage() {
  const { showToast } = useToast();
  const [pending, setPending] = useState<PendingRow[]>([]);
  const [alerts, setAlerts] = useState<DuplicateAlert[]>([]);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await callFreeApi<{ pending: PendingRow[]; alerts: DuplicateAlert[] }>(
        '/api/admin-approvals',
        { action: 'pending_queue' },
      );
      setPending(data.pending);
      setAlerts(data.alerts);
      setSelected(new Set());
    } catch (err) {
      setError(toSafeAuthError(err, 'Could not load pending approvals.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function toggleOne(uid: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  }

  async function approve(uids: string[]) {
    if (uids.length === 0) return;
    setBusy(true);
    try {
      await callFreeApi('/api/admin-approvals', {
        action: uids.length > 1 ? 'bulk_approve' : 'approve',
        uids,
      });
      showToast({
        tone: 'success',
        title: `Approved ${uids.length} account${uids.length === 1 ? '' : 's'}`,
      });
      await load();
    } catch (err) {
      showToast({ tone: 'error', title: 'Approval failed', description: toSafeAuthError(err) });
    } finally {
      setBusy(false);
    }
  }

  async function reject(uid: string) {
    setBusy(true);
    try {
      await callFreeApi('/api/admin-approvals', {
        action: 'reject',
        uid,
        reason: 'Enrollment could not be confirmed.',
      });
      showToast({ tone: 'info', title: 'Account rejected & reset to incomplete' });
      await load();
    } catch (err) {
      showToast({ tone: 'error', title: 'Reject failed', description: toSafeAuthError(err) });
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Skeleton className="h-56 rounded-card" />;
  if (error) return <ErrorState description={error} onRetry={() => void load()} />;

  return (
    <div className="space-y-5">
      {alerts.length > 0 && (
        <Card variant="tinted" className="space-y-2 border border-warning-border">
          <div className="flex items-center gap-2 text-sm font-semibold text-warning-text">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            <span>Duplicate or suspicious enrollment attempts ({alerts.length})</span>
          </div>
          <ul className="space-y-1 text-xs text-charcoal-muted">
            {alerts.map((a) => (
              <li key={a.id}>
                Enrollment <strong className="text-charcoal">{a.enrollmentNumber}</strong> tried by{' '}
                <code>{a.attemptedByUid}</code> (already linked to <code>{a.existingOwnerUid}</code>
                )
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif text-xl font-semibold text-charcoal">
          Pending first-year approvals ({pending.length})
        </h2>
        {selected.size > 0 && (
          <Button
            size="sm"
            loading={busy}
            leftIcon={<CheckCheck className="h-4 w-4" />}
            onClick={() => void approve(Array.from(selected))}
          >
            Approve selected ({selected.size})
          </Button>
        )}
      </div>

      {pending.length === 0 ? (
        <EmptyState
          title="No pending approvals"
          description="New first-year Google accounts waiting for enrollment verification will appear here."
        />
      ) : (
        <PagedList className="space-y-3" items={pending}>
          {(row) => (
            <Card
              key={row.uid}
              variant="flat"
              className="flex flex-wrap items-center justify-between gap-3"
            >
              <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={selected.has(row.uid)}
                  onChange={() => toggleOne(row.uid)}
                  className="mt-1 h-5 w-5 rounded border-charcoal-border accent-burgundy"
                />
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Link
                      to={`/admin/students/${row.uid}`}
                      className="font-semibold text-burgundy hover:underline"
                    >
                      {row.fullName || row.nickname}
                    </Link>
                    <span className="text-xs text-charcoal-muted">({row.nickname})</span>
                    {row.enrollmentNumber && (
                      <StatusBadge tone={row.isDuplicateFlagged ? 'danger' : 'neutral'}>
                        {row.enrollmentNumber}
                        {row.isDuplicateFlagged ? ' · Duplicate!' : ''}
                      </StatusBadge>
                    )}
                  </div>
                  <p className="truncate text-xs text-charcoal-muted">
                    {row.email} · {row.hostelId ? resolveHostelName(row.hostelId) : 'No hostel yet'}
                  </p>
                </div>
              </label>

              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  loading={busy}
                  leftIcon={<CheckCircle2 className="h-4 w-4" />}
                  onClick={() => void approve([row.uid])}
                >
                  Approve
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  loading={busy}
                  leftIcon={<XCircle className="h-4 w-4" />}
                  onClick={() => void reject(row.uid)}
                >
                  Reject
                </Button>
              </div>
            </Card>
          )}
        </PagedList>
      )}
    </div>
  );
}
