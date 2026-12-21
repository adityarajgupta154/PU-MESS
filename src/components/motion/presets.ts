import type { Transition, Variants } from 'framer-motion';

/** Exponential editorial ease-out curve. Transform & opacity only (PRD Section 5). */
export const EDITORIAL_EASE = [0.22, 1, 0.36, 1] as const;

export const PAGE_TRANSITION: Transition = {
  duration: 0.2,
  ease: EDITORIAL_EASE,
};

export const pageVariants: Variants = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0, transition: PAGE_TRANSITION },
  exit: { opacity: 0, y: -4, transition: { duration: 0.15, ease: EDITORIAL_EASE } },
};

export const cardStaggerContainer: Variants = {
  initial: {},
  animate: {
    transition: {
      staggerChildren: 0.05,
      delayChildren: 0.02,
    },
  },
};

export const cardStaggerItem: Variants = {
  initial: { opacity: 0, y: 10 },
  animate: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.22,
      ease: EDITORIAL_EASE,
    },
  },
};

export const pressFeedback = {
  whileTap: { scale: 0.98 },
  transition: { duration: 0.12, ease: EDITORIAL_EASE },
};

export const starPopVariants: Variants = {
  idle: { scale: 1 },
  pop: {
    scale: [1, 1.24, 1],
    transition: { duration: 0.24, ease: EDITORIAL_EASE },
  },
};
