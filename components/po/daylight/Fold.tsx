'use client';

/** Opens a place under what was pressed and closes it again. It can be turned around half way, and Escape closes it alone. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { still, useEscape } from './ui';

export function Fold({
  on,
  onClose,
  children,
}: {
  on: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const [there, setThere] = useState(on);
  const [wide, setWide] = useState(false);
  const el = useRef<HTMLDivElement>(null);
  if (on && !there) setThere(true);
  useEscape(on, onClose);
  useEffect(() => {
    if (on) {
      let id = requestAnimationFrame(
        () => (id = requestAnimationFrame(() => setWide(true))),
      );
      /* All of it should be on the screen, above whatever is waiting to be saved. */
      const see = window.setTimeout(() => {
        const me = el.current;
        const r = me?.getBoundingClientRect();
        if (!me || !r) return;
        const dock =
          parseFloat(getComputedStyle(me).getPropertyValue('--dock')) || 0;
        const floor = window.innerHeight - Math.max(96, dock + 48);
        if (r.bottom > floor)
          window.scrollBy({
            top: Math.min(r.bottom - floor + 14, r.top - 90),
            behavior: still() ? 'instant' : 'smooth',
          });
      }, 260);
      return () => {
        cancelAnimationFrame(id);
        window.clearTimeout(see);
      };
    }
    const id = window.setTimeout(() => {
      setThere(false);
      setWide(false);
    }, 420);
    return () => window.clearTimeout(id);
  }, [on]);
  if (!there) return null;
  return (
    <div
      ref={el}
      className="dl-fold"
      data-on={(on && wide) || undefined}
      inert={!on}
    >
      <div>{children}</div>
    </div>
  );
}
