'use client';

import type { ReactNode } from 'react';
import { motion, useReducedMotion, type HTMLMotionProps } from 'motion/react';
import { cn } from '../../lib/utils';

/** Shared Dashboard hover treatment, matching the approved Check-ins KPI spring. */
export function HomeHoverSurface({
  children,
  className,
  ...props
}: Omit<HTMLMotionProps<'div'>, 'whileHover' | 'transition'> & {
  children: ReactNode;
}) {
  const reduce = Boolean(useReducedMotion());

  return (
    <motion.div
      {...props}
      className={cn('min-w-0', className)}
      whileHover={reduce ? undefined : { y: -2 }}
      transition={{ type: 'spring', stiffness: 300, damping: 20 }}
    >
      {children}
    </motion.div>
  );
}
