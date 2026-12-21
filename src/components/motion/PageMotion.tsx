import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { pageVariants } from './presets';

interface PageMotionProps {
  children: ReactNode;
  className?: string;
}

export function PageMotion({ children, className }: PageMotionProps) {
  return (
    <motion.div
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className={className}
    >
      {children}
    </motion.div>
  );
}
