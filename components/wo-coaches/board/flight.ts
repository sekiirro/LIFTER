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
      el.className = 'ar-fly';
      el.setAttribute('aria-hidden', 'true');
      if (lit) el.dataset.lit = '';
      el.append(copy);
      const first = to.getBoundingClientRect();
      el.style.width = `${first.width}px`;
      room.append(el);
      to.style.visibility = 'hidden';
      /* The rim of a plate rolls the way it goes; the number on it stays upright and can be read all the way. */
      const rim = copy.querySelector<SVGGElement>('.pl-roll');
      const t0 = performance.now();
      let frame = 0;
      const step = (t: number) => {
        const p = Math.min(1, Math.max(0, (t - t0) / TIME));
        const e = ease(p);
        const base = room.getBoundingClientRect();
        const b = to.getBoundingClientRect();
        const s = (a.width + (b.width - a.width) * e) / b.width;
        const x = a.left + (b.left - a.left) * e - base.left;
        /* Over whoever stands between the two, never through them. */
        const lift = Math.sin(Math.PI * e) * 160;
        const foot = a.bottom + (b.bottom - a.bottom) * e - base.top - lift;
        el.style.transform = `translate(${x}px, ${foot}px) translateY(-100%) scale(${s})`;
        rim?.setAttribute(
          'transform',
          `rotate(${(1 - e) * (a.left < b.left ? -360 : 360)} 100 100)`,
        );
        if (p < 1) frame = requestAnimationFrame(step);
        else stop();
      };
      now.current = () => {
        cancelAnimationFrame(frame);
        el.remove();
        to.style.visibility = '';
      };
      step(t0);
    },
    [stop],
  );
  return { fly, stop };
}
