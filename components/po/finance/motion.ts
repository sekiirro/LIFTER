'use client';

/**
 * How both Finance directions move.
 *
 * 1. Money keeps its identity. A piece already on screen travels to its next place; it is never replaced by a copy.
 * 2. One clock. Position, size and the figure that names them settle together.
 * 3. Any move can be turned round halfway: a new target is taken from where the piece is, at the speed it has.
 */
import { useReducedMotion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

export const OUT = [0.23, 1, 0.32, 1] as const;
export const GLIDE = [0.32, 0.72, 0, 1] as const;
export const travel = {
  type: 'spring',
  visualDuration: 0.38,
  bounce: 0,
} as const;
/** The same clock as the drawing's own glide, so a panel and the picture it pushes aside never overlap on the way. */
export const STAGE = 0.52;
export const push = {
  type: 'spring',
  mass: 1,
  stiffness: (6.2 / STAGE) ** 2,
  damping: (2 * 6.2) / STAGE,
  restDelta: 0.3,
  restSpeed: 4,
} as const;
export const leave = { duration: 0.12, ease: OUT } as const;

/** Critically damped, solved exactly, so a slow frame lands where a fast one would. */
export function settle(
  x: number,
  v: number,
  to: number,
  w: number,
  dt: number,
): [number, number] {
  const d = x - to,
    k = v + w * d,
    e = Math.exp(-w * dt);
  return [to + (d + k * dt) * e, (v - w * k * dt) * e];
}
/** Seconds until it looks done, as the frequency of the spring. */
export const pace = (secs: number) => 6.2 / secs;

type Cell = { x: number; v: number; to: number };
export type Values = Record<string, number>;
/**
 * Many numbers on one clock. `draw` gets every value on every frame and writes it straight to the page.
 * A key seen for the first time starts at `enter(key)` when there is one, otherwise it is already there.
 */
export function useGlide(
  to: Values,
  draw: (v: Values) => void,
  o: {
    secs?: number;
    enter?: (key: string, v: Values) => number | undefined;
    still?: boolean;
    /** Keys that should be done well before the rest, such as something leaving. */ quick?: (
      key: string,
      to: number,
    ) => boolean;
  } = {},
) {
  const reduced = !!useReducedMotion();
  const still = o.still || reduced;
  const cells = useRef(new Map<string, Cell>());
  const frame = useRef(0);
  const latest = useRef({ draw, w: pace(o.secs ?? 0.46), quick: o.quick });
  const out = useRef<Values>({});
  useLayoutEffect(() => {
    latest.current = { draw, w: pace(o.secs ?? 0.46), quick: o.quick };
  });
  const key = JSON.stringify(to);
  useLayoutEffect(() => {
    const m = cells.current,
      v = out.current;
    /* What appears may come out of something that goes in the same moment, so that is still here to ask. */
    const had = { ...v };
    for (const k of m.keys())
      if (!(k in to)) {
        m.delete(k);
        delete v[k];
      }
    for (const [k, t] of Object.entries(to)) {
      const c = m.get(k);
      if (c) c.to = t;
      else {
        const x = (still ? undefined : o.enter?.(k, had)) ?? t;
        m.set(k, { x, v: 0, to: t });
        v[k] = x;
      }
    }
    if (still) {
      for (const [k, c] of m) {
        c.x = c.to;
        c.v = 0;
        v[k] = c.to;
      }
      latest.current.draw(v);
      return;
    }
    latest.current.draw(v);
    if (frame.current) return;
    let last = performance.now();
    const step = (time: number) => {
      const dt = Math.min(0.2, Math.max(0.001, (time - last) / 1000));
      last = time;
      let busy = false;
      for (const [k, c] of m) {
        if (c.x === c.to && !c.v) continue;
        [c.x, c.v] = settle(
          c.x,
          c.v,
          c.to,
          latest.current.w * (latest.current.quick?.(k, c.to) ? 2.6 : 1),
          dt,
        );
        if (Math.abs(c.x - c.to) < 0.02 && Math.abs(c.v) < 0.4) {
          c.x = c.to;
          c.v = 0;
        } else busy = true;
        v[k] = c.x;
      }
      latest.current.draw(v);
      frame.current = busy ? requestAnimationFrame(step) : 0;
    };
    frame.current = requestAnimationFrame(step);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, still]);
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    },
    [],
  );
  /** Draws again with what is there, after the page itself changed. */
  return useCallback(() => latest.current.draw(out.current), []);
}

export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null),
    seen = useRef<T | null>(null),
    watch = useRef<ResizeObserver | null>(null);
  const [size, set] = useState({ w: 0, h: 0 });
  /* The element may arrive after the first drawing, once its numbers have. */
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === seen.current) return;
    watch.current?.disconnect();
    seen.current = el;
    if (!el) return;
    const read = () =>
      el.clientWidth &&
      set((s) =>
        Math.abs(s.w - el.clientWidth) < 1 &&
        Math.abs(s.h - el.clientHeight) < 1
          ? s
          : { w: el.clientWidth, h: el.clientHeight },
      );
    read();
    watch.current = new ResizeObserver(read);
    watch.current.observe(el);
  });
  useEffect(
    () => () => {
      watch.current?.disconnect();
      seen.current = null;
    },
    [],
  );
  return [ref, size] as const;
}
