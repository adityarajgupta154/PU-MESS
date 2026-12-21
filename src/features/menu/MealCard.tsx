import { Link } from 'react-router-dom';
import { ChevronRight, Clock, Star, UtensilsCrossed } from 'lucide-react';
import { Card, MealStatusBadge, StatusBadge } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { DailyMenu, MealType } from '@/types/domain';
import { MEAL_LABELS, buildMenuId, formatTimeWindow } from './istTime';

interface MealCardProps {
  dateKey: string;
  hostelId: string;
  mealType: MealType;
  menu: DailyMenu | undefined;
  coverPhotoUrl: string | undefined;
  startTime: string;
  endTime: string;
  isCurrent: boolean;
  isNext: boolean;
}

const MEAL_BG_TINT: Record<MealType, string> = {
  breakfast: 'bg-amber-soft text-amber-text',
  lunch: 'bg-burgundy-soft text-burgundy',
  evening_snacks: 'bg-cream-deep text-charcoal-muted',
  dinner: 'bg-sage-soft text-sage-text',
};

export function MealCard({
  dateKey,
  hostelId,
  mealType,
  menu,
  coverPhotoUrl,
  startTime,
  endTime,
  isCurrent,
  isNext,
}: MealCardProps) {
  const menuId = menu?.id ?? buildMenuId(dateKey, hostelId, mealType);
  const label = MEAL_LABELS[mealType];
  const photoUrl = coverPhotoUrl ?? menu?.officialImageUrl;
  const hasRatings = Boolean(menu && menu.ratingCount > 0);

  return (
    <Link
      to={`/menu/${menuId}`}
      className="group block h-full rounded-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-burgundy"
    >
      <Card
        variant={isCurrent ? 'emphasized' : 'elevated'}
        padding="none"
        interactive
        className="flex h-full flex-col overflow-hidden"
      >
        {/* Photo slot (large 16:10 food-first crop) */}
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-cream-deep">
          {photoUrl ? (
            <img
              src={photoUrl}
              alt={`${label} at your hostel`}
              loading={isCurrent ? 'eager' : 'lazy'}
              className="h-full w-full object-cover transition-transform duration-300 ease-editorial group-hover:scale-[1.03]"
            />
          ) : (
            <div
              className={cn(
                'flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center',
                MEAL_BG_TINT[mealType],
              )}
            >
              <UtensilsCrossed className="h-7 w-7 opacity-80" aria-hidden="true" />
              <span className="text-xs font-medium opacity-85">
                {menu ? 'No student photo yet' : 'Menu not published yet'}
              </span>
            </div>
          )}

          {/* Contextual timing pill */}
          {isCurrent && (
            <div className="absolute left-3 top-3">
              <StatusBadge tone="burgundy" className="bg-burgundy text-white shadow-card">
                Serving now
              </StatusBadge>
            </div>
          )}
          {!isCurrent && isNext && (
            <div className="absolute left-3 top-3">
              <StatusBadge tone="neutral" className="bg-white/95 text-charcoal shadow-card">
                Next up
              </StatusBadge>
            </div>
          )}
        </div>

        {/* Details */}
        <div className="flex flex-1 flex-col justify-between gap-4 p-4 sm:p-5">
          <div className="space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-serif text-xl font-semibold text-charcoal">{label}</h2>
                <p className="mt-0.5 inline-flex items-center gap-1 text-xs tabular-nums text-charcoal-muted">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  {formatTimeWindow(startTime, endTime)}
                </p>
              </div>
              {menu ? (
                <MealStatusBadge status={menu.status} />
              ) : (
                <StatusBadge tone="neutral">Pending</StatusBadge>
              )}
            </div>

            {menu && menu.foodItems.length > 0 ? (
              <p className="line-clamp-2 text-sm leading-relaxed text-charcoal-muted">
                {menu.foodItems.join(' · ')}
              </p>
            ) : (
              <p className="text-sm text-charcoal-subtle">
                Dish list hasn’t been posted yet today.
              </p>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-cream-border pt-3">
            {hasRatings && menu ? (
              <div className="inline-flex items-center gap-1.5 text-sm">
                <Star className="h-4 w-4 fill-amber text-amber" aria-hidden="true" />
                <span className="font-semibold tabular-nums text-charcoal">
                  {menu.ratingAvg.toFixed(1)}
                </span>
                <span className="text-xs tabular-nums text-charcoal-muted">
                  ({menu.ratingCount} review{menu.ratingCount === 1 ? '' : 's'})
                </span>
              </div>
            ) : (
              <span className="text-xs text-charcoal-subtle">No ratings yet</span>
            )}

            <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-burgundy">
              View
              <ChevronRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
            </span>
          </div>
        </div>
      </Card>
    </Link>
  );
}
