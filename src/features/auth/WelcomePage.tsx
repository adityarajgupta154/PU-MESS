import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Camera, Clock, ShieldCheck, Utensils } from 'lucide-react';
import { Button, Card } from '@/components/ui';
import { cardStaggerContainer, cardStaggerItem } from '@/components/motion/presets';
import { APP_DISCLAIMER, APP_NAME, APP_TAGLINE, ROUTES } from '@/lib/constants';

const HIGHLIGHTS = [
  {
    icon: Camera,
    title: 'Real student photos',
    description: 'See actual plates from your hostel mess before taking the stairs down.',
  },
  {
    icon: Clock,
    title: 'Fresh for 72 hours',
    description:
      'Every food photo deletes automatically after 72 hours. Only today stays relevant.',
  },
  {
    icon: ShieldCheck,
    title: 'Hostel-verified reviews',
    description: 'Ratings stay separate for each hostel so your feed matches your own mess.',
  },
] as const;

export function WelcomePage() {
  return (
    <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-2xl flex-col justify-between py-8 sm:py-14">
      <div className="space-y-8">
        <div className="flex items-center gap-3">
          <span
            className="flex h-11 w-11 items-center justify-center rounded-2xl bg-burgundy text-white"
            aria-hidden="true"
          >
            <Utensils className="h-5 w-5" />
          </span>
          <span className="font-serif text-xl font-semibold text-charcoal">{APP_NAME}</span>
        </div>

        <header className="space-y-4">
          <h1 className="font-serif text-4xl font-semibold leading-[1.1] tracking-[-0.025em] text-charcoal sm:text-5xl">
            {APP_TAGLINE}
          </h1>
          <p className="max-w-[54ch] text-base leading-relaxed text-charcoal-muted sm:text-lg">
            A calm, student-run menu guide for Parul University hostels. Check today’s dishes,
            photos, and quick verdicts before deciding to walk down to the mess.
          </p>
        </header>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Link to={ROUTES.login} className="w-full sm:w-auto">
            <Button size="lg" fullWidth rightIcon={<ArrowRight className="h-4 w-4" />}>
              Continue
            </Button>
          </Link>
          <Link to={`${ROUTES.login}?mode=enrollment`} className="w-full sm:w-auto">
            <Button size="lg" variant="outline" fullWidth>
              First-year student login
            </Button>
          </Link>
        </div>

        <motion.div
          variants={cardStaggerContainer}
          initial="initial"
          animate="animate"
          className="grid gap-3 pt-2 sm:grid-cols-3"
        >
          {HIGHLIGHTS.map(({ icon: Icon, title, description }) => (
            <motion.div key={title} variants={cardStaggerItem}>
              <Card variant="flat" padding="sm" className="h-full">
                <Icon className="mb-2.5 h-5 w-5 text-burgundy" aria-hidden="true" />
                <h2 className="font-serif text-base font-semibold text-charcoal">{title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-charcoal-muted">{description}</p>
              </Card>
            </motion.div>
          ))}
        </motion.div>
      </div>

      <footer className="mt-10 border-t border-cream-border pt-5 text-xs leading-relaxed text-charcoal-muted">
        <p>{APP_DISCLAIMER}</p>
        <div className="mt-2 flex flex-wrap gap-4">
          <Link to={ROUTES.privacy} className="underline hover:text-burgundy">
            Privacy Policy
          </Link>
          <Link to={ROUTES.rules} className="underline hover:text-burgundy">
            Community Rules
          </Link>
        </div>
      </footer>
    </div>
  );
}
