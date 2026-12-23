import { useEffect, useState } from 'react';
import { Timestamp, collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { Card, EmptyState, ErrorState, Skeleton, StatusBadge } from '@/components/ui';
import { db } from '@/lib/firestore';
import { useAuth } from '@/features/auth/AuthContext';

interface AuditRow {
  id: string;
  action: string;
  actorRole: string;
  summary: string;
  timestampMs: number;
}

export function AdminOverviewPage() {
  const { profile } = useAuth();
  const isSuper = profile?.role === 'super_admin';
  const isMod = profile?.role === 'moderator' || isSuper;

  const [stats, setStats] = useState({
    hostels: 0,
    openReports: 0,
    pendingStudents: 0,
    failedDeletes: 0,
  });
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [hostelsSnap, reportsSnap, usersSnap, failedImgSnap, logsSnap] = await Promise.all([
          getDocs(query(collection(db, 'hostels'), where('active', '==', true))).catch(() => null),
          isMod
            ? getDocs(query(collection(db, 'reports'), where('status', '==', 'open'))).catch(
                () => null,
              )
            : Promise.resolve(null),
          isMod
            ? getDocs(
                query(collection(db, 'users'), where('verificationStatus', '==', 'pending')),
              ).catch(() => null)
            : Promise.resolve(null),
          isSuper
            ? getDocs(
                query(collection(db, 'foodImages'), where('status', '==', 'delete_failed')),
              ).catch(() => null)
            : Promise.resolve(null),
          isSuper
            ? getDocs(
                query(collection(db, 'auditLogs'), orderBy('timestamp', 'desc'), limit(12)),
              ).catch(() => null)
            : Promise.resolve(null),
        ]);

        if (!active) return;
        setStats({
          hostels: hostelsSnap?.size ?? 0,
          openReports: reportsSnap?.size ?? 0,
          pendingStudents: usersSnap?.size ?? 0,
          failedDeletes: failedImgSnap?.size ?? 0,
        });

        setLogs(
          logsSnap
            ? logsSnap.docs.map((d) => ({
                id: d.id,
                action: String(d.data().action ?? ''),
                actorRole: String(d.data().actorRole ?? ''),
                summary: String(d.data().summary ?? ''),
                timestampMs:
                  d.data().timestamp instanceof Timestamp ? d.data().timestamp.toMillis() : 0,
              }))
            : [],
        );
      } catch {
        if (active) setError('Could not load admin overview.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [isMod, isSuper]);

  if (loading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24 rounded-card" />
        ))}
      </div>
    );
  }

  if (error) return <ErrorState description={error} />;

  const cards = [
    { label: 'Active hostels', value: stats.hostels },
    { label: 'Open reports', value: stats.openReports },
    { label: 'Pending students', value: stats.pendingStudents },
    { label: 'Failed image deletes', value: stats.failedDeletes },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((item) => (
          <Card key={item.label} variant="flat" padding="md">
            <p className="text-xs font-medium text-charcoal-muted">{item.label}</p>
            <p className="mt-1 font-serif text-3xl font-semibold tabular-nums text-charcoal">
              {item.value}
            </p>
          </Card>
        ))}
      </div>

      {isSuper && (
        <section className="space-y-3">
          <h2 className="font-serif text-xl font-semibold text-charcoal">Recent audit logs</h2>
          {logs.length === 0 ? (
            <EmptyState
              title="No audit entries yet"
              description="Admin actions such as menu updates, moderation, and role changes appear here."
            />
          ) : (
            <Card
              variant="flat"
              padding="none"
              className="divide-y divide-cream-border overflow-hidden"
            >
              {logs.map((row) => (
                <div
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge tone="neutral">{row.action}</StatusBadge>
                      <span className="text-xs text-charcoal-subtle">{row.actorRole}</span>
                    </div>
                    <p className="text-xs text-charcoal-muted">{row.summary}</p>
                  </div>
                  <span className="text-xs tabular-nums text-charcoal-subtle">
                    {row.timestampMs ? new Date(row.timestampMs).toLocaleString('en-IN') : '—'}
                  </span>
                </div>
              ))}
            </Card>
          )}
        </section>
      )}
    </div>
  );
}
