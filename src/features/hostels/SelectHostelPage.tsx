import { useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Search, X } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Skeleton,
  StatusBadge,
  useToast,
} from '@/components/ui';
import { PageMotion } from '@/components/motion/PageMotion';
import { ROUTES } from '@/lib/constants';
import { cn } from '@/lib/cn';
import { useAuth } from '@/features/auth/AuthContext';
import { toSafeAuthError } from '@/features/auth/validators';
import type { HostelCategory } from '@/types/domain';
import { filterHostels, getHostelCooldownStatus, HOSTEL_CHANGE_COOLDOWN_DAYS } from './hostelData';
import { saveUserHostel, useHostelsByCategory } from './useHostels';

export function SelectHostelPage() {
  const [searchParams] = useSearchParams();
  const rawCategory = searchParams.get('category');
  const category: HostelCategory | null =
    rawCategory === 'boys' || rawCategory === 'girls' ? rawCategory : null;

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const navigate = useNavigate();
  const { showToast } = useToast();
  const { profile, reloadProfile } = useAuth();

  const { hostels, loading, error, reload } = useHostelsByCategory(category ?? 'boys');

  const filtered = useMemo(() => {
    if (!category) return [];
    return filterHostels(hostels, category, searchQuery);
  }, [hostels, category, searchQuery]);

  if (!category) {
    return <Navigate to={ROUTES.selectCategory} replace />;
  }

  async function handleConfirm() {
    if (!selectedId || !category || !profile || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await saveUserHostel({
        uid: profile.uid,
        nickname: profile.nickname,
        hostelCategory: category,
        hostelId: selectedId,
      });
      await reloadProfile();
      showToast({
        tone: 'success',
        title: 'Hostel saved',
        description: 'You can change your hostel once every 30 days in Settings.',
      });
      navigate(ROUTES.dashboard, { replace: true });
      return;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      const cooldown = getHostelCooldownStatus(
        profile.hostelChangedAt ?? null,
        HOSTEL_CHANGE_COOLDOWN_DAYS,
      );

      let title = 'Could not save hostel';
      let description = toSafeAuthError(err, 'Please try again in a moment.');

      if (code === 'permission-denied') {
        if (!cooldown.canChange && cooldown.nextEligibleDate) {
          const nextDate = new Intl.DateTimeFormat('en-IN', {
            timeZone: 'Asia/Kolkata',
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          }).format(cooldown.nextEligibleDate);
          title = '30-day hostel lock active';
          description = `You can change your hostel again on ${nextDate} (${cooldown.daysRemaining} day${cooldown.daysRemaining === 1 ? '' : 's'} remaining).`;
        } else {
          description =
            'Permission denied. Make sure the latest firestore.rules are published and the selected hostel is active and matches your category.';
        }
      } else if (code === 'unavailable' || code === 'deadline-exceeded') {
        description = 'Network error while saving hostel. Check your connection and try again.';
      }

      showToast({
        tone: 'error',
        title,
        description,
      });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <PageMotion className="mx-auto max-w-2xl space-y-5 pb-28 pt-2">
      <Link
        to={ROUTES.selectCategory}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-charcoal-muted hover:text-burgundy"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Change category
      </Link>

      <header className="space-y-1.5">
        <h1 className="font-serif text-3xl font-semibold tracking-[-0.02em] text-charcoal">
          Select your {category === 'boys' ? 'boys' : 'girls'} hostel
        </h1>
        <p className="text-sm text-charcoal-muted">
          Menus, photos, and reviews stay separated by hostel so you always see your own mess.
        </p>
      </header>

      <Input
        type="search"
        placeholder="Search by bhawan name (e.g. Shastri, Sarojini, PG)…"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        leftIcon={<Search className="h-4 w-4" />}
        aria-label="Search hostels"
        rightSlot={
          searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="flex h-[36px] w-[36px] items-center justify-center rounded-lg text-charcoal-muted hover:bg-cream hover:text-charcoal"
            >
              <X className="h-4 w-4" />
            </button>
          ) : undefined
        }
      />

      {loading ? (
        <div className="space-y-2.5" role="status" aria-label="Loading hostels">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="h-[56px] w-full rounded-xl" />
          ))}
        </div>
      ) : error ? (
        <ErrorState description={error} onRetry={() => void reload()} />
      ) : hostels.length === 0 ? (
        <EmptyState
          title="Hostel list not seeded yet"
          description="Ask an admin to run the 40-hostel seed script (scripts/seedHostels.mjs) before selecting a hostel."
          action={
            <Button variant="secondary" onClick={() => void reload()}>
              Retry
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No matching hostels"
          description={`No ${category} hostel matches “${searchQuery.trim()}”.`}
          action={
            <Button variant="secondary" onClick={() => setSearchQuery('')}>
              Clear search
            </Button>
          }
        />
      ) : (
        <Card
          variant="flat"
          padding="none"
          className="divide-y divide-cream-border overflow-hidden"
        >
          <ul role="listbox" aria-label={`${category} hostels`}>
            {filtered.map((hostel) => {
              const isSelected = selectedId === hostel.id;
              return (
                <li key={hostel.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => setSelectedId(hostel.id)}
                    className={cn(
                      'flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors',
                      isSelected
                        ? 'bg-burgundy-soft text-burgundy-text'
                        : 'bg-white text-charcoal hover:bg-cream',
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="truncate text-sm font-medium sm:text-base">
                        {hostel.name}
                      </span>
                      {hostel.isPG && <StatusBadge tone="amber">PG</StatusBadge>}
                    </div>

                    <span
                      className={cn(
                        'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors',
                        isSelected
                          ? 'border-burgundy bg-burgundy text-white'
                          : 'border-charcoal-border bg-white',
                      )}
                      aria-hidden="true"
                    >
                      {isSelected && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {/* Sticky confirm bar */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-cream-border bg-white/95 px-4 py-3 backdrop-blur pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          <p className="truncate text-sm text-charcoal-muted">
            {selectedId
              ? (filtered.find((h) => h.id === selectedId)?.name ?? 'Hostel selected')
              : 'Tap a hostel to continue'}
          </p>
          <Button size="lg" disabled={!selectedId} loading={saving} onClick={handleConfirm}>
            Confirm hostel
          </Button>
        </div>
      </div>
    </PageMotion>
  );
}
