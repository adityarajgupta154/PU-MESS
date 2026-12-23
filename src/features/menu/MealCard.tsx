import { memo, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  MessageSquare,
  Star,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { preloadOnIntent } from '@/app/pages';
import { MealStatusBadge } from '@/components/ui';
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
  breakfast: 'bg-[#FBF0E2] text-[#784A1A]',
  lunch: 'bg-[#F8E8EC] text-[#7D1E28]',
  dinner: 'bg-[#E6F0EA] text-[#2F5235]',
};

function badgeStyle(tone: string): string {
  if (tone === 'sage') return 'border-[#C6DBC9] bg-[#E5F1E7] text-[#2F5235]';
  if (tone === 'danger') return 'border-[#EAC2C1] bg-[#FBECEB] text-[#831F1E]';
  return 'border-[#EBD4B4] bg-[#FBEAD6] text-[#7A4E16]';
}

export const MealCard = memo(function MealCard({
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
  const isAvailableBadge = menu?.status === 'available';

  return (
    <Link
      to={`/menu/${menuId}`}
      {...preloadOnIntent('/menu')}
      className="group block h-full min-w-0 rounded-[22px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-burgundy"
    >
      <div
        className={cn(
          'flex h-full flex-col overflow-hidden rounded-[22px] border bg-white hover:border-[#8A1E25]/50',
          isCurrent ? 'border-2 border-[#8A1E25]' : 'border-[#EDE4D8]',
        )}
      >
        {/* Image / pastel tint header: hidden on mobile when empty so all 3 meals fit cleanly */}
        <div
          className={cn(
            'relative aspect-[16/10] w-full overflow-hidden bg-cream-deep',
            !hasActivePhoto && !photoUrl && 'hidden sm:block',
          )}
        >
          {photoUrl && imgStage !== 'failed' ? (
            <img
              src={resolvedSrc}
              srcSet={resolvedSrcSet}
              sizes={
                resolvedSrcSet
                  ? '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw'
                  : undefined
              }
              alt={`${label} at your hostel`}
              width={800}
              height={500}
              loading={isCurrent ? 'eager' : 'lazy'}
              decoding="async"
              onError={() => {
                if (imgStage === 'optimized' && hasOptimizedVariant) {
                  setImgStage('raw');
                } else {
                  setImgStage('failed');
                }
              }}
              className="h-full w-full object-cover"
            />
          ) : (
            <div
              className={cn(
                'flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center',
                MEAL_BG_TINT[mealType],
              )}
            >
              <Camera className="h-7 w-7 opacity-85" aria-hidden="true" />
              <span className="text-[12.5px] font-medium">
                No photo yet. Be the first to upload.
              </span>
            </div>
          )}

          {isCurrent && (
            <div className="absolute left-1/2 top-2.5 -translate-x-1/2">
              <span className="inline-flex items-center rounded-full bg-[#8A1E25] px-3 py-0.5 text-[11.5px] font-semibold text-white">
                Serving now
              </span>
            </div>
          )}
          {!isCurrent && isNext && (
            <div className="absolute left-1/2 top-2.5 -translate-x-1/2">
              <span className="inline-flex items-center rounded-full border border-[#E5DDD2] bg-white px-3 py-0.5 text-[11.5px] font-semibold text-[#292724]">
                Next up
              </span>
            </div>
          )}
        </div>

        {/* Details body */}
        <div className="flex flex-1 flex-col justify-between gap-2.5 p-4 sm:gap-3.5 sm:p-5">
          <div className="space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-sans text-[1.15rem] font-extrabold leading-tight text-[#1F1C19] sm:font-serif sm:text-[1.25rem] sm:font-semibold">
                {label}
              </h2>
              {menu?.status && menu.status !== 'scheduled' && menu.status !== 'available' ? (
                <MealStatusBadge status={menu.status} />
              ) : isAvailableBadge ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#C6DBC9] bg-[#E5F1E7] px-2.5 py-0.5 text-[11.5px] font-medium text-[#2F5235]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Available</span>
                </span>
              ) : (
                <span
                  className={cn(
                    'inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium',
                    badgeStyle(verdict.tone),
                  )}
                >
                  {verdict.label}
                </span>
              )}
            </div>

            <p className="inline-flex items-center gap-1 text-[12.5px] tabular-nums text-[#3D3732]">
              <Clock className="h-3.5 w-3.5 text-[#5E544B]" aria-hidden="true" />
              {formatTimeWindow(startTime, endTime)}
            </p>

            {menu && menu.foodItems.length > 0 ? (
              <p className="line-clamp-2 text-[13px] leading-relaxed text-[#575049]">
                {menu.foodItems.join(' · ')}
              </p>
            ) : hasActivePhoto ? null : (
              <p className="text-[12px] text-[#575049]">
                Upload window: {formatTimeWindow(startTime, endTime)} IST
              </p>
            )}

            {hasActivePhoto && (
              <div className="min-w-0 text-[12.5px] text-[#575049]">
                <p className="flex flex-wrap items-center gap-x-2">
                  <span>
                    Photo by{' '}
                    <strong className="text-[#1F1C19]">
                      {menu?.activePhotoUploaderNickname ?? 'Student'}
                    </strong>
                  </span>
                  {menu?.uploaderReview && (
                    <span className="inline-flex items-center gap-1 font-semibold tabular-nums text-[#1F1C19]">
                      <Star className="h-3.5 w-3.5 fill-amber text-amber" aria-hidden="true" />
                      {menu.uploaderReview.overall.toFixed(1)}
                      <span className="sr-only">out of 5</span>
                    </span>
                  )}
                </p>
                {menu?.uploaderReview?.snippet && (
                  <p className="line-clamp-1 break-words text-[13px] text-[#1F1C19]">
                    “{menu.uploaderReview.snippet}”
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2 border-t border-[#EFE8DE] pt-2.5">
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
                <span className="text-[12.5px] text-[#6B6259]">No photo yet</span>
              )}

              <span className="inline-flex items-center gap-0.5 text-[13px] font-bold text-[#7A1E25]">
                {hasActivePhoto ? 'Vote' : 'Open'}
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
});
