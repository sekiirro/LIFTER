'use client';

import { MotionConfig } from 'motion/react';
import type { HTMLAttributes, ReactNode } from 'react';
import './cp.css';

/**
 * Root of every Client Portal surface: scopes CP tokens ([data-cp]) and makes
 * every motion component honour the OS reduced-motion setting.
 */
export function CpRoot({
  children,
  className,
  ...props
}: HTMLAttributes<HTMLDivElement> & { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <div data-cp="" className={className} {...props}>
        {children}
      </div>
    </MotionConfig>
  );
}
