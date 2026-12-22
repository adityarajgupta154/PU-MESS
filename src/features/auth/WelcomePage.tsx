import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Camera, Clock, LogIn, ShieldCheck, Star, Trash2 } from 'lucide-react';
import { cardStaggerContainer, cardStaggerItem } from '@/components/motion/presets';
import { APP_DISCLAIMER, APP_NAME, ROUTES } from '@/lib/constants';

function ClocheWatermark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 52"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle cx="32" cy="11" r="3.5" stroke="currentColor" strokeWidth="2.8" />
      <path
        d="M11 36 C11 22 20 14.5 32 14.5 C44 14.5 53 22 53 36"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path d="M6 38 H58" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
      <path
        d="M14 40 C17 45 47 45 50 40"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

const HIGHLIGHTS = [
  {
    icon: Camera,
    watermark: 'cloche' as const,
    title: 'Real student photos',
    description: 'See actual plates from your hostel mess before taking the stairs down.',
  },
  {
    icon: Clock,
    watermark: 'trash' as const,
    title: 'Fresh for 72 hours',
    description:
      'Every food photo deletes automatically after 72 hours. Only today stays relevant.',
  },
  {
    icon: ShieldCheck,
    watermark: 'star' as const,
    title: 'Hostel-verified reviews',
    description: 'Ratings stay separate for each hostel so your feed matches your own mess.',
  },
] as const;

