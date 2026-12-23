import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Timestamp, collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { Building2, ChevronRight, RefreshCw, Settings, ShieldCheck } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
  StatusBadge,
  VerificationBadge,
} from '@/components/ui';
import { db } from '@/lib/firestore';
import { isScreenFresh, readScreen, saveScreen } from '@/lib/screenCache';
import { ROUTES } from '@/lib/constants';
import { useAuth } from '@/features/auth/AuthContext';
import { resolveHostelName } from '@/features/hostels/useHostels';

interface MyCommentSummary {
  id: string;
  slotId: string;
  comment: string;
  status: string;
  createdAtMs: number;
}

const PROFILE_LOAD_TIMEOUT_MS = 8000;

function mapFirestoreError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  if (import.meta.env.DEV) {
    console.error('[ProfilePage comments error]', { code, err });
  }
  if (code === 'permission-denied') {
    return 'You do not have permission to view these comments right now. Try signing in again.';
  }
  if (code === 'failed-precondition') {
    return 'Comments index is still building. Please retry in a minute.';
  }
  if (code === 'unavailable' || code === 'deadline-exceeded') {
    return 'Network is slow or offline. Check your connection and tap Retry.';
  }
  return 'Could not load your recent comments right now. Please tap Retry.';
}

export function ProfilePage() {
  const { authReady, profile } = useAuth();
  const screenKey = `my-comments:${profile?.uid}`;
  const [comments, setComments] = useState(() => readScreen<MyCommentSummary[]>(screenKey));
  const [loading, setLoading] = useState(!comments);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  const loadComments = useCallback(async (uid: string) => {
    setError(null);

    let timer: number | undefined;
    try {
      const fetchPromise = getDocs(
        query(
          collection(db, 'photoComments'),
          where('uid', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(10),
        ),
      );
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => {
          reject(Object.assign(new Error('Request timed out'), { code: 'deadline-exceeded' }));
        }, PROFILE_LOAD_TIMEOUT_MS);
      });

      const snap = await Promise.race([fetchPromise, timeoutPromise]);
      const next: MyCommentSummary[] = snap.docs.map((d) => ({
        id: d.id,
        slotId: String(d.data().slotId ?? ''),
        comment: String(d.data().comment ?? ''),
        status: String(d.data().status ?? 'visible'),
        createdAtMs: d.data().createdAt instanceof Timestamp ? d.data().createdAt.toMillis() : 0,
      }));
      setComments(next);
      saveScreen(`my-comments:${uid}`, next);
    } catch (err) {
      setError(mapFirestoreError(err));
    } finally {
      if (timer) window.clearTimeout(timer);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!profile?.uid) {
      setLoading(false);
      return;
    }
    if (retryKey === 0 && isScreenFresh(screenKey)) return;
    void loadComments(profile.uid);
  }, [authReady, profile?.uid, loadComments, retryKey, screenKey]);

  const hostelName = resolveHostelName(profile?.hostelId);
  const isAdminRole =
    profile && ['moderator', 'hostel_admin', 'super_admin'].includes(profile.role);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <h1 className="font-serif text-3xl font-semibold text-charcoal">
              {profile?.nickname ?? 'Student'}
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              {profile && <VerificationBadge status={profile.verificationStatus} />}
              {isAdminRole && <StatusBadge tone="burgundy">{profile.role}</StatusBadge>}
            </div>
          </div>
          <Link to={ROUTES.settings}>
            <Button variant="outline" size="sm" leftIcon={<Settings className="h-4 w-4" />}>
              Settings
            </Button>
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-cream px-4 py-3 text-sm text-charcoal">
          <Building2 className="h-4 w-4 text-burgundy" aria-hidden="true" />
          <span className="font-medium">{hostelName}</span>
          <span className="text-xs text-charcoal-subtle">
            · Email &amp; enrollment kept private
          </span>
        </div>

        {isAdminRole && (
          <Link
            to={ROUTES.adminOverview}
            className="flex min-h-[44px] items-center justify-between rounded-xl border border-burgundy-border bg-burgundy-soft px-4 py-2.5 text-sm font-medium text-burgundy hover:bg-burgundy-soft/80"
          >
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Open admin console
            </span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
      </Card>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-serif text-2xl font-semibold text-charcoal">Your recent comments</h2>
          {!loading && profile?.uid && (
            <button
              type="button"
              onClick={() => setRetryKey((k) => k + 1)}
              aria-label="Refresh recent comments"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-charcoal-muted hover:bg-cream-deep hover:text-burgundy"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Refresh</span>
            </button>
          )}
        </div>

        {loading ? (
          <Skeleton className="h-32 w-full rounded-card" />
        ) : error ? (
          <ErrorState
            title="Could not load comments"
            description={error}
            onRetry={() => setRetryKey((k) => k + 1)}
          />
        ) : !comments?.length ? (
          <EmptyState
            title="No comments yet"
            description="Vote Like or Dislike and leave a quick comment on today’s meal photo."
            action={
              <Link to={ROUTES.dashboard}>
                <Button variant="secondary">View today’s meals</Button>
              </Link>
            }
          />
        ) : (
          <div className="long-list space-y-2.5">
            {comments.map((item) => (
              <Link key={item.id} to={`/menu/${item.slotId}`} className="block">
                <Card variant="flat" padding="sm" className="space-y-1.5 hover:border-burgundy/50">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-charcoal-muted">{item.slotId}</span>
                    {item.status === 'hidden' && <StatusBadge tone="danger">Hidden</StatusBadge>}
                  </div>
                  <p className="line-clamp-2 text-sm text-charcoal">{item.comment}</p>
                  <p className="text-[11px] tabular-nums text-charcoal-subtle">
                    {item.createdAtMs ? new Date(item.createdAtMs).toLocaleDateString('en-IN') : ''}
                  </p>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
