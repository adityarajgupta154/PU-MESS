import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Timestamp, collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { Building2, ChevronRight, Settings, ShieldCheck, Star } from 'lucide-react';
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
import { MEAL_LABELS } from '@/features/menu/istTime';
import type { MealType } from '@/types/domain';

interface MyReviewSummary {
  id: string;
  menuId: string;
  mealType: MealType;
  overall: number;
  comment: string;
  status: string;
  createdAtMs: number;
}

export function ProfilePage() {
  const { profile } = useAuth();
  const [reviews, setReviews] = useState<MyReviewSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!profile?.uid) return;
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const snap = await getDocs(
          query(
            collection(db, 'foodReviews'),
            where('uid', '==', profile!.uid),
            orderBy('createdAt', 'desc'),
            limit(20),
          ),
        );
        if (!active) return;
        setReviews(
          snap.docs.map((d) => ({
            id: d.id,
            menuId: String(d.data().menuId ?? ''),
            mealType: (d.data().mealType as MealType) ?? 'lunch',
            overall: Number(d.data().overall ?? 0),
            comment: String(d.data().comment ?? ''),
            status: String(d.data().status ?? 'visible'),
            createdAtMs:
              d.data().createdAt instanceof Timestamp ? d.data().createdAt.toMillis() : 0,
          })),
        );
      } catch {
        if (active) setReviews([]);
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
        <h2 className="font-serif text-2xl font-semibold text-charcoal">Your recent reviews</h2>
        {loading ? (
          <Skeleton className="h-32 w-full rounded-card" />
        ) : reviews.length === 0 ? (
          <EmptyState
            title="No reviews yet"
            description="Rate today’s meal on the dashboard to help your hostel decide whether to walk down."
            action={
              <Link to={ROUTES.dashboard}>
                <Button variant="secondary">View today’s menu</Button>
              </Link>
            }
          />
        ) : (
          <div className="space-y-2.5">
            {reviews.map((review) => (
              <Link key={review.id} to={`/menu/${review.menuId}`} className="block">
                <Card variant="flat" padding="sm" interactive className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-charcoal">
                      {MEAL_LABELS[review.mealType]}
                    </span>
                    <div className="flex items-center gap-2">
                      {review.status === 'hidden' && (
                        <StatusBadge tone="danger">Hidden</StatusBadge>
                      )}
                      <span className="inline-flex items-center gap-1 text-sm font-semibold tabular-nums text-charcoal">
                        <Star className="h-3.5 w-3.5 fill-amber text-amber" aria-hidden="true" />
                        {review.overall.toFixed(1)}
                      </span>
                    </div>
                  </div>
                  {review.comment && (
                    <p className="line-clamp-2 text-xs text-charcoal-muted">{review.comment}</p>
                  )}
                  <p className="text-[11px] tabular-nums text-charcoal-subtle">
                    {review.createdAtMs
                      ? new Date(review.createdAtMs).toLocaleDateString('en-IN')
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
