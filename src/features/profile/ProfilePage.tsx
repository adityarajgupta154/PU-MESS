import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Timestamp, collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { Building2, ChevronRight, Settings, ShieldCheck } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  Skeleton,
  StatusBadge,
  VerificationBadge,
} from '@/components/ui';
import { PageMotion } from '@/components/motion/PageMotion';
import { db } from '@/lib/firebase';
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

export function ProfilePage() {
  const { profile } = useAuth();
  const [comments, setComments] = useState<MyCommentSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!profile?.uid) return;
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const snap = await getDocs(
          query(
            collection(db, 'photoComments'),
            where('uid', '==', profile!.uid),
            orderBy('createdAt', 'desc'),
            limit(20),
          ),
        );
        if (!active) return;
        setComments(
          snap.docs.map((d) => ({
            id: d.id,
            slotId: String(d.data().slotId ?? ''),
            comment: String(d.data().comment ?? ''),
            status: String(d.data().status ?? 'visible'),
            createdAtMs:
              d.data().createdAt instanceof Timestamp ? d.data().createdAt.toMillis() : 0,
          })),
        );
      } catch {
        if (active) setComments([]);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [profile]);

  const hostelName = resolveHostelName(profile?.hostelId);
  const isAdminRole =
    profile && ['moderator', 'hostel_admin', 'super_admin'].includes(profile.role);

  return (
    <PageMotion className="mx-auto max-w-2xl space-y-6">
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
            className="flex min-h-[44px] items-center justify-between rounded-xl border border-burgundy-border bg-burgundy-soft px-4 py-2.5 text-sm font-medium text-burgundy hover:opacity-90"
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
        <h2 className="font-serif text-2xl font-semibold text-charcoal">Your recent comments</h2>
        {loading ? (
          <Skeleton className="h-32 w-full rounded-card" />
        ) : comments.length === 0 ? (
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
          <div className="space-y-2.5">
            {comments.map((item) => (
              <Link key={item.id} to={`/menu/${item.slotId}`} className="block">
                <Card variant="flat" padding="sm" interactive className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-charcoal-muted">{item.slotId}</span>
                    {item.status === 'hidden' && (
                      <StatusBadge tone="danger">Hidden</StatusBadge>
                    )}
                  </div>
                  <p className="line-clamp-2 text-sm text-charcoal">{item.comment}</p>
                  <p className="text-[11px] tabular-nums text-charcoal-subtle">
                    {item.createdAtMs
                      ? new Date(item.createdAtMs).toLocaleDateString('en-IN')
                      : ''}
                  </p>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </section>
    </PageMotion>
  );
}
