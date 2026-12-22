import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { buildCloudinaryUrl } from '@/lib/cloudinaryUrl';
import { cn } from '@/lib/cn';

interface AdminPhotoThumbProps {
  url?: string;
  status?: string;
  alt: string;
  width?: number;
  compact?: boolean;
  className?: string;
}

type LoadStage = 'optimized' | 'raw' | 'failed';

/**
 * Admin thumbnail with automatic fallback:
 * 1. Skip loading completely for deleted/missing records.
 * 2. Try Cloudinary transformed URL first, then fall back to raw URL on error.
 * 3. Show a clean placeholder instead of a broken image icon if unavailable.
 */
export function AdminPhotoThumb({
  url,
  status,
  alt,
  width = 480,
  compact = false,
  className,
}: AdminPhotoThumbProps) {
  const isDeleted = status === 'deleted';
  const [stage, setStage] = useState<LoadStage>('optimized');

  useEffect(() => {
    setStage('optimized');
  }, [url, status]);

  if (!url || isDeleted || stage === 'failed') {
    const label = isDeleted ? 'Deleted' : !url ? 'No image' : 'Unavailable';
    return (
      <div
        role="img"
        aria-label={label}
        className={cn(
          'flex shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-cream-border bg-cream-deep text-charcoal-subtle',
          className,
        )}
      >
        <ImageOff className={compact ? 'h-4 w-4' : 'h-5 w-5'} aria-hidden="true" />
        {!compact && <span className="text-xs font-medium">{label}</span>}
      </div>
    );
  }

  const optimizedUrl = buildCloudinaryUrl(url, width);
  const src = stage === 'optimized' ? optimizedUrl : url;

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => {
        if (stage === 'optimized' && optimizedUrl !== url) {
          setStage('raw');
        } else {
          setStage('failed');
        }
      }}
      className={cn('shrink-0 rounded-xl bg-cream-deep object-cover', className)}
    />
  );
}
