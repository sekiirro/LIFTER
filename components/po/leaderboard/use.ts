'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';

/** How much room the page has. `wide`: the reader stands beside the orders. `phone`: the older order is only numbers. */
export type Room = 'wide' | 'mid' | 'phone';
const WIDE = '(min-width: 1360px)',
  PHONE = '(max-width: 699px)';
export const useRoom = (): Room =>
  useSyncExternalStore(
    (tell) => {
      const all = [WIDE, PHONE].map((q) => window.matchMedia(q));
      all.forEach((q) => q.addEventListener('change', tell));
      return () => all.forEach((q) => q.removeEventListener('change', tell));
    },
    () =>
      window.matchMedia(WIDE).matches
        ? 'wide'
        : window.matchMedia(PHONE).matches
          ? 'phone'
          : 'mid',
    () => 'wide',
  );

/**
 * Lets the first drawing start only once the page is calm: letters loaded and two frames in time. While a page still
 * wakes up, one long frame would swallow the whole of it. It never waits longer than a moment.
 */
export function useCalm() {
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let frame = 0,
      last = 0,
      good = 0;
    const from = performance.now(),
      go = () => void (el.dataset.go = ''),
      look = (now: number) => {
        good = last && now - last < 34 ? good + 1 : 0;
        last = now;
        if (good >= 2 || now - from > 1500) go();
        else frame = requestAnimationFrame(look);
      };
    void document.fonts.ready.then(() => {
      frame = requestAnimationFrame(look);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return box;
}
