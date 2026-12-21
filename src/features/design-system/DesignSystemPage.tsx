import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bell,
  Camera,
  Check,
  Clock,
  Heart,
  Mail,
  MessageSquare,
  Search,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  ImageCarousel,
  Input,
  MealCardSkeleton,
  MealStatusBadge,
  Modal,
  ReviewSkeleton,
  StarRating,
  StatusBadge,
  Textarea,
  VerificationBadge,
  useToast,
  type CarouselPhoto,
} from '@/components/ui';
import { PageMotion } from '@/components/motion/PageMotion';
import { cardStaggerContainer, cardStaggerItem } from '@/components/motion/presets';

const COLOR_SWATCHES = [
  {
    name: 'Burgundy',
    token: '--burgundy',
    hex: '#812F35',
    bg: 'bg-burgundy',
    onText: 'text-white',
  },
  {
    name: 'Cream',
    token: '--cream',
    hex: '#F8F6F0',
    bg: 'bg-cream border border-cream-border',
    onText: 'text-charcoal',
  },
  {
    name: 'White',
    token: '--white',
    hex: '#FFFFFF',
    bg: 'bg-white border border-cream-border',
    onText: 'text-charcoal',
  },
  { name: 'Amber', token: '--amber', hex: '#D99A55', bg: 'bg-amber', onText: 'text-charcoal' },
  { name: 'Sage', token: '--sage', hex: '#52745A', bg: 'bg-sage', onText: 'text-white' },
  {
    name: 'Charcoal',
    token: '--charcoal',
    hex: '#292724',
    bg: 'bg-charcoal',
    onText: 'text-white',
  },
];

const DERIVED_SWATCHES = [
  { name: 'Burgundy Hover', hex: '#6E262B', bg: 'bg-burgundy-hover', onText: 'text-white' },
  { name: 'Burgundy Soft', hex: '#F6ECEC', bg: 'bg-burgundy-soft', onText: 'text-burgundy-text' },
  { name: 'Amber Soft', hex: '#FBF2E6', bg: 'bg-amber-soft', onText: 'text-amber-text' },
  { name: 'Sage Soft', hex: '#EDF3EE', bg: 'bg-sage-soft', onText: 'text-sage-text' },
  { name: 'Muted Text', hex: '#5F5A52', bg: 'bg-charcoal-muted', onText: 'text-white' },
  { name: 'Danger', hex: '#A62C2B', bg: 'bg-danger', onText: 'text-white' },
  { name: 'Warning', hex: '#9A5D12', bg: 'bg-warning', onText: 'text-white' },
  { name: 'Info', hex: '#46616E', bg: 'bg-info', onText: 'text-white' },
];

function makeSampleSlide(label: string, bgHex: string, fgHex: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600" viewBox="0 0 960 600"><rect width="960" height="600" fill="${bgHex}"/><text x="50%" y="48%" dominant-baseline="middle" text-anchor="middle" fill="${fgHex}" font-family="Georgia,serif" font-size="38" font-weight="600">${label}</text><text x="50%" y="56%" dominant-baseline="middle" text-anchor="middle" fill="${fgHex}" opacity="0.72" font-family="sans-serif" font-size="18">Placeholder slide · live Cloudinary photos arrive in Task 8</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const SAMPLE_PHOTOS: CarouselPhoto[] = [
  {
    id: 'slide-1',
    url: makeSampleSlide('Lunch · Slide 1', '#EFECE3', '#292724'),
    alt: 'Placeholder sample slide one for lunch carousel',
    uploaderNickname: 'Aarav_R',
    uploadedAgo: '1h ago',
    verified: true,
  },
  {
    id: 'slide-2',
    url: makeSampleSlide('Lunch · Slide 2', '#F6ECEC', '#812F35'),
    alt: 'Placeholder sample slide two for lunch carousel',
    uploaderNickname: 'Diya_M',
    uploadedAgo: '2h ago',
    verified: true,
  },
  {
    id: 'slide-3',
    url: makeSampleSlide('Lunch · Slide 3', '#EDF3EE', '#344E3A'),
    alt: 'Placeholder sample slide three for lunch carousel',
    uploaderNickname: 'Kabir_S',
    uploadedAgo: '4h ago',
    verified: true,
  },
];

function SectionHeading({ title, description }: { title: string; description: string }) {
  return (
    <div className="mb-5">
      <h2 className="font-serif text-2xl font-semibold tracking-tight text-charcoal">{title}</h2>
      <p className="mt-1 max-w-[65ch] text-sm text-charcoal-muted">{description}</p>
    </div>
  );
}

