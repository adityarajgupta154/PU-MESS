import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ROUTES } from '@/lib/constants';

interface RoutePlaceholderProps {
  title: string;
  route: string;
  taskLabel: string;
  description: string;
  showRouteIndex?: boolean;
}

const PREVIEW_LINKS = [
  { label: 'Welcome', to: ROUTES.welcome },
  { label: 'Login', to: ROUTES.login },
  { label: 'Verify', to: ROUTES.verify },
  { label: 'Select Category', to: ROUTES.selectCategory },
  { label: 'Select Hostel', to: ROUTES.selectHostel },
  { label: 'Dashboard', to: ROUTES.dashboard },
  { label: 'Meal Detail', to: '/menu/2026-12-21_shastri-bhawan-a_lunch' },
  { label: 'Reviews', to: '/reviews/2026-12-21_shastri-bhawan-a_lunch' },
  { label: 'Upload', to: ROUTES.upload },
  { label: 'Profile', to: ROUTES.profile },
  { label: 'Settings', to: ROUTES.settings },
  { label: 'Admin Overview', to: ROUTES.adminOverview },
  { label: 'Admin Menus', to: ROUTES.adminMenus },
  { label: 'Admin Reviews', to: ROUTES.adminReviews },
  { label: 'Admin Reports', to: ROUTES.adminReports },
  { label: 'Admin Students', to: ROUTES.adminStudents },
  { label: 'Admin Hostels', to: ROUTES.adminHostels },
  { label: 'Admin Storage', to: ROUTES.adminStorage },
  { label: 'Privacy', to: ROUTES.privacy },
  { label: 'Community Rules', to: ROUTES.rules },
  ...(import.meta.env.DEV ? [{ label: 'Design System', to: ROUTES.designSystem }] : []),
];

export function RoutePlaceholder({
  title,
  route,
  taskLabel,
  description,
  showRouteIndex = false,
}: RoutePlaceholderProps) {
  const params = useParams();

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="rounded-card border border-charcoal/10 bg-white p-6 shadow-sm"
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-burgundy/10 px-2.5 py-0.5 text-xs font-semibold text-burgundy">
          {taskLabel}
        </span>
        <code className="rounded bg-cream px-2 py-0.5 text-xs text-charcoal/80">{route}</code>
      </div>

      <h1 className="font-serif text-2xl font-semibold text-charcoal">{title}</h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-charcoal/75">{description}</p>

      {params.mealId && (
        <p className="mt-3 text-xs text-charcoal/65">
          Route parameter <code>mealId</code>:{' '}
          <span className="font-medium text-charcoal">{params.mealId}</span>
        </p>
      )}

      {showRouteIndex && (
        <div className="mt-6 border-t border-charcoal/10 pt-4">
          <h2 className="font-serif text-base font-medium text-charcoal">
            Foundation Route Map (PRD Section 11)
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {PREVIEW_LINKS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="rounded-lg border border-charcoal/15 bg-cream px-3 py-1.5 text-xs font-medium text-charcoal transition-colors hover:border-burgundy hover:text-burgundy"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      )}
    </motion.section>
  );
}
