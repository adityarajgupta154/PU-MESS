import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Camera,
  ChevronRight,
  Clock,
  MessageSquare,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { Card, MealStatusBadge, StatusBadge } from '@/components/ui';
import { cn } from '@/lib/cn';
import { buildCloudinarySrcSet, buildCloudinaryUrl } from '@/lib/cloudinaryUrl';
import { VoteReactionBar } from '@/features/reviews/VoteReactionBar';
import type { DailyMenu, MealType } from '@/types/domain';
import { MEAL_LABELS, buildMenuId, formatTimeWindow } from './istTime';
import { computeMealVerdict } from './verdict';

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
  const hasActivePhoto = Boolean(coverPhotoUrl);
  const [imgStage, setImgStage] = useState<'optimized' | 'raw' | 'failed'>('optimized');

  useEffect(() => {
    setImgStage('optimized');
  }, [photoUrl]);

  const optimizedUrl = photoUrl ? buildCloudinaryUrl(photoUrl, 800) : '';
  const hasOptimizedVariant = Boolean(photoUrl && optimizedUrl !== photoUrl);
  const resolvedSrc = imgStage === 'optimized' ? optimizedUrl : (photoUrl ?? '');
  const resolvedSrcSet =
    imgStage === 'optimized' && photoUrl ? buildCloudinarySrcSet(photoUrl) : undefined;
  const likeCount = menu?.likeCount ?? 0;
  const dislikeCount = menu?.dislikeCount ?? 0;
  const commentCount = menu?.commentCount ?? 0;
  const verdict = computeMealVerdict(menu);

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
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-cream-deep">
          {photoUrl && imgStage !== 'failed' ? (
            <img
              src={resolvedSrc}
              srcSet={resolvedSrcSet}
              sizes={resolvedSrcSet ? '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw' : undefined}
              alt={`${label} at your hostel`}
              loading={isCurrent ? 'eager' : 'lazy'}
              decoding="async"
              onError={() => {
                if (imgStage === 'optimized' && hasOptimizedVariant) {
                  setImgStage('raw');
                } else {
                  setImgStage('failed');
                }
              }}
              className="h-full w-full object-cover transition-transform duration-300 ease-editorial group-hover:scale-[1.03]"
            />
          ) : (
            <div
              className={cn(
                'flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center',
                MEAL_BG_TINT[mealType],
              )}
            >
              <Camera className="h-7 w-7 opacity-80" aria-hidden="true" />
              <span className="text-xs font-medium opacity-90">
                No photo yet. Be the first to upload.
              </span>
            </div>
          )}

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

        <div className="flex flex-1 flex-col justify-between gap-4 p-4 sm:p-5">
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-serif text-xl font-semibold text-charcoal">{label}</h2>
                <p className="mt-0.5 inline-flex items-center gap-1 text-xs tabular-nums text-charcoal-muted">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  {formatTimeWindow(startTime, endTime)}
                </p>
              </div>
              {menu?.status && menu.status !== 'scheduled' ? (
                <MealStatusBadge status={menu.status} />
              ) : (
                <StatusBadge tone={verdict.tone}>{verdict.label}</StatusBadge>
              )}
            </div>

            {menu && menu.foodItems.length > 0 ? (
              <p className="line-clamp-2 text-sm leading-relaxed text-charcoal-muted">
                {menu.foodItems.join(' · ')}
              </p>
            ) : hasActivePhoto ? (
              <p className="text-xs text-charcoal-muted">
                Uploaded by <strong className="text-charcoal">{menu?.activePhotoUploaderNickname ?? 'Student'}</strong>
              </p>
            ) : (
              <p className="text-xs text-charcoal-subtle">
                {isCurrent
                  ? 'Window open — share the plate photo for your hostel.'
                  : `Upload window: ${formatTimeWindow(startTime, endTime)} IST`}
              </p>
            )}
          </div>

          <div className="space-y-2.5 border-t border-cream-border pt-3">
            {hasActivePhoto && (
              <VoteReactionBar likeCount={likeCount} dislikeCount={dislikeCount} compact />
            )}
            <div className="flex items-center justify-between gap-2">
              {hasActivePhoto ? (
                <div className="inline-flex items-center gap-3 text-xs tabular-nums text-charcoal-muted">
                  <span className="inline-flex items-center gap-1 font-semibold text-sage-text">
                    <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                    {likeCount}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-burgundy">
                    <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
                    {dislikeCount}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    {commentCount}
                  </span>
                </div>
              ) : (
                <span className="text-xs text-charcoal-subtle">No photo yet</span>
              )}

              <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-burgundy">
                {hasActivePhoto ? 'Vote' : 'Open'}
                <ChevronRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
              </span>
            </div>
          </div>
        </div>
      </Card>
    </Link>
  );
}
