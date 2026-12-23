import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  ImageOff,
  Maximize2,
  RefreshCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { buildCloudinarySrcSet, buildCloudinaryUrl } from '@/lib/cloudinaryUrl';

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
 * Tap any photo to open a full-screen viewer with native pinch-zoom + 2x toggle.
 * Uses Cloudinary f_auto,q_auto responsive widths automatically.
 */
type ImageLoadStage = 'optimized' | 'raw' | 'failed';

function withRetryParam(url: string, retryCount: number): string {
  if (retryCount <= 0) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}_r=${retryCount}`;
}

export function ImageCarousel({
  images,
  aspectClassName = 'aspect-[16/10]',
  className,
  emptyLabel = 'No food photos uploaded for this meal yet.',
}: ImageCarouselProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [stages, setStages] = useState<Record<string, ImageLoadStage>>({});
  const [retries, setRetries] = useState<Record<string, number>>({});
  const [lightboxRawFallback, setLightboxRawFallback] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);

  const imagesSignature = images.map((img) => `${img.id}:${img.url}`).join('|');

  // Reset fallback/error state whenever a new photo URL arrives.
  useEffect(() => {
    setStages({});
    setRetries({});
    setLightboxRawFallback(false);
  }, [imagesSignature]);

  const scrollToSlide = useCallback(
    (index: number) => {
      const el = scrollerRef.current;
      if (!el) return;
      const clamped = Math.max(0, Math.min(index, images.length - 1));
      el.scrollTo({ left: clamped * el.clientWidth, behavior: 'auto' });
      setActiveIndex(clamped);
    },
    [images.length],
  );

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || el.children.length < 2) return;

    // The slide that fills most of the carousel is the active one.
    const slides = [...el.children];
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActiveIndex(slides.indexOf(entry.target));
        }
      },
      { root: el, threshold: 0.6 },
    );
    slides.forEach((slide) => observer.observe(slide));
    return () => observer.disconnect();
  }, [imagesSignature]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxOpen(false);
        setZoomed(false);
      } else if (e.key === 'ArrowRight') {
        scrollToSlide(activeIndex + 1);
        setZoomed(false);
      } else if (e.key === 'ArrowLeft') {
        scrollToSlide(activeIndex - 1);
        setZoomed(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen, activeIndex, scrollToSlide]);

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
    <>
      <div
        className={cn(
          'overflow-hidden rounded-card border border-cream-border bg-white',
          className,
        )}
      >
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
            {images.map((image, idx) => {
              const stage: ImageLoadStage = stages[image.id] ?? 'optimized';
              const retryCount = retries[image.id] ?? 0;
              const optimizedUrl = buildCloudinaryUrl(image.url, 800);
              const hasOptimizedVariant = optimizedUrl !== image.url;
              const resolvedSrc = withRetryParam(
                stage === 'optimized' ? optimizedUrl : image.url,
                retryCount,
              );
              const resolvedSrcSet =
                stage === 'optimized' && retryCount === 0
                  ? buildCloudinarySrcSet(image.url)
                  : undefined;

              return (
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
                  {stage === 'failed' ? (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-cream-deep px-4 text-center text-charcoal-muted">
                      <ImageOff className="h-6 w-6" aria-hidden="true" />
                      <span className="text-xs">Photo unavailable or expired</span>
                      <button
                        type="button"
                        onClick={() => {
                          setRetries((prev) => ({
                            ...prev,
                            [image.id]: (prev[image.id] ?? 0) + 1,
                          }));
                          setStages((prev) => ({ ...prev, [image.id]: 'raw' }));
                        }}
                        className="mt-1 inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-cream-border bg-white px-3.5 text-xs font-semibold text-burgundy shadow-card hover:bg-burgundy-soft"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Tap to retry</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveIndex(idx);
                        setZoomed(false);
                        setLightboxRawFallback(stage === 'raw');
                        setLightboxOpen(true);
                      }}
                      aria-label="Open full-screen photo viewer"
                      className="group relative block h-full w-full cursor-zoom-in"
                    >
                      <img
                        src={resolvedSrc}
                        srcSet={resolvedSrcSet}
                        sizes={resolvedSrcSet ? '(max-width: 768px) 100vw, 768px' : undefined}
                        alt={image.alt}
                        width={800}
                        height={500}
                        loading={idx === 0 ? 'eager' : 'lazy'}
                        decoding="async"
                        onError={() => {
                          setStages((prev) => {
                            const current = prev[image.id] ?? 'optimized';
                            if (current === 'optimized' && hasOptimizedVariant) {
                              return { ...prev, [image.id]: 'raw' };
                            }
                            return { ...prev, [image.id]: 'failed' };
                          });
                        }}
                        className="h-full w-full object-cover"
                      />
                      <span
                        aria-hidden="true"
                        className="absolute bottom-2.5 right-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-charcoal/80 text-white"
                      >
                        <Maximize2 className="h-4 w-4" />
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {images.length > 1 && (
            <div
              aria-hidden="true"
              className="absolute right-3 top-3 rounded-full bg-charcoal/80 px-2.5 py-1 text-xs font-medium tabular-nums text-white"
            >
              {activeIndex + 1}/{images.length}
            </div>
          )}

          {images.length > 1 && (
            <>
              <button
                type="button"
                disabled={activeIndex === 0}
                onClick={() => scrollToSlide(activeIndex - 1)}
                aria-label="Previous photo"
                className="absolute left-2 top-1/2 hidden h-[44px] w-[44px] -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-charcoal shadow-card hover:bg-white disabled:pointer-events-none disabled:opacity-0 sm:flex"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                disabled={activeIndex === images.length - 1}
                onClick={() => scrollToSlide(activeIndex + 1)}
                aria-label="Next photo"
                className="absolute right-2 top-1/2 hidden h-[44px] w-[44px] -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-charcoal shadow-card hover:bg-white disabled:pointer-events-none disabled:opacity-0 sm:flex"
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
                        'h-2 rounded-full',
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

      {/* Full-screen viewer with native pinch-zoom + 2x toggle, in <body> to cover the navigation */}
      {lightboxOpen &&
        activeImage &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Full-screen food photo"
            className="fixed inset-0 z-50 flex flex-col bg-charcoal/95 text-white"
          >
            <div className="flex items-center justify-between px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
              <span className="text-xs font-medium tabular-nums text-white/80">
                {activeIndex + 1} / {images.length} · Pinch or tap zoom
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setZoomed((z) => !z)}
                  aria-label={zoomed ? 'Zoom out' : 'Zoom in'}
                  className="flex h-[44px] w-[44px] items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
                >
                  {zoomed ? <ZoomOut className="h-5 w-5" /> : <ZoomIn className="h-5 w-5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLightboxOpen(false);
                    setZoomed(false);
                  }}
                  aria-label="Close photo viewer"
                  className="flex h-[44px] w-[44px] items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div
              className="flex flex-1 items-center justify-center overflow-auto p-3 pb-[max(1rem,env(safe-area-inset-bottom))]"
              style={{ touchAction: 'pinch-zoom pan-x pan-y' }}
            >
              <img
                src={
                  lightboxRawFallback ? activeImage.url : buildCloudinaryUrl(activeImage.url, 1200)
                }
                alt={activeImage.alt}
                onError={() => {
                  if (!lightboxRawFallback) setLightboxRawFallback(true);
                }}
                onClick={() => setZoomed((z) => !z)}
                className={cn(
                  'max-h-full max-w-full select-none rounded-lg object-contain',
                  zoomed ? 'scale-150 cursor-zoom-out' : 'scale-100 cursor-zoom-in',
                )}
              />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