export function WelcomePage() {
  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col justify-between overflow-x-clip bg-[#F8F6F0]">
      {/* Full-bleed hazy campus background & organic waves */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <img
          src="/images/home/campus-bg.jpg"
          alt=""
          className="h-full w-full object-cover object-[center_62%] opacity-90"
        />
        {/* Soft warm top-to-bottom blend */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(252,247,240,0.85) 0%, rgba(252,247,240,0.42) 34%, rgba(248,246,240,0.16) 64%, rgba(248,246,240,0.88) 84%, #F8F6F0 100%)',
          }}
        />

        {/* Top sweeping burgundy ribbon wave */}
        <svg
          viewBox="0 0 1440 120"
          preserveAspectRatio="none"
          className="absolute right-0 top-0 h-[56px] w-[62%] sm:h-[70px] lg:h-[82px] lg:w-[59%]"
        >
          <path
            d="M0,0 C190,64 410,96 720,42 C1010,-8 1220,30 1440,86 L1440,0 Z"
            fill="#812F35"
          />
          <path
            d="M80,0 C260,52 460,72 720,26 C990,-20 1240,18 1440,62 L1440,0 Z"
            fill="#6E2429"
            opacity="0.32"
          />
        </svg>

        {/* Subtle dashed arc behind the mascot on desktop */}
        <svg
          viewBox="0 0 320 320"
          className="absolute right-[-36px] top-[76px] hidden h-[280px] w-[280px] lg:block"
        >
          <path
            d="M300,20 C190,60 120,160 95,295"
            fill="none"
            stroke="#812F35"
            strokeOpacity="0.16"
            strokeWidth="2.5"
            strokeDasharray="10 10"
            strokeLinecap="round"
          />
        </svg>

        {/* Bottom cream organic wave rising smoothly behind highlight cards */}
        <svg
          viewBox="0 0 1440 230"
          preserveAspectRatio="none"
          className="absolute bottom-0 left-0 h-[175px] w-full sm:h-[215px] lg:h-[245px]"
        >
          <path
            d="M0,108 C175,48 335,140 570,108 C800,76 965,12 1210,72 C1315,98 1390,94 1440,86 L1440,230 L0,230 Z"
            fill="#F8F6F0"
            opacity="0.97"
          />
        </svg>

        {/* Bottom-right sweeping burgundy corner wave (layered ABOVE cream wave) */}
        <svg
          viewBox="0 0 520 240"
          preserveAspectRatio="none"
          className="absolute bottom-0 right-0 h-[56px] w-[125px] sm:h-[165px] sm:w-[360px] lg:h-[195px] lg:w-[440px]"
        >
          <path
            d="M520,16 C420,98 330,136 220,148 C120,158 55,198 0,240 L520,240 Z"
            fill="#812F35"
          />
          <path
            d="M520,92 C445,142 360,174 245,186 C155,196 105,220 75,240 L520,240 Z"
            fill="#631F24"
            opacity="0.52"
          />
        </svg>
      </div>

      {/* Main Content Container */}
      <div className="relative z-10 mx-auto flex w-full max-w-[1320px] flex-1 flex-col px-4 pb-6 pt-3.5 sm:px-8 sm:pt-4 lg:px-14">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-4">
          <Link
            to={ROUTES.welcome}
            className="flex min-w-0 items-center gap-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-burgundy"
          >
            <img
              src="/images/home/pu-mess-logo.png"
              alt={APP_NAME}
              className="h-12 w-auto shrink-0 object-contain drop-shadow-sm sm:h-14 lg:h-[62px]"
            />
            <span className="hidden h-7 w-px bg-burgundy/25 sm:inline-block" aria-hidden="true" />
            <span className="hidden font-serif text-xl font-semibold tracking-[-0.015em] text-burgundy sm:inline lg:text-[22px]">
              {APP_NAME}
            </span>
          </Link>

          <Link
            to={ROUTES.login}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full bg-burgundy px-5 text-sm font-semibold text-white shadow-card transition-colors hover:bg-burgundy-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-burgundy sm:px-6"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            <span>Login</span>
          </Link>
        </header>

        {/* Hero Row */}
        <section className="relative mt-5 grid flex-1 items-center gap-6 lg:mt-2 lg:grid-cols-[1.05fr_0.95fr] lg:gap-2">
          {/* Left Copy & CTAs (indented on desktop so campus building reads cleanly left) */}
          <div className="relative z-20 space-y-4 lg:pb-6 lg:pl-24 xl:pl-32">
            <h1 className="font-serif text-[2.2rem] font-bold leading-[1.06] tracking-[-0.03em] text-[#64191E] sm:text-5xl lg:text-[3.35rem]">
              <span className="relative inline-block lg:whitespace-nowrap">
                See today’s food.
                {/* Playful 3-ray burgundy burst anchored right beside "food." */}
                <svg
                  viewBox="0 0 48 48"
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-10 -top-5 hidden h-10 w-10 text-burgundy sm:block lg:-right-11 lg:-top-5 lg:h-11 lg:w-11"
                >
                  <path
                    d="M10,36 L16,12 M21,40 L33,19 M23,44 L43,36"
                    stroke="currentColor"
                    strokeWidth="4.6"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              <br />
              <span className="lg:whitespace-nowrap">Know before you eat.</span>
            </h1>

            <p className="max-w-[43ch] text-[15px] leading-relaxed text-[#463F39] sm:text-[16.5px]">
              A calm, student-run menu guide for Parul University hostels. Check today’s dishes,
              photos, and quick verdicts before deciding to walk down to the mess.
            </p>

            <div className="flex flex-col gap-3 pt-1.5 sm:flex-row sm:flex-wrap sm:items-center">
              <Link
                to={ROUTES.login}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[#7A1E25] px-7 text-[15px] font-semibold text-white shadow-[0_8px_20px_-6px_rgba(122,30,37,0.45)] transition-transform duration-150 hover:bg-[#62171D] active:scale-[0.98] motion-reduce:transition-none sm:w-auto"
              >
                <span>Continue</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>

              <Link
                to={ROUTES.login}
                className="inline-flex min-h-[48px] w-full items-center justify-center rounded-full border border-[#7A1E25]/40 bg-white/92 px-6 text-[15px] font-semibold text-[#64191E] backdrop-blur-sm transition-colors hover:border-[#7A1E25] hover:bg-white sm:w-auto"
              >
                First-year student login
              </Link>
            </div>
          </div>

          {/* Right Mascot Composition (belly cleanly tucked behind solid Card 3) */}
          <div className="relative z-10 mx-auto flex w-full max-w-[420px] items-end justify-center lg:mx-0 lg:max-w-none lg:justify-end">
            <div className="relative w-full max-w-[380px] sm:max-w-[440px] lg:-mb-12 lg:mr-4 lg:max-w-[500px] xl:mr-8 xl:max-w-[540px]">
              {/* Organic burgundy blob backdrop behind panda (extends smoothly behind top-right of Card 3) */}
              <svg
                viewBox="0 0 520 440"
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-[-10%] bottom-[-8%] top-[2%] h-[106%] w-[120%]"
              >
                <path
                  d="M92,130 C70,56 156,28 232,48 C292,64 344,12 412,46 C480,80 506,168 480,250 C456,326 392,390 302,412 C210,434 114,400 68,328 C28,266 44,188 92,130 Z"
                  fill="#812F35"
                />
                <circle cx="42" cy="316" r="10" fill="#812F35" />
                <circle cx="62" cy="356" r="5" fill="#812F35" />
              </svg>

              {/* Yellow sparkle rays near fork tip (left) */}
              <svg
                viewBox="0 0 60 60"
                aria-hidden="true"
                className="pointer-events-none absolute left-[2%] top-[9%] z-20 h-11 w-11 sm:h-14 sm:w-14"
              >
                <path
                  d="M22,42 L10,16 L20,13 Z"
                  fill="#FFB91D"
                  stroke="#6E1E24"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                />
                <path
                  d="M31,38 L33,8 L43,12 Z"
                  fill="#FFC938"
                  stroke="#6E1E24"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                />
              </svg>

              {/* Yellow sparkle rays near thali (right) */}
              <svg
                viewBox="0 0 50 50"
                aria-hidden="true"
                className="pointer-events-none absolute right-[1%] top-[22%] z-20 h-10 w-10 sm:h-12 sm:w-12"
              >
                <path
                  d="M10,36 L14,8 L24,11 Z"
                  fill="#FFB91D"
                  stroke="#6E1E24"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                />
                <path
                  d="M18,40 L36,20 L42,28 Z"
                  fill="#FFC938"
                  stroke="#6E1E24"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                />
              </svg>

              {/* Soft bottom crop keeps the panda's lower waist tucked inside the blob & behind Card 3 */}
              <div className="relative z-10 overflow-hidden rounded-b-[48%]">
                <motion.img
                  src="/images/home/panda-mascot.png"
                  alt="Friendly panda mascot holding a fork and hostel mess thali"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, ease: 'easeOut' }}
                  className="-mb-[10%] h-auto w-full select-none object-contain drop-shadow-[0_14px_26px_rgba(65,18,22,0.18)] lg:-mb-[12%]"
                />
              </div>
            </div>
          </div>
        </section>

        {/* 3 Feature Highlight Cards (solid white, overlapping cleanly above panda bottom edge) */}
        <motion.div
          variants={cardStaggerContainer}
          initial="initial"
          animate="animate"
          className="relative z-20 mt-4 grid gap-4 sm:grid-cols-3 lg:-mt-7 lg:max-w-[1090px] lg:gap-5 lg:pl-20 xl:max-w-[1140px] xl:pl-28"
        >
          {HIGHLIGHTS.map(({ icon: Icon, watermark, title, description }) => (
            <motion.div key={title} variants={cardStaggerItem} className="h-full">
              <div className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-[#E9E0D4] bg-[#FFFFFF] p-5 shadow-[0_12px_28px_-14px_rgba(41,39,36,0.22)] transition-transform duration-200 hover:-translate-y-0.5 motion-reduce:transition-none sm:p-5 lg:min-h-[178px]">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-burgundy text-white shadow-sm">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="font-serif text-[19px] font-semibold leading-snug text-charcoal">
                  {title}
                </h2>
                <p className="relative z-10 mt-1.5 pr-12 text-[13px] leading-relaxed text-[#575049]">
                  {description}
                </p>

                {/* Subtle watermark icon bottom-right (clear of text) */}
                {watermark === 'cloche' ? (
                  <ClocheWatermark className="pointer-events-none absolute bottom-2.5 right-3.5 h-10 w-12 text-burgundy/[0.18]" />
                ) : watermark === 'trash' ? (
                  <Trash2
                    className="pointer-events-none absolute bottom-2.5 right-4 h-10 w-10 text-burgundy/[0.16]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                ) : (
                  <Star
                    className="pointer-events-none absolute bottom-2.5 right-4 h-10 w-10 text-burgundy/[0.16]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                )}

                {/* Signature burgundy corner wedge */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-0 right-0 h-5 w-5 rounded-tl-xl bg-burgundy"
                  style={{ clipPath: 'polygon(100% 0, 100% 100%, 0 100%)' }}
                />
              </div>
            </motion.div>
          ))}
        </motion.div>

        {/* Bottom-left playful cloche doodle + disclaimer footer */}
        <footer className="relative z-20 mt-6 flex flex-col gap-3 sm:mt-8 sm:flex-row sm:items-end sm:gap-8 lg:pl-4">
          <svg
            viewBox="0 0 88 76"
            aria-hidden="true"
            className="hidden h-[66px] w-[76px] shrink-0 sm:block"
          >
            <path
              d="M18,22 L10,12 M26,16 L24,4 M12,30 L4,26"
              stroke="#FFB91D"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <circle cx="48" cy="22" r="4.5" fill="none" stroke="#812F35" strokeWidth="3" />
            <path
              d="M22,52 C22,35 33,26 48,26 C63,26 74,35 74,52"
              fill="none"
              stroke="#812F35"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <path d="M16,53 L80,53" stroke="#812F35" strokeWidth="3.2" strokeLinecap="round" />
            <path
              d="M26,53 C28,59 68,59 70,53"
              fill="none"
              stroke="#812F35"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>

          <div className="space-y-1.5 border-t border-[#E6DDD1] pr-16 pt-3 text-xs leading-relaxed text-[#575049] sm:max-w-[540px] sm:flex-1 sm:pr-0">
            <p>{APP_DISCLAIMER}</p>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                to={ROUTES.privacy}
                className="font-medium text-burgundy underline-offset-2 hover:underline"
              >
                Privacy Policy
              </Link>
              <span className="text-cream-border" aria-hidden="true">
                |
              </span>
              <Link
                to={ROUTES.rules}
                className="font-medium text-burgundy underline-offset-2 hover:underline"
              >
                Community Rules
              </Link>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
