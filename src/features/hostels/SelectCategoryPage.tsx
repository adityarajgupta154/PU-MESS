import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Building2 } from 'lucide-react';
import { Card } from '@/components/ui';
import { PageMotion } from '@/components/motion/PageMotion';
import { cardStaggerContainer, cardStaggerItem } from '@/components/motion/presets';
import { ROUTES } from '@/lib/constants';
import { useAuth } from '@/features/auth/AuthContext';
import type { HostelCategory } from '@/types/domain';

const CATEGORIES: Array<{
  id: HostelCategory;
  title: string;
  countLabel: string;
  description: string;
}> = [
  {
    id: 'boys',
    title: 'Boys hostels',
    countLabel: '21 hostels',
    description:
      'Shastri, Kalam, Tagore, Sardar, Atal, Azad, Tilak, Ratan Tata (B & C PG) and more.',
  },
  {
    id: 'girls',
    title: 'Girls hostels',
    countLabel: '19 hostels',
    description: 'Sarojini, Indira, Teresa, Janki, Kalpana, Shakuntala, Rani Laxmibai and more.',
  },
];

export function SelectCategoryPage() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const hasExistingHostel = Boolean(profile?.hostelId);

  function choose(category: HostelCategory) {
    navigate(`${ROUTES.selectHostel}?category=${category}`);
  }

  return (
    <PageMotion className="mx-auto flex min-h-[calc(100vh-6rem)] max-w-2xl flex-col justify-center py-6">
      {hasExistingHostel && (
        <Link
          to={ROUTES.settings}
          className="mb-4 inline-flex min-h-[44px] w-fit items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-charcoal-muted hover:text-burgundy"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Settings
        </Link>
      )}

      <header className="mb-7 space-y-2">
        <h1 className="font-serif text-3xl font-semibold tracking-[-0.02em] text-charcoal sm:text-4xl">
          Choose your hostel group
        </h1>
        <p className="max-w-[56ch] text-base leading-relaxed text-charcoal-muted">
          You’ll only see hostels and daily menus from the category you select.
        </p>
      </header>

      <motion.div
        variants={cardStaggerContainer}
        initial="initial"
        animate="animate"
        className="grid gap-4 sm:grid-cols-2"
      >
        {CATEGORIES.map((item) => (
          <motion.div key={item.id} variants={cardStaggerItem}>
            <button
              type="button"
              onClick={() => choose(item.id)}
              className="group block w-full rounded-card text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-burgundy"
            >
              <Card
                variant="elevated"
                interactive
                padding="lg"
                className="flex h-full flex-col justify-between transition-colors group-hover:bg-white"
              >
                <div>
                  <div className="mb-4 flex items-center justify-between">
                    <span
                      className="flex h-11 w-11 items-center justify-center rounded-2xl bg-burgundy-soft text-burgundy"
                      aria-hidden="true"
                    >
                      <Building2 className="h-5 w-5" />
                    </span>
                    <span className="text-xs font-medium tabular-nums text-charcoal-subtle">
                      {item.countLabel}
                    </span>
                  </div>
                  <h2 className="font-serif text-2xl font-semibold text-charcoal">{item.title}</h2>
                  <p className="mt-2 text-sm leading-relaxed text-charcoal-muted">
                    {item.description}
                  </p>
                </div>

                <div className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-burgundy">
                  <span>View hostels</span>
                  <ArrowRight
                    className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </div>
              </Card>
            </button>
          </motion.div>
        ))}
      </motion.div>
    </PageMotion>
  );
}
