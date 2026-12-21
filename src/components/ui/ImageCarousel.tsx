import { useCallback, useEffect, useRef, useState } from 'react';
import { BadgeCheck, ChevronLeft, ChevronRight, ImageOff } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface CarouselPhoto {
  id: string;
  url: string;
  alt: string;
  uploadedAgo?: string;
  uploaderNickname?: string;
  verified?: boolean;
}

export interface ImageCarouselProps {
  images: CarouselPhoto[];
  aspectClassName?: string;
  className?: string;
  emptyLabel?: string;
}

/**
 * Swipe-native image carousel using CSS scroll-snap for 60 fps mobile performance.
 * Keeps photos unobstructed by placing metadata and dot indicators cleanly below the frame.
 */
export function ImageCarousel({
  images,
  aspectClassName = 'aspect-[16/10]',
  className,
  emptyLabel = 'No food photos uploaded for this meal yet.',
}: ImageCarouselProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [failedIds, setFailedIds] = useState<Set<string>>(() => new Set());

  const scrollToSlide = useCallback(
    (index: number) => {
      const el = scrollerRef.current;
      if (!el) return;
      const clamped = Math.max(0, Math.min(index, images.length - 1));
      el.scrollTo({ left: clamped * el.clientWidth, behavior: 'smooth' });
      setActiveIndex(clamped);
    },
    [images.length],
  );

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;

    const onScroll = () => {
      if (el.clientWidth === 0) return;
      const next = Math.round(el.scrollLeft / el.clientWidth);
      if (next !== activeIndex && next >= 0 && next < images.length) {
        setActiveIndex(next);
      }
    };

    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [activeIndex, images.length]);

  if (images.length === 0) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center rounded-card border border-dashed border-charcoal-border bg-cream-deep/60 px-6 text-center',
          aspectClassName,
          className,
        )}
      >
        <ImageOff className="mb-2 h-7 w-7 text-charcoal-subtle" aria-hidden="true" />
        <p className="max-w-xs text-sm text-charcoal-muted">{emptyLabel}</p>
      </div>
    );
  }

  const activeImage = images[activeIndex];
  const hasFooterMeta =
    images.length > 1 || Boolean(activeImage?.uploaderNickname || activeImage?.uploadedAgo);

  return (
    <div className={cn('overflow-hidden rounded-card bg-white shadow-card', className)}>
      <div className="relative bg-cream-deep">
        <div
          ref={scrollerRef}
          tabIndex={0}
          role="region"
          aria-roledescription="carousel"
          aria-label="Food photos"
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') {
              e.preventDefault();
              scrollToSlide(activeIndex + 1);
            } else if (e.key === 'ArrowLeft') {
              e.preventDefault();
              scrollToSlide(activeIndex - 1);
            }
          }}
          className="no-scrollbar flex w-full snap-x snap-mandatory overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-burgundy"
        >
          {images.map((image, idx) => (
            <div
              key={image.id}
              className={cn(
                'relative w-full shrink-0 snap-center overflow-hidden',
                aspectClassName,
              )}
              role="group"
              aria-roledescription="slide"
              aria-label={`${idx + 1} of ${images.length}`}
            >
              {failedIds.has(image.id) ? (
                <div className="flex h-full w-full flex-col items-center justify-center bg-cream-deep text-charcoal-muted">
                  <ImageOff className="mb-1.5 h-6 w-6" aria-hidden="true" />
                  <span className="text-xs">Photo unavailable or expired</span>
                </div>
              ) : (
                <img
                  src={image.url}
                  alt={image.alt}
                  loading={idx === 0 ? 'eager' : 'lazy'}
                  onError={() =>
                    setFailedIds((prev) => {
                      const next = new Set(prev);
                      next.add(image.id);
                      return next;
                    })
                  }
                  className="h-full w-full object-cover"
                />
              )}
            </div>
          ))}
        </div>

        {/* Slide counter pill */}
        {images.length > 1 && (
          <div
            aria-hidden="true"
            className="absolute right-3 top-3 rounded-full bg-charcoal/80 px-2.5 py-1 text-xs font-medium tabular-nums text-white"
          >
            {activeIndex + 1}/{images.length}
          </div>
        )}

        {/* Desktop prev/next controls (44px hit targets) */}
        {images.length > 1 && (
          <>
            <button
              type="button"
              disabled={activeIndex === 0}
              onClick={() => scrollToSlide(activeIndex - 1)}
              aria-label="Previous photo"
              className="absolute left-2 top-1/2 hidden h-[44px] w-[44px] -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-charcoal shadow-card transition-opacity hover:bg-white disabled:pointer-events-none disabled:opacity-0 sm:flex"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              disabled={activeIndex === images.length - 1}
              onClick={() => scrollToSlide(activeIndex + 1)}
              aria-label="Next photo"
              className="absolute right-2 top-1/2 hidden h-[44px] w-[44px] -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-charcoal shadow-card transition-opacity hover:bg-white disabled:pointer-events-none disabled:opacity-0 sm:flex"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}
      </div>

      {hasFooterMeta && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-1.5 text-xs text-charcoal-muted">
          <div className="flex min-w-0 items-center gap-1.5 font-medium text-charcoal">
            {activeImage?.uploaderNickname && (
              <span className="truncate">{activeImage.uploaderNickname}</span>
            )}
            {activeImage?.verified && (
              <BadgeCheck
                className="h-3.5 w-3.5 shrink-0 text-sage"
                aria-label="Verified student"
              />
            )}
            {activeImage?.uploadedAgo && (
              <span className="tabular-nums font-normal text-charcoal-subtle">
                · {activeImage.uploadedAgo}
              </span>
            )}
          </div>

          {images.length > 1 && (
            <div className="flex items-center" role="group" aria-label="Choose photo">
              {images.map((image, idx) => (
                <button
                  key={image.id}
                  type="button"
                  onClick={() => scrollToSlide(idx)}
                  aria-label={`Go to photo ${idx + 1}`}
                  aria-current={idx === activeIndex ? 'true' : undefined}
                  className="flex h-[44px] min-w-[32px] items-center justify-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-burgundy"
                >
                  <span
                    className={cn(
                      'h-2 rounded-full transition-transform duration-150',
                      idx === activeIndex ? 'w-5 bg-burgundy' : 'w-2 bg-charcoal-border',
                    )}
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
