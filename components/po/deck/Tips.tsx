'use client';

/**
 * One tooltip for the whole shell. The first one waits; after that it glides from control to control,
 * so scanning the rail reads like moving one label, not opening ten. Pointer and keyboard focus alike.
 */
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Kbd } from './shared';

type Tip = {
  text: string;
  keys?: string[];
  n?: string;
  rail: boolean;
  x: number;
  y: number;
};
const WAIT = 380;
const LINGER = 120;

export function Tips({ dir }: { dir: string }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const timer = useRef(0);
  const warm = useRef(false);
  const rtl = dir === 'rtl';
  useEffect(() => {
    const show = (el: HTMLElement, now: boolean) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(
        () => {
          if (!el.isConnected) return;
          const r = el.getBoundingClientRect();
          /* In the folded menu every tip lies beside it: a card at the foot of the window has no room below, and a
             gym's name can be any length. */
          const rail = !!el.closest('.dk-side, .dk-card, .dk-pocket');
          warm.current = true;
          setTip({
            text: el.dataset.tip!,
            keys: el.dataset.tipKey?.split(' '),
            n: el.dataset.tipN,
            rail,
            x: rail
              ? rtl
                ? document.documentElement.clientWidth - 72 - 4
                : 76
              : Math.min(
                  window.innerWidth - 110,
                  Math.max(110, r.left + r.width / 2),
                ),
            y: rail
              ? Math.min(
                  window.innerHeight - 24,
                  r.top + Math.min(r.height, 48) / 2,
                )
              : r.bottom + 8,
          });
        },
        now || warm.current ? 0 : WAIT,
      );
    };
    const hide = (wait = LINGER) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        setTip(null);
        timer.current = window.setTimeout(() => (warm.current = false), 300);
      }, wait);
    };
    const find = (t: EventTarget | null) =>
      t instanceof Element
        ? t.closest<HTMLElement>('.dk-shell [data-tip], .dk-tip')
        : null;
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const el = find(e.target);
      // Moving onto the label keeps it (WCAG 1.4.13).
      if (el?.matches('.dk-tip')) window.clearTimeout(timer.current);
      else if (el) show(el, false);
      else hide();
    };
    const focus = (e: FocusEvent) => {
      const el = find(e.target);
      if (el && (e.target as Element).matches(':focus-visible')) show(el, true);
      else hide(0);
    };
    const off = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== 'Escape') return;
      hide(0);
    };
    document.addEventListener('pointerover', over);
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', off);
    document.addEventListener('pointerdown', off);
    document.addEventListener('keydown', off);
    return () => {
      window.clearTimeout(timer.current);
      document.removeEventListener('pointerover', over);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', off);
      document.removeEventListener('pointerdown', off);
      document.removeEventListener('keydown', off);
    };
  }, [rtl]);
  return (
    <AnimatePresence>
      {tip ? (
        /* Controls already carry these words as their accessible name. */
        <motion.div
          key={tip.rail ? 'rail' : 'bar'}
          className="dk-tip"
          data-rail={tip.rail || undefined}
          aria-hidden
          initial={{ x: tip.x, y: tip.y, opacity: 0, scale: 0.97 }}
          animate={{ x: tip.x, y: tip.y, opacity: 1, scale: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.08 } }}
          transition={{
            type: 'spring',
            visualDuration: 0.18,
            bounce: 0,
            opacity: { duration: 0.12 },
          }}
        >
          <span>
            {tip.text}
            {tip.n ? <b>{tip.n}</b> : null}
            {tip.keys ? (
              <span className="dk-keys">
                {tip.keys.map((k) => (
                  <Kbd key={k}>{k}</Kbd>
                ))}
              </span>
            ) : null}
          </span>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
