'use client';

/** Small things all three pages use: the caption, the day ruler, the arrival. */
import { Check } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { whole } from './words';
import { useFin } from './store';
import { Roll, useUnit } from './ui';
import { OUT, type Values } from './motion';
import type { Cur } from './model';

export const egp = (minor: number) => whole(Math.round(minor / 100));
/** "13,200 EGP", figure first in both languages, safe inside a sentence of either. */
export function useAmount() {
  const unit = useUnit();
  return useCallback(
    (minor: number, cur: Cur = 'EGP', sign = false) =>
      `\u2066${sign && minor > 0 ? '+' : minor < 0 ? '−' : ''}${whole(Math.abs(Math.round(minor / 100)))}\u2069 ${unit(cur)}`,
    [unit],
  );
}

/**
 * The one place that speaks. Its subject changes, its shape does not: a line that names it, one number, one sentence.
 * The line and the sentence are replaced; the number is the same number all the time and turns to its new value.
 */
export function Caption({
  id,
  name,
  minor,
  cur = 'EGP',
  aside,
  say,
  children,
  drawn,
  still,
  back,
  raw,
  wide,
}: {
  /** Another day is being tried: the number is simply there, nothing rolls. */ still?: boolean;
  /** Has a second column. */ wide?: boolean;
  /** What it speaks about. */ id: string;
  name: ReactNode;
  minor: number | null;
  cur?: Cur;
  aside?: ReactNode;
  say: ReactNode;
  children?: ReactNode;
  /** Not the whole month, or not kept yet. */ drawn?: boolean;
  back?: () => void;
  raw?: ReactNode;
}) {
  const unit = useUnit(),
    { note, x } = useFin();
  return (
    <div className="sx-cap" data-id={id} data-wide={wide || undefined}>
      <Turn id={`n${id}`} className="sx-cap-name">
        {name}
      </Turn>
      <div
        className="sx-cap-num"
        data-drawn={drawn || undefined}
        data-still={still || undefined}
      >
        {raw ??
          (minor === null ? null : (
            <strong>
              <Roll>{egp(minor)}</Roll>
              <small>{unit(cur)}</small>
            </strong>
          ))}
        <AnimatePresence initial={false} mode="popLayout">
          {aside ? (
            <motion.span
              key="aside"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.12 } }}
              transition={{ duration: 0.3, ease: OUT }}
            >
              {aside}
            </motion.span>
          ) : null}
        </AnimatePresence>
      </div>
      {/* What an action did is said here too, and nowhere else. */}
      <Turn id={note ? `n${note.id}` : `s${id}`} className="sx-cap-say">
        {note ? (
          <em
            className="sx-news"
            data-bad={note.bad || undefined}
            role="status"
          >
            {note.bad ? null : (
              <Check size={17} strokeWidth={2.8} aria-hidden />
            )}
            {note.text}
          </em>
        ) : (
          say
        )}
      </Turn>
      {children}
      {back ? (
        <span className="sr-only">
          <button type="button" onClick={back}>
            {x.back}
          </button>
        </span>
      ) : null}
    </div>
  );
}
/** One line takes the place of another: the old one is gone before the new one has settled, so they are never read together. */
export function Turn({
  id,
  className,
  children,
}: {
  id: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <AnimatePresence initial={false} mode="popLayout">
        <motion.div
          key={id}
          initial={{ opacity: 0, y: 7 }}
          animate={{
            opacity: 1,
            y: 0,
            transition: { duration: 0.32, ease: OUT, delay: 0.05 },
          }}
          exit={{ opacity: 0, transition: { duration: 0.09 } }}
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/**
 * The first time today everything comes up the last few pixels into its place, from the start side to the end, in half a second. It is laid over the numbers, not
 * put into them, so anything pressed in the meantime works at once and simply ends it.
 */
export function useArrival(key: string, on: boolean) {
  const at = useRef(1),
    [run, setRun] = useState(0),
    again = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    if (!on) return;
    let was: string | null = null;
    try {
      was = sessionStorage.getItem(key);
      sessionStorage.setItem(key, '1');
    } catch {
      /* A private window simply sees it again. */
    }
    if (was || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    at.current = 0;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- whether it was seen before is only known in the browser
    setRun(1);
    let raf = 0,
      first = 0,
      fast = 1;
    const end = () => {
      fast = 5;
    };
    const step = (t: number) => {
      first ||= t;
      at.current = Math.min(
        1,
        at.current + (Math.min(100, t - first) / 560) * fast,
      );
      first = t;
      again.current?.();
      if (at.current < 1) raf = requestAnimationFrame(step);
      else setRun(0);
    };
    raf = requestAnimationFrame(step);
    window.addEventListener('pointerdown', end, true);
    window.addEventListener('keydown', end, true);
    return () => {
      cancelAnimationFrame(raf);
      at.current = 1;
      window.removeEventListener('pointerdown', end, true);
      window.removeEventListener('keydown', end, true);
    };
  }, [key, on]);
  /** The numbers as they look on the way up. */
  const UP = 20;
  const lift = useCallback(
    (
      v: Values,
      W: number,
      floor: number,
      rtl: boolean,
      front = false,
    ): Values => {
      const a = at.current;
      if (a >= 1) return v;
      const o: Values = { ...v },
        ease = (x: number, y = 0) => {
          const u = Math.max(
            0,
            Math.min(
              1,
              a * 1.5 -
                (front ? Math.min(1, y / floor) : rtl ? 1 - x / W : x / W) *
                  0.5,
            ),
          );
          return 1 - (1 - u) ** 4;
        };
      for (const k in v) {
        if (
          front &&
          (k.startsWith('p|') || k.startsWith('s|')) &&
          k.endsWith('|y')
        ) {
          const e = ease(0, v[k]),
            op = k.slice(0, -1) + 'o';
          o[k] = v[k]! + UP * (1 - e);
          o[op] = v[op]! * Math.min(1, e * 1.5);
        } else if (k.startsWith('p|') && k.endsWith('|y')) {
          const e = ease(v[k.slice(0, -1) + 'x']!, v[k]);
          o[k] = v[k]! + UP * (1 - e);
          o[k.slice(0, -1) + 'o'] =
            v[k.slice(0, -1) + 'o']! * Math.min(1, e * 1.6);
        } else if (k.startsWith('s|') && k.endsWith('|y')) {
          const e = ease(
            (v[k.slice(0, -1) + 'a']! + v[k.slice(0, -1) + 'b']!) / 2,
            v[k],
          );
          o[k] = v[k]! + UP * (1 - e);
          o[k.slice(0, -1) + 'o'] =
            v[k.slice(0, -1) + 'o']! * Math.min(1, e * 1.5);
        } else if (k.startsWith('t|') && k.endsWith('|y')) {
          const e = ease(
            (v[k.slice(0, -1) + 'a']! + v[k.slice(0, -1) + 'b']!) / 2,
            v[k],
          );
          o[k] = v[k]! + UP * (1 - e);
        } else if (k.startsWith('o|') || k === 'n|level')
          o[k] = v[k]! + UP * (1 - ease(0));
      }
      return o;
    },
    [],
  );
  return { lift, again, rising: !!run, at };
}
export const useLatest = <T,>(x: T) => {
  const r = useRef(x);
  useLayoutEffect(() => {
    r.current = x;
  });
  return r;
};
export function useMounted() {
  const [m, set] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- true only after the browser has drawn it
  useEffect(() => set(true), []);
  return m;
}
