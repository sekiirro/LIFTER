import { useCallback, useEffect, useRef } from 'react';

/**
 * The same figure on its way between its row and the stage. A copy travels and the real one waits where it will stand, so
 * nothing about the page depends on it: a new press ends it at once.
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
      b: DOMRect,
      hide: HTMLElement | null,
      lit?: boolean,
    ) => {
      stop();
      const base = room.getBoundingClientRect();
      const el = document.createElement('div');
      el.className = 'ar-fly';
      el.setAttribute('aria-hidden', 'true');
      if (lit) el.dataset.lit = '';
      el.append(copy);
      Object.assign(el.style, {
        left: `${b.left - base.left}px`,
        top: `${b.top - base.top}px`,
        width: `${b.width}px`,
        height: `${b.height}px`,
      });
      room.append(el);
      if (hide) hide.style.visibility = 'hidden';
      const s = a.width / b.width;
      const run = el.animate(
        [
          {
            transform: `translate(${a.left - b.left}px, ${a.top + a.height - b.top - b.height}px) scale(${s})`,
          },
          { transform: 'none' },
        ],
        { duration: 440, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' },
      );
      /* A plate rolls there: one turn, the way it goes. */
      copy
        .querySelector('.pl svg')
        ?.animate(
          [
            { rotate: a.left < b.left ? '-360deg' : '360deg' },
            { rotate: '0deg' },
          ],
          { duration: 440, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' },
        );
      const end = () => {
        run.cancel();
        el.remove();
        if (hide) hide.style.visibility = '';
      };
      now.current = end;
      run.onfinish = () => {
        if (now.current === end) stop();
      };
    },
    [stop],
  );
  return { fly, stop };
}
