/**
 * How the lab moves, after the approved Studio.
 *
 * 1. What is already on screen never enters again. It travels to its next place.
 * 2. The answer starts in the same frame, and anything can be turned back halfway.
 * 3. A drawing is drawn once. After that only the difference moves.
 */
import type { Transition } from 'motion/react';

/** Arriving: fast at first, then settling. */
export const OUT = [0.23, 1, 0.32, 1] as const;
/** Something on screen going to its next place. */
export const travel = {
  type: 'spring',
  visualDuration: 0.34,
  bounce: 0,
} as const;
/** Under a pointer: catches up at once and never floats. */
export const follow = {
  type: 'spring',
  stiffness: 640,
  damping: 46,
  mass: 0.7,
} as const;
/** Something opening out of the line that describes it. */
export const unfold = {
  type: 'spring',
  visualDuration: 0.42,
  bounce: 0,
} as const;
/** A column letting go of the divider: a little faster than the hand that pushed it. */
export const snap = {
  type: 'spring',
  visualDuration: 0.3,
  bounce: 0.08,
} as const;
/** New words arrive once the old ones are gone. */
export const handover: Transition = {
  ...travel,
  opacity: { duration: 0.15, delay: 0.03, ease: 'linear' },
};
/** A whole panel taking the place of another: the first is gone before the second is read. */
export const swap: Transition = {
  ...travel,
  opacity: { duration: 0.16, delay: 0.07, ease: 'linear' },
};
/** A page opening beside what is there already: nothing leaves first, so it does not wait. */
export const beside: Transition = {
  ...travel,
  opacity: { duration: 0.12, ease: 'linear' },
};
/** Gone before it is missed. */
export const leave: Transition = { duration: 0.12, ease: OUT };