export function DesignSystemPage() {
  const { showToast } = useToast();
  const [selectedChip, setSelectedChip] = useState<'all' | 'breakfast' | 'lunch' | 'dinner'>(
    'lunch',
  );
  const [taste, setTaste] = useState(4);
  const [appearance, setAppearance] = useState(3);
  const [freshness, setFreshness] = useState(5);
  const [comment, setComment] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <PageMotion className="space-y-12 pb-6">
      <header className="border-b border-cream-border pb-6">
        <h1 className="font-serif text-3xl font-semibold tracking-[-0.02em] text-charcoal sm:text-4xl">
          PU Mess Today Design System
        </h1>
        <p className="mt-2 max-w-[65ch] text-base leading-relaxed text-charcoal-muted">
          Internal reference showcasing the locked warm editorial palette, accessible typography,
          motion presets, and responsive components tested from 360 px to 1440 px.
        </p>
      </header>

      {/* 1. Locked Palette & Derived Shades */}
      <section aria-label="Color tokens">
        <SectionHeading
          title="Colour tokens"
          description="Locked brand swatches from PRD Section 5 paired with WCAG AA–verified derived and semantic shades."
        />
        <motion.div
          variants={cardStaggerContainer}
          initial="initial"
          animate="animate"
          className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
        >
          {COLOR_SWATCHES.map((swatch) => (
            <motion.div
              key={swatch.token}
              variants={cardStaggerItem}
              className="overflow-hidden rounded-card bg-white shadow-card"
            >
              <div className={`flex h-20 items-end p-3 ${swatch.bg}`}>
                <span className={`text-xs font-semibold tabular-nums ${swatch.onText}`}>
                  {swatch.hex}
                </span>
              </div>
              <div className="p-3">
                <p className="text-sm font-semibold text-charcoal">{swatch.name}</p>
                <p className="text-xs text-charcoal-subtle">{swatch.token}</p>
              </div>
            </motion.div>
          ))}
        </motion.div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
          {DERIVED_SWATCHES.map((swatch) => (
            <div key={swatch.name} className="overflow-hidden rounded-xl bg-white shadow-card">
              <div className={`flex h-12 items-center justify-center px-2 ${swatch.bg}`}>
                <span className={`text-[11px] font-semibold tabular-nums ${swatch.onText}`}>
                  {swatch.hex}
                </span>
              </div>
              <p className="truncate px-2.5 py-2 text-xs font-medium text-charcoal">
                {swatch.name}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 2. Typography */}
      <section aria-label="Typography scale">
        <SectionHeading
          title="Typography"
          description="Fraunces sets warm editorial headings; Inter handles crisp UI labels, body copy, and tabular metrics."
        />
        <Card className="space-y-4">
          <div className="space-y-2 border-b border-cream-border pb-4">
            <h3 className="font-serif text-3xl font-semibold tracking-[-0.02em] text-charcoal">
              Today’s Lunch at Shastri Bhawan-A
            </h3>
            <h4 className="font-serif text-xl font-semibold text-charcoal">
              Should you walk down to the mess?
            </h4>
          </div>
          <p className="max-w-[68ch] text-base leading-relaxed text-charcoal">
            Body copy stays comfortable at 15–16 px with generous leading and a 65–75 ch reading
            measure. Dal fry is freshly tempered, rotis are warm, and the sabzi is mild today.
          </p>
          <div className="flex flex-wrap items-center gap-6 text-sm text-charcoal-muted">
            <span className="tabular-nums">Rating: 4.3 / 5.0 (28 reviews)</span>
            <span className="tabular-nums">Serving: 12:00 PM – 2:00 PM</span>
            <span className="text-xs text-charcoal-subtle">Photos expire automatically in 72h</span>
          </div>
        </Card>
      </section>

      {/* 3. Buttons */}
      <section aria-label="Buttons">
        <SectionHeading
          title="Buttons"
          description="Every button maintains at least a 44 px touch target, visible focus ring, and subtle transform press feedback."
        />
        <Card className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" leftIcon={<Camera className="h-4 w-4" />}>
              Upload photo
            </Button>
            <Button variant="secondary" leftIcon={<MessageSquare className="h-4 w-4" />}>
              Read reviews
            </Button>
            <Button variant="outline">Change hostel</Button>
            <Button variant="ghost">Cancel</Button>
            <Button variant="danger" leftIcon={<Trash2 className="h-4 w-4" />}>
              Delete account
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-cream-border pt-4">
            <Button size="sm" variant="primary">
              Small (44px)
            </Button>
            <Button size="md" variant="primary">
              Medium (44px)
            </Button>
            <Button size="lg" variant="primary" rightIcon={<Send className="h-4 w-4" />}>
              Large (48px)
            </Button>
            <Button loading>Submitting</Button>
            <Button disabled>Disabled</Button>
          </div>
        </Card>
      </section>

      {/* 4. Chips & Status Badges */}
      <section aria-label="Chips and badges">
        <SectionHeading
          title="Chips & status badges"
          description="Soft semantic fills keep text contrast above 6:1 while maintaining harmony with cream and burgundy."
        />
        <Card className="space-y-5">
          <div className="flex flex-wrap gap-2">
            {(['all', 'breakfast', 'lunch', 'dinner'] as const).map((key) => (
              <Chip key={key} selected={selectedChip === key} onClick={() => setSelectedChip(key)}>
                {key === 'all' ? 'All meals' : key[0].toUpperCase() + key.slice(1)}
              </Chip>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-cream-border pt-4">
            <MealStatusBadge status="available" />
            <MealStatusBadge status="scheduled" />
            <MealStatusBadge status="changed" />
            <MealStatusBadge status="finished" />
            <MealStatusBadge status="not_served" />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <VerificationBadge status="verified" />
            <VerificationBadge status="pending" />
            <VerificationBadge status="suspended" />
            <StatusBadge tone="burgundy" icon={<Sparkles className="h-3.5 w-3.5" />}>
              Serving now
            </StatusBadge>
            <StatusBadge tone="amber" icon={<Clock className="h-3.5 w-3.5" />}>
              Expires in 14h
            </StatusBadge>
          </div>
        </Card>
      </section>

      {/* 5. Form Inputs */}
      <section aria-label="Inputs">
        <SectionHeading
          title="Inputs"
          description="Accessible labels, helper hints, inline validation errors, and 44 px password toggle buttons."
        />
        <Card className="grid gap-5 md:grid-cols-2">
          <Input
            label="Parul email"
            type="email"
            placeholder="2503051050624@paruluniversity.ac.in"
            leftIcon={<Mail className="h-4 w-4" />}
            helperText="Verification link required before viewing menus."
          />
          <Input
            label="Password"
            type="password"
            defaultValue="campus-pass-123"
            helperText="Toggle visibility to check your entry."
          />
          <Input
            label="Search hostels"
            type="search"
            placeholder="Search Shastri, Sarojini, Tagore…"
            leftIcon={<Search className="h-4 w-4" />}
          />
          <Input
            label="Enrollment number"
            defaultValue="26UG12"
            error="Enter 26UG followed by 6 digits (for example 26UG050693)."
          />
          <div className="md:col-span-2">
            <Textarea
              label="Optional comment"
              placeholder="How was the taste, temperature, or spice level today?"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              maxLength={500}
              showCount
              helperText="Be helpful and respectful. Avoid sharing personal information."
            />
          </div>
        </Card>
      </section>

      {/* 6. Star Rating */}
      <section aria-label="Star rating">
        <SectionHeading
          title="Star rating"
          description="Interactive 1–5 radiogroups with subtle scale-pop animation and read-only summary display."
        />
        <Card className="space-y-4">
          <StarRating label="Taste" value={taste} onChange={setTaste} />
          <StarRating label="Appearance" value={appearance} onChange={setAppearance} />
          <StarRating label="Freshness" value={freshness} onChange={setFreshness} />
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-cream-border pt-4">
            <span className="text-sm font-medium text-charcoal">Overall average</span>
            <StarRating
              label="Overall average"
              value={(taste + appearance + freshness) / 3}
              readOnly
              size="md"
            />
          </div>
        </Card>
      </section>

      {/* 7. Card Variants */}
      <section aria-label="Cards">
        <SectionHeading
          title="Cards"
          description="Single elevation layer per surface: shadow for elevated cards, hairline border for flat cards, burgundy ring for the currently serving meal."
        />
        <div className="grid gap-4 md:grid-cols-3">
          <Card variant="elevated" interactive>
            <h3 className="font-serif text-lg font-semibold text-charcoal">Elevated card</h3>
            <p className="mt-1.5 text-sm text-charcoal-muted">
              Default meal and review container using a soft offset shadow with no competing border.
            </p>
          </Card>
          <Card variant="flat">
            <h3 className="font-serif text-lg font-semibold text-charcoal">Flat card</h3>
            <p className="mt-1.5 text-sm text-charcoal-muted">
              Quiet secondary surface using a single hairline cream border for dense lists or forms.
            </p>
          </Card>
          <Card variant="emphasized">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="font-serif text-lg font-semibold text-charcoal">Lunch</h3>
              <StatusBadge tone="burgundy">Serving now</StatusBadge>
            </div>
            <p className="text-sm text-charcoal-muted">
              Active meal emphasis highlights what students can walk down for right now.
            </p>
          </Card>
        </div>
      </section>

      {/* 8. Image Carousel */}
      <section aria-label="Image carousel">
        <SectionHeading
          title="Image carousel"
          description="Smooth horizontal swipe with CSS scroll-snap, 44 px desktop controls, verified caption overlay, and empty state."
        />
        <div className="grid gap-4 lg:grid-cols-2">
          <ImageCarousel images={SAMPLE_PHOTOS} />
          <ImageCarousel
            images={[]}
            emptyLabel="No photos yet today. Be the first student to share lunch!"
          />
        </div>
      </section>

      {/* 9. Modal / Bottom Sheet & Toasts */}
      <section aria-label="Overlays and feedback">
        <SectionHeading
          title="Modal / bottom sheet & toasts"
          description="Modals adapt into bottom sheets on mobile; toasts announce softly via aria-live without blocking interaction."
        />
        <Card className="flex flex-wrap gap-3">
          <Button variant="primary" onClick={() => setModalOpen(true)}>
            Open sheet / modal
          </Button>
          <Button
            variant="secondary"
            leftIcon={<Check className="h-4 w-4 text-sage" />}
            onClick={() =>
              showToast({
                tone: 'success',
                title: 'Review posted',
                description: 'You can edit it for the next 30 minutes.',
              })
            }
          >
            Success toast
          </Button>
          <Button
            variant="outline"
            leftIcon={<Bell className="h-4 w-4 text-info" />}
            onClick={() =>
              showToast({
                tone: 'info',
                title: 'Menu refreshed',
                description: 'Showing latest dishes for Shastri Bhawan-A.',
              })
            }
          >
            Info toast
          </Button>
          <Button
            variant="outline"
            leftIcon={<Heart className="h-4 w-4 text-warning" />}
            onClick={() =>
              showToast({
                tone: 'warning',
                title: 'Photo expiring soon',
                description: 'Student photos clear automatically after 72 hours.',
              })
            }
          >
            Warning toast
          </Button>
          <Button
            variant="danger"
            onClick={() =>
              showToast({
                tone: 'error',
                title: 'Upload failed',
                description: 'Check your Wi-Fi connection and retry.',
              })
            }
          >
            Error toast
          </Button>
        </Card>
      </section>

      {/* 10. Skeletons, Empty, Error & Offline States */}
      <section aria-label="System states">
        <SectionHeading
          title="Loading, empty, error & offline states"
          description="Every screen avoids blank flashes with transform-only skeletons and clear recovery paths."
        />
        <div className="grid gap-4 md:grid-cols-2">
          <MealCardSkeleton />
          <div className="space-y-4">
            <ReviewSkeleton />
            <ReviewSkeleton />
          </div>
          <EmptyState
            title="No menu published yet"
            description="Your hostel admin hasn’t added today’s dishes yet. Check back shortly before serving time."
            action={<Button variant="secondary">Refresh menu</Button>}
          />
          <div className="space-y-4">
            <ErrorState
              description="We couldn’t load today’s reviews. Please try again in a moment."
              onRetry={() => showToast({ tone: 'info', title: 'Retrying request…' })}
            />
            <ErrorState
              offline
              description="Showing your last cached menu while campus Wi-Fi reconnects."
              onRetry={() => showToast({ tone: 'info', title: 'Checking connection…' })}
            />
          </div>
        </div>
      </section>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Report this review"
        description="Moderators review every report. Single reports do not auto-hide reviews."
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setModalOpen(false);
                showToast({
                  tone: 'success',
                  title: 'Report submitted',
                  description: 'Thank you for helping keep reviews trustworthy.',
                });
              }}
            >
              Submit report
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-charcoal-muted">
          Choose why this review or photo breaks community rules (fake image, downloaded photo,
          people shown, spam, or abusive language).
        </p>
      </Modal>
    </PageMotion>
  );
}
