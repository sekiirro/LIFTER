import { GYM_SETTLE } from '../../../lib/design/gym-light';

/**
 * The card's spring as a plain function of time. A browser that is busy drawing the next page cannot run a script for
 * every frame, but it can keep playing keyframes it was given beforehand: the same curve is used for both.
 */
const W = (2 * Math.PI) / (GYM_SETTLE.visualDuration * 1.2);
/** By now what is left is less than a tenth of a pixel. */
export const GLIDE_MS = 700;
const STEPS = 42;

export type Glide = { to: number; begun: number; at: (now: number) => number };

/** Critically damped. `speed` is per second; more than the spring can take without passing its place is left out. */
export function glideTo(
  from: number,
  to: number,
  speed: number,
  begun: number,
): Glide {
  const d = from - to;
  const most = W * Math.abs(d);
  const v = Math.max(-most, Math.min(most, speed));
  return {
    to,
    begun,
    at: (now) => {
      const t = Math.max(0, now - begun) / 1000;
      return t * 1000 >= GLIDE_MS
        ? to
        : to + (d + (v + W * d) * t) * Math.exp(-W * t);
    },
  };
}

export const speedOf = (g: Glide, now: number) =>
  (g.at(now + 4) - g.at(now - 4 < g.begun ? g.begun : now - 4)) /
  ((now - 4 < g.begun ? 4 + now - g.begun : 8) / 1000);

/** Plays the curve on an element without needing the script again. `place` says where it stands, in pixels. */
export function play(
  el: HTMLElement,
  g: Glide,
  place: (v: number) => number,
): Animation | null {
  if (!el.animate) return null;
  const run = el.animate(
    Array.from({ length: STEPS + 1 }, (_, i) => ({
      transform: `translateX(${place(g.at(g.begun + (GLIDE_MS * i) / STEPS)).toFixed(2)}px)`,
    })),
    { duration: GLIDE_MS, fill: 'both' },
  );
  run.startTime = g.begun;
  return run;
}
