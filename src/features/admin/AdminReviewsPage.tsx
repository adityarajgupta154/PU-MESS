import { useCallback, useEffect, useState } from 'react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { Trash2 } from 'lucide-react';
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
import { callFreeApi } from '@/lib/apiClient';
import { toSafeAuthError } from '@/features/auth/validators';
import { PagedList } from './PagedList';

interface AdminPhotoRow {
  id: string;
  hostelId: string;
  authorNickname: string;
  likeCount: number;
  dislikeCount: number;
  commentCount: number;
  reportCount: number;
  status: string;
}

export function AdminReviewsPage() {
  const { showToast } = useToast();
  const [rows, setRows] = useState<AdminPhotoRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const snap = await getDocs(
        query(collection(db, 'foodImages'), orderBy('uploadedAt', 'desc'), limit(40)),
      );
      setRows(
        snap.docs.map((d) => ({
          id: d.id,
          hostelId: String(d.data().hostelId ?? ''),
          authorNickname: String(d.data().authorNickname ?? 'Student'),
          likeCount: Number(d.data().likeCount ?? 0),
          dislikeCount: Number(d.data().dislikeCount ?? 0),
          commentCount: Number(d.data().commentCount ?? 0),
          reportCount: Number(d.data().reportCount ?? 0),
          status: String(d.data().status ?? 'active'),
        })),
      );
    } catch {
      setError('Could not load uploaded photos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function hidePhoto(photoId: string) {
    setBusyId(photoId);
    try {
      await callFreeApi('/api/delete-photo', { photoId, mode: 'hide' });
      showToast({
        tone: 'success',
        title: 'Photo hidden & slot reopened',
        description: 'Uploader is prevented from re-uploading to that slot.',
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
      <EmptyState
        title="No photos uploaded yet"
        description="Recent student meal photos and vote counts will appear here."
      />
    );
  }

  return (
    <PagedList className="space-y-3" items={rows}>
      {(r) => (
        <Card key={r.id} variant="flat" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <strong className="text-charcoal">{r.authorNickname}</strong>
              <span className="text-xs text-charcoal-muted">{r.hostelId}</span>
            </div>
            <StatusBadge tone={r.status === 'active' ? 'sage' : 'danger'}>{r.status}</StatusBadge>
          </div>
          <p className="text-xs tabular-nums text-charcoal-muted">
            Likes: {r.likeCount} · Dislikes: {r.dislikeCount} · Comments: {r.commentCount} ·
            Reports: {r.reportCount}
          </p>
          {r.status === 'active' && (
            <Button
              size="sm"
              variant="danger"
              loading={busyId === r.id}
              leftIcon={<Trash2 className="h-4 w-4" />}
              onClick={() => void hidePhoto(r.id)}
            >
              Hide photo &amp; reopen slot
            </Button>
          )}
        </Card>
      )}
    </PagedList>
  );
}
