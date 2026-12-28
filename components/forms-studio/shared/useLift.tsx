'use client';

/**
 * Picking things up. One small engine for both directions:
 * - the lifted object follows the pointer directly and leans a little with speed;
 * - the page underneath is the real result of the move, so neighbours make room and what you see is
 *   what you get; the object's own hidden rows hold the gap;
 * - letting go flies it into the gap, cancelling flies it home, a forbidden spot says why;
 * - near an edge the page scrolls, faster the closer you are.
 * Every move also exists as a key and as a menu command; those do not use this file.
 */
import {
  animate,
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  useVelocity,
} from 'motion/react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { useWords } from './studio';

export type LiftPoint = {
  /** Pointer, in viewport pixels. */
  x: number;
  y: number;
  /** Top-left corner of the lifted object, in viewport pixels. */
  left: number;
  top: number;
  dx: number;
  dy: number;
  width: number;
  height: number;
};
type Active<S> = {
  ids: string[];
  spot: S;
  refusal: string | null;
  width: number;
  height: number;
};

export function useLift<S>({
  scroller,
  begin,
  locate,
  same,
  commit,
  cancel,
  overlay,
  land,
  hold = 240,
}: {
  scroller: RefObject<HTMLElement | null>;
  /** Called with the pressed id; returns what is lifted, its box, and the spot it starts from. */
  begin: (id: string) => { ids: string[]; box: DOMRect; spot: S } | null;
  locate: (
    point: LiftPoint,
    current: S,
    ids: readonly string[],
  ) => { spot: S; refusal?: string | null };
  same: (a: S, b: S) => boolean;
  commit: (ids: string[], spot: S) => void;
  cancel?: () => void;
  overlay: (ids: string[], refusal: string | null, spot: S) => ReactNode;
  /** Where the object will rest, when the page positions things itself. */
  land?: (ids: string[], spot: S) => DOMRect | null;
  /** Long press before a finger lifts something. */
  hold?: number;
}) {
  const reduced = useReducedMotion() === true;
  const { ar } = useWords();
  const [active, setActive] = useState<Active<S> | null>(null);
  const [landing, setLanding] = useState(false);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const lean = useSpring(
    useTransform(useVelocity(x), [-1800, 0, 1800], [-2.2, 0, 2.2]),
    { stiffness: 300, damping: 30 },
  );
  const live = useRef<{
    active: Active<S>;
    home: S;
    box: DOMRect;
    sx: number;
    sy: number;
    px: number;
    py: number;
    pointer: number;
  } | null>(null);
  const api = useRef({ begin, locate, same, commit, cancel, land });
  useEffect(() => {
    api.current = { begin, locate, same, commit, cancel, land };
  });
  const clean = useRef<(() => void) | null>(null);

  const place = useCallback(() => {
    const l = live.current;
    if (!l) return;
    const left = l.box.left + l.px - l.sx,
      top = l.box.top + l.py - l.sy;
    x.set(left);
    y.set(top);
    const found = api.current.locate(
      {
        x: l.px,
        y: l.py,
        left,
        top,
        dx: l.px - l.sx,
        dy: l.py - l.sy,
        width: l.box.width,
        height: l.box.height,
      },
      l.active.spot,
      l.active.ids,
    );
    const refusal = found.refusal ?? null;
    if (
      !api.current.same(found.spot, l.active.spot) ||
      refusal !== l.active.refusal
    ) {
      l.active = { ...l.active, spot: found.spot, refusal };
      setActive(l.active);
    }
  }, [x, y]);

  const finish = useCallback(
    (keep: boolean) => {
      const l = live.current;
      clean.current?.();
      if (!l) return;
      live.current = null;
      document.documentElement.removeAttribute('data-fs-lifting');
      // Letting go is not a click on whatever is underneath.
      const swallow = (e: MouseEvent) => {
        e.stopPropagation();
        e.preventDefault();
      };
      window.addEventListener('click', swallow, true);
      window.setTimeout(
        () => window.removeEventListener('click', swallow, true),
        60,
      );
      const go = keep && !l.active.refusal;
      if (!go) setActive({ ...l.active, spot: l.home, refusal: null });
      setLanding(true);
      // Wait one frame so the gap is where it will stay, then fly to it.
      requestAnimationFrame(() => {
        const slot = document.querySelector<HTMLElement>(
          `[data-lift-id="${CSS.escape(l.active.ids[0] ?? '')}"]`,
        );
        const to =
          (go
            ? api.current.land?.(l.active.ids, l.active.spot)
            : api.current.land
              ? api.current.land(l.active.ids, l.home)
              : null) ?? (slot ? layoutRect(slot) : l.box);
        const end = () => {
          if (go) api.current.commit(l.active.ids, l.active.spot);
          else api.current.cancel?.();
          setActive(null);
          setLanding(false);
        };
        if (reduced) {
          end();
          return;
        }
        const opts = {
          type: 'spring',
          stiffness: 460,
          damping: 36,
          mass: 0.7,
        } as const;
        void Promise.all([
          animate(x, to.left, opts),
          animate(y, to.top, opts),
        ]).then(end);
      });
    },
    [reduced, x, y],
  );

  const start = useCallback(
    (
      id: string,
      e: { clientX: number; clientY: number; pointerId: number },
    ) => {
      if (live.current) return;
      const got = api.current.begin(id);
      if (!got) return;
      const first: Active<S> = {
        ids: got.ids,
        spot: got.spot,
        refusal: null,
        width: got.box.width,
        height: got.box.height,
      };
      live.current = {
        active: first,
        home: got.spot,
        box: got.box,
        sx: e.clientX,
        sy: e.clientY,
        px: e.clientX,
        py: e.clientY,
        pointer: e.pointerId,
      };
      x.jump(got.box.left);
      y.jump(got.box.top);
      setActive(first);
      document.documentElement.setAttribute('data-fs-lifting', '');
      if (
        'vibrate' in navigator &&
        window.matchMedia('(pointer: coarse)').matches
      )
        navigator.vibrate?.(8);
      let raf = 0;
      const frame = () => {
        const l = live.current,
          el = scroller.current;
        if (!l) return;
        if (el) {
          const r =
            el === document.scrollingElement
              ? new DOMRect(0, 0, innerWidth, innerHeight)
              : el.getBoundingClientRect();
          const zone = Math.min(96, r.height * 0.18);
          const up = zone - (l.py - r.top),
            down = zone - (r.bottom - l.py);
          const speed =
            up > 0
              ? -Math.pow(Math.min(1, up / zone), 2) * 18
              : down > 0
                ? Math.pow(Math.min(1, down / zone), 2) * 18
                : 0;
          if (speed) {
            const before = el.scrollTop;
            el.scrollTop += speed;
            if (el.scrollTop !== before) place();
          }
        }
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      const move = (ev: PointerEvent) => {
        const l = live.current;
        if (!l || ev.pointerId !== l.pointer) return;
        l.px = ev.clientX;
        l.py = ev.clientY;
        place();
      };
      const up = (ev: PointerEvent) => {
        if (ev.pointerId === live.current?.pointer) finish(true);
      };
      const lost = () => finish(false);
      const key = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          finish(false);
        }
      };
      const stop = (ev: TouchEvent) => ev.preventDefault();
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', lost);
      window.addEventListener('keydown', key, true);
      window.addEventListener('touchmove', stop, { passive: false });
      window.addEventListener('blur', lost);
      clean.current = () => {
        cancelAnimationFrame(raf);
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', lost);
        window.removeEventListener('keydown', key, true);
        window.removeEventListener('touchmove', stop);
        window.removeEventListener('blur', lost);
        clean.current = null;
      };
    },
    [finish, place, scroller, x, y],
  );
  useEffect(() => () => clean.current?.(), []);

  /** On a grip: lifts after 4 px. On a whole object under a finger: lifts after a short hold. */
  const grip = useCallback(
    (id: string, mode: 'grip' | 'hold' = 'grip') => ({
      onPointerDown: (e: ReactPointerEvent) => {
        if (e.button !== 0 || live.current) return;
        if (mode === 'hold' && e.pointerType === 'mouse') return;
        const from = {
          clientX: e.clientX,
          clientY: e.clientY,
          pointerId: e.pointerId,
        };
        const off = () => {
          window.clearTimeout(timer);
          window.removeEventListener('pointermove', look);
          window.removeEventListener('pointerup', off);
          window.removeEventListener('pointercancel', off);
        };
        const look = (ev: PointerEvent) => {
          const far = Math.hypot(
            ev.clientX - from.clientX,
            ev.clientY - from.clientY,
          );
          if (mode === 'hold') {
            if (far > 8) off();
            return;
          }
          if (far > 4) {
            off();
            start(id, from);
            if (live.current) {
              live.current.px = ev.clientX;
              live.current.py = ev.clientY;
              place();
            }
          }
        };
        const timer =
          mode === 'hold'
            ? window.setTimeout(() => {
                off();
                start(id, from);
              }, hold)
            : 0;
        if (mode === 'grip') e.preventDefault();
        window.addEventListener('pointermove', look);
        window.addEventListener('pointerup', off);
        window.addEventListener('pointercancel', off);
      },
    }),
    [hold, place, start],
  );

  const node =
    typeof document === 'undefined'
      ? null
      : createPortal(
          <AnimatePresence>
            {active ? (
              <motion.div
                className="fr-fs-lift"
                data-fs
                dir={ar ? 'rtl' : 'ltr'}
                data-refused={active.refusal ? '' : undefined}
                data-landing={landing || undefined}
                style={{
                  x,
                  y,
                  inlineSize: active.width,
                  ['--lift-h' as string]: `${active.height}px`,
                  rotate: reduced ? 0 : lean,
                }}
                initial={reduced ? false : { scale: 1 }}
                animate={{ scale: reduced || landing ? 1 : 1.02 }}
                exit={{ opacity: 0, transition: { duration: 0.001 } }}
                transition={{
                  type: 'spring',
                  stiffness: 520,
                  damping: 34,
                  mass: 0.45,
                }}
              >
                {overlay(active.ids, active.refusal, active.spot)}
              </motion.div>
            ) : null}
          </AnimatePresence>,
          document.body,
        );

  return { active, landing, grip, start, node, lifting: active !== null };
}

/** An element's box at rest: where it will be once its running layout animation ends. */
export function layoutRect(el: HTMLElement): DOMRect {
  const now = el.getBoundingClientRect();
  const t = getComputedStyle(el).transform;
  const m = t && t !== 'none' ? new DOMMatrixReadOnly(t) : null;
  return new DOMRect(
    now.left - (m?.m41 ?? 0),
    now.top - (m?.m42 ?? 0),
    el.offsetWidth,
    el.offsetHeight,
  );
}
