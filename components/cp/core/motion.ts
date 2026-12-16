import type { Transition } from 'motion/react';

/**
 * Motion presets for the Client Portal. Critically damped springs for UI
 * (Apple: no overshoot on functional motion), a small bounce reserved for the
 * chef character. Durations follow better-motion / emil-design-eng.
 */
export const spring = {
  /** Press feedback, toggles, chips. */
  snappy: { type: 'spring', duration: 0.3, bounce: 0 } satisfies Transition,
  /** Panels, cards, sheet content, tab indicator. */
  ui: { type: 'spring', duration: 0.4, bounce: 0 } satisfies Transition,
  /** Modals, page-level content swaps. */
  calm: { type: 'spring', duration: 0.45, bounce: 0 } satisfies Transition,
  /** Character entrances only (chef, mascot). */
  character: {
    type: 'spring',
    duration: 0.7,
    bounce: 0.22,
  } satisfies Transition,
} as const;

export const fade = {
  exit: { duration: 0.15, ease: [0.23, 1, 0.32, 1] } satisfies Transition,
  enter: { duration: 0.25, ease: [0.23, 1, 0.32, 1] } satisfies Transition,
} as const;

/** Infrequent-entrance stagger (first view of a page): 12px + 4px blur. */
export const entrance = {
  hidden: { opacity: 0, y: 12, filter: 'blur(4px)' },
  shown: { opacity: 1, y: 0, filter: 'blur(0px)' },
};

/** Non-uniform stagger (choreograph): later items arrive a little closer together. */
export function staggerDelay(index: number, base = 0.06): number {
  return Number((base * Math.pow(index, 0.85)).toFixed(3));
}
