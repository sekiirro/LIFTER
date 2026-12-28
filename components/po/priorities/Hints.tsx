'use client';

/**
 * The words behind a control, for everything on this page and in what it opens. The Deck's own label is the model: the
 * first one waits, after that a single bubble travels from control to control. On top of that this one works above an
 * open card, turns to whichever side has room, can hold a second line, and answers to a tap.
 * Studied: interior.dev Tooltip group (one shared bubble), A11YPros Accessible Tooltip (Escape, staying while pointed at).
 *
 * `data-hint` holds the words, `data-hint-more` a second line, `data-hint-key` a key. `data-hint-tap` opens it on click
 * too, for the few that explain something. Names of controls live in their labels: a hint never says them alone.
 */
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Kbd } from '../deck/shared';

type Hint = {
  el: HTMLElement;
  text: string;
  more?: string;
  keys?: string;
  home: HTMLElement;
  pinned: boolean;
};
const WAIT = 380;
const LINGER = 120;
const WARM = 320;
const TOUCH = 1600;
const GAP = 8;
const EDGE = 12;
const SPRING = { type: 'spring', visualDuration: 0.18, bounce: 0 } as const;

const isCut = (el: HTMLElement) =>
  [el, ...el.querySelectorAll<HTMLElement>('*')].some(
    (x) => x.scrollWidth > x.clientWidth + 1 && x.clientWidth > 0,
  );

export function Hints({ dir }: { dir: 'rtl' | 'ltr' }) {
  const [hint, setHint] = useState<Hint | null>(null);
  const live = useRef<Hint | null>(null);
  const timer = useRef(0);
  const warm = useRef(false);
  const set = useCallback((h: Hint | null) => {
    live.current = h;
    setHint(h);
  }, []);
  useEffect(() => {
    let cool = 0;
    let tap = 0;
    const show = (el: HTMLElement, wait: number, pinned = false) => {
      clearTimeout(timer.current);
      if (live.current?.el === el && live.current.pinned === pinned) return;
      timer.current = window.setTimeout(() => {
        if (!el.isConnected || !el.dataset.hint) return;
        /* A name that fits needs no second telling. */
        if (el.dataset.hintCut !== undefined && !isCut(el)) return hide();
        clearTimeout(cool);
        warm.current = true;
        set({
          el,
          text: el.dataset.hint,
          more: el.dataset.hintMore,
          keys: el.dataset.hintKey,
          /* Inside an open card it has to live in the card, or it would lie underneath and be out of reach. */
          home: el.closest('dialog') ?? document.body,
          pinned,
        });
      }, wait);
    };
    const hide = (wait = LINGER) => {
      clearTimeout(timer.current);
      if (!live.current) return;
      timer.current = window.setTimeout(() => {
        set(null);
        cool = window.setTimeout(() => (warm.current = false), WARM);
      }, wait);
    };
    const find = (t: EventTarget | null) =>
      t instanceof Element
        ? t.closest<HTMLElement>(
            ':is(.ln, .ln-dialog, .ln-sheet) [data-hint], .ln-hint',
          )
        : null;
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || live.current?.pinned) return;
      const el = find(e.target);
      if (el?.matches('.ln-hint')) clearTimeout(timer.current);
      else if (el) show(el, warm.current ? 0 : WAIT);
      else hide();
    };
    const focus = (e: FocusEvent) => {
      const el = find(e.target);
      if (el && (e.target as Element).matches(':focus-visible')) show(el, 0);
      else hide(0);
    };
    const down = (e: PointerEvent) => {
      const el = find(e.target);
      if (el?.matches('.ln-hint')) return;
      /* A finger cannot hover: the short name of an icon shows for a moment after the tap that used it. */
      if (e.pointerType === 'touch' && el?.dataset.hintTouch !== undefined) {
        show(el, 60);
        clearTimeout(tap);
        tap = window.setTimeout(() => hide(0), TOUCH);
        return;
      }
      if (el?.dataset.hintTap === undefined) hide(0);
    };
    const click = (e: MouseEvent) => {
      const el = find(e.target);
      if (el?.dataset.hintTap === undefined || el.matches('.ln-hint')) return;
      if (live.current?.pinned && live.current.el === el) hide(0);
      else show(el, 0, true);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && live.current) {
        /* One press closes the hint, the next one the card. */
        if (live.current.pinned) {
          e.preventDefault();
          e.stopPropagation();
        }
        hide(0);
      } else if (e.key !== 'Tab' && !live.current?.pinned) hide(0);
    };
    const leave = () => hide(0);
    document.addEventListener('pointerover', over);
    document.addEventListener('focusin', focus);
    document.addEventListener('pointerdown', down);
    document.addEventListener('click', click);
    document.addEventListener('keydown', key, true);
    window.addEventListener('scroll', leave, { capture: true, passive: true });
    window.addEventListener('blur', leave);
    return () => {
      clearTimeout(timer.current);
      clearTimeout(cool);
      clearTimeout(tap);
      document.removeEventListener('pointerover', over);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('click', click);
      document.removeEventListener('keydown', key, true);
      window.removeEventListener('scroll', leave, { capture: true });
      window.removeEventListener('blur', leave);
    };
  }, [set]);
  const home = hint?.home;
  /* What closes takes its own bubble along; the page keeps its own place for the next. */
  const [last, setLast] = useState<HTMLElement | null>(null);
  if (home && home !== last) setLast(home);
  const into = home ?? last;
  if (!into?.isConnected) return null;
  return createPortal(
    <AnimatePresence>
      {hint ? <Bubble key="hint" hint={hint} dir={dir} /> : null}
    </AnimatePresence>,
    into,
  );
}

