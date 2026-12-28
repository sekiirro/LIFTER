'use client';

/**
 * The dates above the board. Pointing at a bar lights its own date and draws a line down to it. The light travels from
 * bar to bar instead of blinking, and only this small part draws itself again: the board never hears of it.
 */
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { createPortal } from 'react-dom';
import {
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from 'react';

export type Moment = { x: number; y: number; text: string };
export type AxisHandle = { point: (m: Moment) => void; leave: () => void };
const SPRING = { type: 'spring', visualDuration: 0.2, bounce: 0 } as const;

export function When({
  ref,
  past,
  dir,
  ticks,
  lines,
}: {
  ref: Ref<AxisHandle>;
  past: number;
  /** Where the line is drawn: under the bars, not over them. */
  lines: HTMLElement | null;
  dir: 'rtl' | 'ltr';
  ticks: readonly { x: number; text: string; thin: boolean; far: boolean }[];
}) {
  const still = useReducedMotion();
  const [at, setAt] = useState<Moment | null>(null);
  const timer = useRef(0);
  const pill = useRef<HTMLSpanElement>(null);
  const [half, setHalf] = useState(48);
  useImperativeHandle(ref, () => ({
    point: (m) => {
      clearTimeout(timer.current);
      setAt(m);
    },
    /* A short grace, so crossing the gap between two bars does not blink. */
    leave: () => {
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setAt(null), 90);
    },
  }));
  useLayoutEffect(() => {
    if (at && pill.current) setHalf(pill.current.offsetWidth / 2);
  }, [at]);
  const x = at ? Math.max(half - 8, Math.min(at.x, past - half - 44)) : 0;
  const move = still ? { duration: 0 } : SPRING;
  return (
    <>
      {ticks.map((k) => (
        <span
          key={k.x}
          className="ln-tick-at"
          data-far={k.far || undefined}
          data-thin={k.thin || undefined}
          /* Never two dates on top of each other. */
          data-dim={
            !at
              ? undefined
              : Math.abs(k.x * past - x) < half + 34
                ? 'out'
                : 'low'
          }
          style={{ left: `${k.x * 100}%` }}
        >
          <bdi>{k.text}</bdi>
        </span>
      ))}
      <AnimatePresence>
        {at ? (
          <motion.span
            key="when"
            className="ln-when"
            dir={dir}
            initial={{ x, opacity: 0 }}
            animate={{ x, opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            transition={{ x: move, opacity: { duration: 0.12 } }}
          >
            <span ref={pill}>
              <bdi>{at.text}</bdi>
            </span>
          </motion.span>
        ) : null}
      </AnimatePresence>
      {lines
        ? createPortal(
            <AnimatePresence>
              {at ? (
                <motion.i
                  key="line"
                  className="ln-when-line"
                  style={{ originY: 0 }}
                  initial={{ x: at.x, scaleY: Math.max(0, at.y), opacity: 0 }}
                  animate={{
                    x: at.x,
                    scaleY: Math.max(0, at.y),
                    opacity: 0.55,
                  }}
                  exit={{ opacity: 0, transition: { duration: 0.1 } }}
                  transition={{
                    x: move,
                    scaleY: move,
                    opacity: { duration: 0.12 },
                  }}
                />
              ) : null}
            </AnimatePresence>,
            lines,
          )
        : null}
    </>
  );
}
