'use client';

/** A number that rolls to its new value. It says the new one at once to whoever listens. */
import { useReducedMotion } from 'motion/react';
import { useLayoutEffect, useRef } from 'react';

export function Num({ n, from }: { n: number; from?: number }) {
  const box = useRef<HTMLSpanElement>(null),
    was = useRef(from ?? n),
    still = useReducedMotion();
  useLayoutEffect(() => {
    const old = was.current,
      el = box.current;
    was.current = n;
    if (!el || old === n || still) return;
    const up = n > old ? 1 : -1,
      gone = document.createElement('span');
    gone.textContent = String(old);
    gone.className = 'lb-num-old';
    el.append(gone);
    const o = { duration: 420, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
    el.firstElementChild!.animate(
      [
        { translate: `0 ${up * 70}%`, opacity: 0 },
        { translate: '0 0', opacity: 1 },
      ],
      o,
    );
    gone.animate(
      [
        { translate: '0 0', opacity: 1 },
        { translate: `0 ${up * -70}%`, opacity: 0 },
      ],
      { ...o, fill: 'forwards' },
    ).onfinish = () => gone.remove();
    return () => gone.remove();
  }, [n, still]);
  return (
    <span ref={box} className="lb-num">
      <span>{n}</span>
    </span>
  );
}
