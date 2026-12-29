'use client';

/**
 * The same decision on a phone. The sheet follows the finger from its heading, or from its content once that is at the
 * top; it resists upwards, and leaves with the speed it was let go with. One spring moves it, one transform draws it.
 */
import { animate, useMotionValue, useReducedMotion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useScrollKeys } from './glide';

const OPEN = { type: 'spring', duration: 0.42, bounce: 0 } as const;
const CLOSE = { type: 'spring', duration: 0.32, bounce: 0 } as const;
/** Where a flick would come to rest, as a scroll view reckons it. */
const coast = (v: number) => (v / 1000) * (0.998 / (1 - 0.998));

export function Sheet({
  label,
  closing,
  onClose,
  onClosed,
  head,
  children,
  id,
  there,
}: {
  label: string;
  closing: boolean;
  onClose: () => void;
  onClosed: () => void;
  head: ReactNode;
  children: ReactNode;
  id: string;
  /** The reader comes back to it: it is simply there, as they left it. */
  there?: boolean;
}) {
  const still = !!useReducedMotion();
  const atOnce = useRef(there);
  const dialog = useRef<HTMLDialogElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const grip = useRef<HTMLDivElement>(null);
  const roll = useRef<HTMLDivElement>(null);
  const y = useMotionValue(0);
  const push = useRef(0);
  const over = useRef(false);
  const cb = useRef({ onClose, onClosed });
  useEffect(() => {
    cb.current = { onClose, onClosed };
  });
  useScrollKeys(dialog);

  useLayoutEffect(() => {
    const d = dialog.current!;
    if (!d.open) d.showModal();
    const tall = () => box.current!.offsetHeight;
    let height = tall();
    const off = y.on('change', (v) => {
      if (!box.current || !veil.current) return;
      box.current.style.transform = `translateY(${v}px)`;
      veil.current.style.opacity = String(
        Math.max(0, Math.min(1, 1 - v / height)),
      );
    });
    const calm = still || atOnce.current;
    y.jump(calm ? 0 : height + 1);
    box.current!.style.transform = `translateY(${y.get()}px)`;
    veil.current!.style.opacity = calm ? '1' : '0';
    if (!calm) animate(y, 0, OPEN);
    /* When what it holds grows or shrinks, the top edge travels to its new place instead of jumping. */
    const seen = new ResizeObserver(() => {
      const next = tall();
      const by = next - height;
      height = next;
      if (still || Math.abs(by) < 1 || y.get() > next * 0.5) return;
      const v = y.getVelocity();
      y.jump(y.get() + by);
      animate(y, 0, { ...OPEN, duration: 0.34, velocity: v });
    });
    seen.observe(box.current!);
    return () => {
      off();
      seen.disconnect();
    };
  }, [y, still]);
  useEffect(() => {
    box.current
      ?.querySelector<HTMLElement>('h2')
      ?.focus({ preventScroll: true });
  }, [id]);

  useEffect(() => {
    if (!closing) return;
    let live = true;
    const end = () => {
      if (!live) return;
      over.current = true;
      dialog.current?.close();
      cb.current.onClosed();
    };
    if (still) {
      const id = setTimeout(end, 0);
      return () => {
        live = false;
        clearTimeout(id);
      };
    }
    const run = animate(y, box.current!.offsetHeight + 1, {
      ...CLOSE,
      velocity: push.current,
      restDelta: 1,
      restSpeed: 20,
    });
    push.current = 0;
    void run.then(end);
    return () => {
      live = false;
      run.stop();
      animate(y, 0, OPEN);
    };
  }, [closing, y, still]);

  /* One finger, two places it may start. */
  useEffect(() => {
    const g = grip.current!;
    const s = roll.current!;
    /* Content first: the sheet only follows once its scroller is at the top. */
    const top = (t: EventTarget | null) =>
      ((t as Element).closest('.ln-scroll')?.scrollTop ?? 0) <= 0;
    type Pull = {
      id: number;
      from: number;
      x: number;
      base: number;
      on: boolean;
    };
    let pull: Pull | null = null;
    let trail: { t: number; y: number }[] = [];
    /* Times are the finger's own, not when the page got round to hearing of it. */
    const start = (
      id: number,
      x: number,
      at: number,
      on: boolean,
      t: number,
    ) => {
      y.stop();
      pull = { id, from: at, x, base: y.get(), on };
      trail = [{ t, y: at }];
    };
    const move = (at: number, t: number) => {
      trail = [...trail.filter((p) => t - p.t < 90), { t, y: at }];
      const to = pull!.base + at - pull!.from;
      const h = box.current!.offsetHeight;
      /* Upwards there is nothing to reach: it gives a little and holds. */
      y.set(to >= 0 ? to : -(1 - 1 / ((-to * 0.55) / h + 1)) * h * 0.5);
    };
    const end = (t: number) => {
      if (!pull?.on) {
        pull = null;
        if (y.get()) animate(y, 0, OPEN);
        return;
      }
      pull = null;
      const [a, b] = [trail[0]!, trail.at(-1)!];
      const quiet = t - b.t > 80;
      const v = quiet || b.t === a.t ? 0 : ((b.y - a.y) / (b.t - a.t)) * 1000;
      if (y.get() + coast(v) > box.current!.offsetHeight * 0.5) {
        push.current = v;
        cb.current.onClose();
      } else animate(y, 0, { ...OPEN, velocity: v });
    };
    const down = (e: PointerEvent) => {
      if (pull || !e.isPrimary || (e.target as Element).closest('button'))
        return;
      g.setPointerCapture(e.pointerId);
      start(e.pointerId, e.clientX, e.clientY, true, e.timeStamp);
    };
    const drag = (e: PointerEvent) => {
      if (pull?.id === e.pointerId) move(e.clientY, e.timeStamp);
    };
    const up = (e: PointerEvent) => {
      if (pull?.id === e.pointerId) end(e.timeStamp);
    };
    g.addEventListener('pointerdown', down);
    g.addEventListener('pointermove', drag);
    g.addEventListener('pointerup', up);
    g.addEventListener('pointercancel', up);
    /* From the content only when it has nowhere left to scroll, and only downwards. */
    const tStart = (e: TouchEvent) => {
      const t = e.touches[0]!;
      const deep = (e.target as Element).closest('.ln-seg, input');
      if (e.touches.length === 1 && top(e.target) && !deep && !pull)
        start(-1, t.clientX, t.clientY, false, e.timeStamp);
    };
    const tMove = (e: TouchEvent) => {
      if (pull?.id !== -1) return;
      const t = e.touches[0]!;
      const dy = t.clientY - pull.from;
      if (!pull.on) {
        const dx = Math.abs(t.clientX - pull.x);
        if (Math.abs(dy) < 8 && dx < 8) return;
        if (dy <= 0 || dx > dy || !top(e.target)) {
          pull = null;
          return;
        }
        pull.on = true;
        /* It starts from here, not from eight pixels ago. */
        pull.from = t.clientY;
      }
      if (e.cancelable) e.preventDefault();
      move(t.clientY, e.timeStamp);
    };
    const tEnd = (e: TouchEvent) => {
      if (pull?.id === -1) end(e.timeStamp);
    };
    s.addEventListener('touchstart', tStart, { passive: true });
    s.addEventListener('touchmove', tMove, { passive: false });
    s.addEventListener('touchend', tEnd);
    s.addEventListener('touchcancel', tEnd);
    return () => {
      g.removeEventListener('pointerdown', down);
      g.removeEventListener('pointermove', drag);
      g.removeEventListener('pointerup', up);
      g.removeEventListener('pointercancel', up);
      s.removeEventListener('touchstart', tStart);
      s.removeEventListener('touchmove', tMove);
      s.removeEventListener('touchend', tEnd);
      s.removeEventListener('touchcancel', tEnd);
    };
  }, [y]);

  return (
    <dialog
      ref={dialog}
      className="ln-sheet"
      data-there={there || undefined}
      aria-label={label}
      /* The browser lets a page keep a dialog open on Escape only once, so the key is answered before it gets there. */
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        onClose();
      }}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (!over.current && !dialog.current?.open) onClosed();
      }}
    >
      <div ref={veil} className="ln-veil" onClick={onClose} />
      <div ref={box} className="ln-sheet-box">
        <div ref={grip} className="ln-sheet-grip">
          {head}
        </div>
        <div ref={roll} className="ln-roll" inert={closing}>
          {children}
        </div>
      </div>
    </dialog>
  );
}
