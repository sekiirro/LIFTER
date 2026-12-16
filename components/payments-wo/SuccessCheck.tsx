/*
 * 21st connor Success Check (id 49384), adapted.
 * Upstream: components/vendor/connor_b10a638f__honest-success-check/commit-a/upstream/component.tsx
 * Kept: circle draws, then the check path, with the same geometry, timing and easing;
 * reduced motion shows the finished mark.
 * Deltas: no particle burst (a ledger entry is not a celebration), project success token.
 */
import { motion, useReducedMotion } from 'motion/react';

const EASE = [0.16, 1, 0.3, 1] as const;

export function SuccessCheck({ size = 64 }: { size?: number }) {
  const reduce = useReducedMotion() ?? false;
  const draw = (delay: number, duration: number) =>
    reduce
      ? {}
      : {
          initial: { pathLength: 0 },
          animate: { pathLength: 1 },
          transition: { duration, delay, ease: EASE },
        };
  return (
    <svg
      viewBox="0 0 56 56"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      style={{ color: 'var(--sys-green)' }}
    >
      <circle cx="28" cy="28" r="26" fill="currentColor" fillOpacity="0.12" />
      <motion.circle
        cx="28"
        cy="28"
        r="26"
        stroke="currentColor"
        strokeOpacity="0.35"
        strokeWidth="1.5"
        {...draw(0, 0.5)}
      />
      <motion.path
        d="M18 28.5 24.5 35 38 21"
        stroke="currentColor"
        strokeWidth="3.25"
        strokeLinecap="round"
        strokeLinejoin="round"
        {...draw(0.28, 0.34)}
      />
    </svg>
  );
}
