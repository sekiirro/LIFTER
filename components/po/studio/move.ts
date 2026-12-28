/**
 * How The Year moves.
 *
 * 1. Time goes sideways, amounts grow from the line, details open out of the thing they describe.
 * 2. What is already on screen never enters again. It travels to its next place.
 * 3. The answer starts in the same frame, and anything can be turned back halfway.
 */
import type { Transition } from 'motion/react';

/** Arriving: fast at first, then settling. */
export const OUT = [0.23, 1, 0.32, 1] as const;
/** Something on screen going to its next place. */
export const travel: Transition = {
  type: 'spring',
  visualDuration: 0.34,
  bounce: 0,
};
/** Under a pointer: catches up at once and never floats. */
export const follow: Transition = {
  type: 'spring',
  stiffness: 640,
  damping: 46,
  mass: 0.7,
};
/** The year opening into its history, and closing again. */
export const unfold = {
  type: 'spring',
  visualDuration: 0.42,
  bounce: 0,
} as const;
/** One set of words taking the place of another: the old ones are gone before the new ones can be read. */
export const handover: Transition = {
  ...travel,
  opacity: { duration: 0.15, delay: 0.03, ease: 'linear' },
};
export const makeWay: Transition = {
  ...travel,
  opacity: { duration: 0.06, ease: 'linear' },
};
/** Gone before it is missed. */
export const leave: Transition = { duration: 0.12, ease: OUT };