type Place = { x: number; y: number; above: boolean; from: number };
function Bubble({ hint, dir }: { hint: Hint; dir: 'rtl' | 'ltr' }) {
  const still = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const [at, setAt] = useState<Place | null>(null);
  useLayoutEffect(() => {
    const b = ref.current!;
    const r = hint.el.getBoundingClientRect();
    const w = b.offsetWidth;
    const h = b.offsetHeight;
    const mid = r.left + r.width / 2;
    const x = Math.max(
      EDGE,
      Math.min(mid - w / 2, document.documentElement.clientWidth - EDGE - w),
    );
    const above =
      r.bottom + GAP + h > innerHeight - EDGE && r.top - GAP - h > EDGE;
    setAt({
      x,
      y: above ? r.top - GAP - h : r.bottom + GAP,
      above,
      from: Math.max(12, Math.min(w - 12, mid - x)),
    });
  }, [hint]);
  const place = at ? { x: at.x, y: at.y } : { x: 0, y: 0 };
  return (
    /* The bubble's place: it glides between neighbours. */
    <motion.div
      className="ln-hint"
      dir={dir}
      aria-hidden={hint.pinned ? undefined : true}
      role={hint.pinned ? 'status' : undefined}
      initial={false}
      animate={place}
      transition={still || !at ? { duration: 0 } : SPRING}
      /* The very first placing is not a journey. */
      key={at ? 'placed' : 'measuring'}
      style={at ? undefined : { visibility: 'hidden' }}
      exit={{ opacity: 0, transition: { duration: 0.1 } }}
    >
      <motion.span
        ref={ref}
        style={{
          transformOrigin: at
            ? `${at.from}px ${at.above ? '100%' : '0%'}`
            : undefined,
        }}
        initial={at && !still ? { opacity: 0, scale: 0.97 } : false}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.14, ease: [0.23, 1, 0.32, 1] }}
      >
        <span>
          <bdi>{hint.text}</bdi>
          {hint.keys ? <Kbd>{hint.keys}</Kbd> : null}
        </span>
        {hint.more ? <small>{hint.more}</small> : null}
      </motion.span>
    </motion.div>
  );
}
