import { useEffect, useState } from 'react';
import { Timestamp, collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { Card, EmptyState, ErrorState, Skeleton, StatusBadge } from '@/components/ui';
import { db } from '@/lib/firestore';
import { PagedList } from './PagedList';

interface ImageRow {
  id: string;
  hostelId: string;
  cloudinaryPublicId: string;
  status: string;
  expiresAtMs: number;
  deleteAttempts: number;
  lastError: string;
}

interface CleanupLogRow {
  id: string;
  type: string;
  attempted: number;
  deleted: number;
  failed: number;
  alerted: number;
  ranAtMs: number;
}

export function AdminStoragePage() {
  const [images, setImages] = useState<ImageRow[]>([]);
  const [logs, setLogs] = useState<CleanupLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [imgSnap, logSnap] = await Promise.all([
          getDocs(
            query(collection(db, 'foodImages'), orderBy('expiresAt', 'asc'), limit(50)),
          ).catch(() => null),
          getDocs(query(collection(db, 'cleanupLogs'), orderBy('ranAt', 'desc'), limit(20))).catch(
            () => null,
          ),
        ]);
        if (!active) return;

        setImages(
          imgSnap
            ? imgSnap.docs.map((d) => ({
                id: d.id,
                hostelId: String(d.data().hostelId ?? ''),
                cloudinaryPublicId: String(d.data().cloudinaryPublicId ?? ''),
                status: String(d.data().status ?? 'active'),
                expiresAtMs:
                  d.data().expiresAt instanceof Timestamp ? d.data().expiresAt.toMillis() : 0,
                deleteAttempts: Number(d.data().deleteAttempts ?? 0),
                lastError: String(d.data().lastError ?? ''),
              }))
            : [],
        );

        setLogs(
          logSnap
            ? logSnap.docs.map((d) => ({
                id: d.id,
                type: String(d.data().type ?? 'hourly_expiry'),
                attempted: Number(d.data().attempted ?? d.data().scanned ?? 0),
                deleted: Number(d.data().deleted ?? 0),
                failed: Number(d.data().failed ?? 0),
                alerted: Number(d.data().alerted ?? 0),
                ranAtMs: d.data().ranAt instanceof Timestamp ? d.data().ranAt.toMillis() : 0,
              }))
            : [],
        );
      } catch {
        if (active) setError('Could not load storage and cleanup logs.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  if (loading) return <Skeleton className="h-64 rounded-card" />;
  if (error) return <ErrorState description={error} />;

  const failedImages = images.filter((i) => i.status === 'delete_failed');

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h2 className="font-serif text-xl font-semibold text-charcoal">
          Failed deletions ({failedImages.length})
        </h2>
        {failedImages.length === 0 ? (
          <EmptyState
            title="Zero failed deletions"
            description="Every expired image is being purged cleanly within 72 hours."
          />
        ) : (
          <div className="space-y-2.5">
            {failedImages.map((img) => (
              <Card key={img.id} variant="flat" padding="sm" className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <code className="break-all text-xs font-medium text-charcoal">
                    {img.cloudinaryPublicId}
                  </code>
                  <StatusBadge tone="danger">
                    {img.deleteAttempts} attempt{img.deleteAttempts === 1 ? '' : 's'}
                  </StatusBadge>
                </div>
                <p className="text-xs text-danger-text">{img.lastError}</p>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-serif text-xl font-semibold text-charcoal">
          Active expiring images ({images.length})
        </h2>
        {images.length === 0 ? (
          <EmptyState
            title="No active images"
            description="Uploaded food photos appear here with their server-set 72-hour expiry time."
          />
        ) : (
          <Card variant="flat" padding="none" className="overflow-hidden">
            <PagedList className="divide-y divide-cream-border" items={images}>
              {(img) => (
                <div
                  key={img.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-charcoal">{img.hostelId}</p>
                    <code className="break-all text-charcoal-subtle">{img.cloudinaryPublicId}</code>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge tone={img.status === 'active' ? 'sage' : 'danger'}>
                      {img.status}
                    </StatusBadge>
                    <span className="tabular-nums text-charcoal-muted">
                      {img.expiresAtMs ? new Date(img.expiresAtMs).toLocaleString('en-IN') : '—'}
                    </span>
                  </div>
                </div>
              )}
            </PagedList>
          </Card>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-serif text-xl font-semibold text-charcoal">Cleanup run logs</h2>
        {logs.length === 0 ? (
          <EmptyState
            title="No cleanup runs logged yet"
            description="Hourly expiry and daily orphan reconciliation runs record summary counts here."
          />
        ) : (
          <Card
            variant="flat"
            padding="none"
            className="divide-y divide-cream-border overflow-hidden"
          >
            {logs.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone="info">{log.type}</StatusBadge>
                  <span className="tabular-nums text-charcoal-muted">
                    attempted {log.attempted} · deleted {log.deleted} · failed {log.failed}
                    {log.alerted > 0 ? ` · alerted ${log.alerted}` : ''}
                  </span>
                </div>
                <span className="tabular-nums text-charcoal-subtle">
                  {log.ranAtMs ? new Date(log.ranAtMs).toLocaleString('en-IN') : '—'}
                </span>
              </div>
            ))}
          </Card>
        )}
      </section>
    </div>
  );
}
