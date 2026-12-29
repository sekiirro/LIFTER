import { useCallback, useEffect, useRef } from 'react';

const TIME = 420;
const ease = (p: number) => 1 - (1 - p) ** 3;
/**
 * The same figure on its way between its row and the stage. A copy travels and the real one waits where it will stand, so
 * nothing about the page depends on it: a new press ends it at once. It follows the place it is going to, frame by frame:
 * a block that is still rising is met where it is, and nobody is ever left standing in the air above it.
 */
export function useFlight() {
  const now = useRef<(() => void) | null>(null);
  const stop = useCallback(() => {
    now.current?.();
    now.current = null;
  }, []);
  useEffect(() => stop, [stop]);
  const fly = useCallback(
    (
      copy: HTMLElement,
      room: HTMLElement,
      a: DOMRect,
      to: HTMLElement,
      lit?: boolean,
    ) => {
      stop();
      const el = document.createElement('div');
      el.className = 'gar-fly';
      el.setAttribute('aria-hidden', 'true');
      if (lit) el.dataset.lit = '';
      el.append(copy);
      const first = to.getBoundingClientRect();
      el.style.width = `${first.width}px`;
      room.append(el);
      const tall = el.offsetHeight;
      to.style.visibility = 'hidden';
      /* Counted in frames that were drawn: a slow first one delays the trip, it does not swallow it. */
      let last = 0;
      let gone = 0;
      let frame = 0;
      const step = (t: number) => {
        if (last) gone += Math.min(34, t - last);
        last = t;
        const p = Math.min(1, gone / TIME);
        const e = ease(p);
        const base = room.getBoundingClientRect();
        const b = to.getBoundingClientRect();
        const s = (a.width + (b.width - a.width) * e) / b.width;
        const x = a.left + (b.left - a.left) * e - base.left;
        /* Over whoever stands between the two, never through them, and never out of the panel over what is above it. */
        const flat = a.bottom + (b.bottom - a.bottom) * e - base.top;
        const top = Math.min(8, a.top - base.top, b.top - base.top);
        const lift = Math.min(
          Math.sin(Math.PI * e) * 160,
          Math.max(0, flat - tall * s - top),
        );
        const foot = flat - lift;
        /* Round like the face in the row at that end, whole at the stage's; the cut edge is never seen in the air. */
        const k = lit ? 1 - e : e;
        el.style.clipPath = `inset(${-20 * (1 - k)}% ${-12 * (1 - k)}% ${26 * k}% round ${50 * k}%)`;
        el.style.transform = `translate(${x}px, ${foot}px) translateY(-100%) scale(${s})`;
        if (p < 1) frame = requestAnimationFrame(step);
        else stop();
      };
      now.current = () => {
        cancelAnimationFrame(frame);
        el.remove();
        to.style.visibility = '';
      };
      step(0);
    },
    [stop],
  );
  return { fly, stop };
}
