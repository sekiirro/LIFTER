/*
 * Several numbers that change for one reason change together: a suggestion, the way back, an undo. The store says when
 * such a moment starts, and every number that is drawn anew right after it travels instead of jumping. Typing and
 * pulling never do: under a hand a number answers at once.
 */
import { reduced } from './motion';

let at = -1e9;
export const together = () => {
  at = typeof performance === 'undefined' ? -1e9 : performance.now();
};
export const isTogether = () =>
  typeof performance !== 'undefined' && performance.now() - at < 180;

/** The lab's one way of settling, from rest to rest: a spring without a bounce. The same curve as --settle in kit.css. */
const W = 8.6;
const END = 1 - (1 + W) * Math.exp(-W);
export const settle = (t: number) =>
  t >= 1 ? 1 : (1 - (1 + W * t) * Math.exp(-W * t)) / END;

/* One clock for all of them, so a whole day of numbers costs one frame request. */
const running = new Set<(now: number) => boolean>();
let frame = 0;
const beat = (now: number) => {
  frame = 0;
  for (const run of running) if (!run(now)) running.delete(run);
  if (running.size) frame = requestAnimationFrame(beat);
};

/** Goes from one number to another, telling every step. Returns the way to stop it. */
export function travelNumber(
  from: number,
  to: number,
  step: (value: number, done: boolean) => void,
  options: { ms?: number; wait?: number } = {},
) {
  if (reduced() || document.visibilityState === 'hidden') {
    step(to, true);
    return () => undefined;
  }
  const { ms = 560, wait = 0 } = options;
  const start = performance.now() + wait;
  const run = (now: number) => {
    const t = Math.min(1, Math.max(0, (now - start) / ms));
    step(from + (to - from) * settle(t), t >= 1);
    return t < 1;
  };
  running.add(run);
  frame ||= requestAnimationFrame(beat);
  return () => void running.delete(run);
}
