'use client';

/**
 * The books on a desk. First all designs lie side by side, open at the same words. The one that is pressed becomes
 * the draft's and opens; the others wait beside it and turn to every page it turns to.
 */
import {
  Expand,
  LayoutGrid,
  Shrink,
  GalleryHorizontal,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  animate,
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import type { DocumentDesignId } from '../../../lib/documents/types';
import { BookPage } from '../../documents/books/Book';
import { PAGE_H, PAGE_W } from '../../documents/books/flow';
import { travel } from '../studio/move';
import { css } from '../studio/parts';
import {
  BothBooks,
  Colours,
  Hold,
  Kinds,
  LiveNow,
  More,
  OtherLanguage,
  Publish,
  Standing,
} from './controls';
import { isFileDrag } from './own/Upload';
import { useRoom, type View } from './room';
import { marksOf, nameOf } from './shelf';
import { stateOf, useBooks } from './store';
import { GAP, spreadOf, Turn } from './Turn';

/** Books going to their places. Slower than a control: they are large. */
const carry = { type: 'spring', visualDuration: 0.5, bounce: 0.06 } as const;
const CAPTION = 48;
const HEAD = 10;

export function Desk() {
  const { c, view, setView, page, setPage, made, shown, upload } = useRoom();
  const { ahead } = useBooks();
  const [held, setHeld] = useState(false);
  const [near, setNear] = useState(false);
  const [zoom, setZoom] = useState(1);
  const root = useRef<HTMLDivElement>(null);
  const [full, toggleFull] = useFull(root);
  const [stage, wide, high] = useBox();
  useTop(root);
  const deep = view === 'open' && zoom > 1;
  /* Another view starts at its own size. */
  const [was, setWas] = useState(view);
  if (was !== view) {
    setWas(view);
    setZoom(1);
  }
  const pages = made.book?.pages.length ?? 1;
  const turn = useCallback(
    (by: 1 | -1) => {
      const s = spreadOf(page) + by;
      if (view === 'line') setPage(page + by);
      else if (s >= 0 && s <= spreadOf(pages)) setPage(s ? s * 2 : 1);
    },
    [page, pages, setPage, view],
  );
  /* The arrows turn the page wherever the hand was last, unless something there uses them itself. */
  const forward = shown === 'ar' ? 'ArrowLeft' : 'ArrowRight';
  useEffect(() => {
    if (view === 'whole') return;
    const on = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const taken =
        'input, textarea, select, [contenteditable], [role="slider"], [role="radiogroup"], [role="tablist"], [role="menu"], [role="dialog"], dialog';
      if (
        (e.target as Element).closest?.(taken) ||
        document.querySelector('[role="dialog"], dialog[open]')
      )
        return;
      e.preventDefault();
      turn(e.key === forward ? 1 : -1);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [forward, turn, view]);
  const keys = (e: KeyboardEvent) => {
    if (
      e.target !== e.currentTarget &&
      !(e.target as Element).closest('.dc-name')
    )
      return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
      turn(e.key === forward ? 1 : -1);
    else if (e.key === 'PageDown') turn(1);
    else if (e.key === 'PageUp') turn(-1);
    else if (e.key === 'Home') setPage(1);
    else if (e.key === 'End') setPage(pages);
    else if (e.key === 'Escape') {
      if (deep) setZoom(1);
      else if (view !== 'line') setView('line');
      else return;
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <div
      className="dc"
      ref={root}
      data-view={view}
      data-full={full || undefined}
      onDragOver={(e) => isFileDrag(e) && e.preventDefault()}
      onDrop={(e) => {
        if (!isFileDrag(e)) return;
        e.preventDefault();
        const file = e.dataTransfer.files[0];
        if (file) upload(true, file);
      }}
    >
      <header className="dc-top">
        <Kinds />
        <BothBooks />
        <div className="dc-act">
          <Standing />
          <Hold held={held} onHold={setHeld} near={() => setNear(true)} />
          <Publish />
          <More />
        </div>
      </header>
      <section
        ref={stage}
        className="dc-stage"
        tabIndex={0}
        role="group"
        aria-label={`${nameOf(made, page, c)}, ${c.of(page, pages)}. ${c.drag}`}
        data-deep={deep || undefined}
        data-held={held || undefined}
        onKeyDown={keys}
      >
        {wide && high ? (
          <Books
            wide={wide}
            high={high}
            zoom={zoom}
            setZoom={setZoom}
            still={held}
          />
        ) : null}
        <AnimatePresence>
          {view === 'whole' ? <Whole key="whole" /> : null}
        </AnimatePresence>
        {near && ahead && high ? (
          <LiveNow
            on={held}
            high={Math.min(
              high - CAPTION - HEAD,
              ((wide - 40) / 2 / PAGE_W) * PAGE_H,
            )}
          />
        ) : null}
      </section>
      <footer className="dc-foot">
        <Colours />
        <Scrub />
        <div className="dc-tools" role="group" aria-label={c.tools}>
          <OtherLanguage />
          <Tool
            on={view === 'line'}
            label={c.compare}
            onClick={() => setView('line')}
          >
            <GalleryHorizontal size={20} aria-hidden />
          </Tool>
          <Tool
            on={view === 'whole'}
            label={view === 'whole' ? c.wholeOff : c.whole}
            onClick={() => setView(view === 'whole' ? 'open' : 'whole')}
          >
            <LayoutGrid size={20} aria-hidden />
          </Tool>
          <Tool
            on={deep}
            label={deep ? c.unzoom : c.zoom}
            onClick={() => {
              if (view !== 'open') setView('open');
              setZoom(deep ? 1 : 1.9);
              if (view !== 'open') requestAnimationFrame(() => setZoom(1.9));
            }}
          >
            {deep ? (
              <ZoomOut size={20} aria-hidden />
            ) : (
              <ZoomIn size={20} aria-hidden />
            )}
          </Tool>
          <Tool on={full} label={full ? c.unfull : c.full} onClick={toggleFull}>
            {full ? (
              <Shrink size={20} aria-hidden />
            ) : (
              <Expand size={20} aria-hidden />
            )}
          </Tool>
        </div>
      </footer>
    </div>
  );
}
function Tool({
  on,
  label,
  onClick,
  children,
}: {
  on: boolean;
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="dk-icon"
      aria-pressed={on}
      aria-label={label}
      data-tip={label}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** Everything stays on one screen: the books take what is left under whatever stands above them. */
function useTop(root: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const el = root.current!;
    const read = () => {
      const top =
        el.querySelector('.dc-stage')!.getBoundingClientRect().top +
        window.scrollY;
      el.style.setProperty('--dc-above', `${Math.round(top)}px`);
    };
    read();
    /* In the next frame: what is set here changes the size that is being watched. */
    let frame = 0;
    const o = new ResizeObserver(
      () =>
        (frame ||= requestAnimationFrame(() => {
          frame = 0;
          read();
        })),
    );
    o.observe(document.body);
    o.observe(el.querySelector('.dc-top')!);
    return () => {
      o.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [root]);
}

/* ----------------------------------------------------------------- books */

function useBox() {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const ref = useCallback((n: HTMLElement | null) => {
    setEl(n);
    if (n) setBox({ w: n.clientWidth, h: n.clientHeight });
  }, []);
  useEffect(() => {
    if (!el) return;
    const o = new ResizeObserver(() =>
      setBox({ w: el.clientWidth, h: el.clientHeight }),
    );
    o.observe(el);
    return () => o.disconnect();
  }, [el]);
  return [ref, box.w, box.h] as const;
}

/** Where a book lies: its middle, measured from the middle of the desk, and its size. `all` is three books, or four. */
function placeOf(
  view: View,
  i: number,
  open: number,
  wide: number,
  high: number,
  all: number,
) {
  const room = high - CAPTION - HEAD;
  if (view === 'line') {
    const s = Math.min(room / PAGE_H, (wide - 32 * all) / all / PAGE_W);
    /* On a wide desk they come closer than its edges: the books are one row, not so many corners. */
    const gap = Math.min(72, (wide - all * PAGE_W * s) / all);
    return { x: (i - (all - 1) / 2) * (PAGE_W * s + gap), s, side: 0 };
  }
  const s = Math.min(room / PAGE_H, (wide - 176) / 2 / (PAGE_W + GAP / 2));
  /* 1 and -1 lie beside the open one. A fourth lies under the one after it, and shows its edge. */
  const far = (i - open + all) % all;
  const side = far === all - 1 ? -1 : far;
  if (!side) return { x: 0, s, side };
  const small = s * 0.68;
  const under = side === 2 ? 22 : 0;
  /* Fully beside it where there is room, half behind the edge where there is not. */
  const beside = PAGE_W * s + 56 + (PAGE_W * small) / 2;
  const most = wide / 2 + PAGE_W * small * 0.5 - 76;
  return {
    x:
      Math.sign(side) *
        Math.min(
          beside,
          Math.max(most, PAGE_W * s + 24 + (PAGE_W * small) / 2),
        ) +
      under,
    s: under ? small * 0.96 : small,
    side,
  };
}
/** Where a name stands: under its book, or beside the other one where two books lie on each other. */
function nameAt(
  view: View,
  i: number,
  open: number,
  wide: number,
  high: number,
  all: number,
) {
  const { x, side } = placeOf(view, i, open, wide, high, all);
  if (all < 4 || side < 1) return within(x, wide);
  const pair = Math.min(wide / 2 - 108, x - (side === 2 ? 22 : 0));
  return pair + (side === 2 ? 54 : -54);
}

function Books({
  wide,
  high,
  zoom,
  setZoom,
  still,
}: {
  wide: number;
  high: number;
  zoom: number;
  setZoom: (f: (z: number) => number) => void;
  still: boolean;
}) {
  const { style, styles, view, ar } = useRoom();
  const open = styles.indexOf(style);
  const all = styles.length;
  const calm = useReducedMotion();
  const z = useMotionValue(1);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const deep = zoom > 1;
  /** How far the desk may be pulled before its edge shows. */
  const hold = useCallback(
    (nx: number, ny: number, by: number) => {
      const s = placeOf('open', 0, 0, wide, high, 3).s;
      const mx = Math.max(0, PAGE_W * s * by - wide / 2 + 24);
      const my = Math.max(0, ((high - CAPTION) * by - high) / 2 + 24);
      return [
        Math.max(-mx, Math.min(mx, nx)),
        Math.max(-my, Math.min(my, ny)),
      ] as const;
    },
    [wide, high],
  );
  useEffect(() => {
    const [nx, ny] = deep
      ? hold(x.get(), zoom > 1 && !y.get() ? 9999 : y.get(), zoom)
      : [0, 0];
    const how = calm ? { duration: 0 } : travel;
    const all = [
      animate(z, zoom, how),
      animate(x, nx, how),
      animate(y, ny, how),
    ];
    return () => all.forEach((a) => a.stop());
  }, [zoom, deep, calm, hold, x, y, z]);
  const pull = useRef<{
    x: number;
    y: number;
    ax: number;
    ay: number;
    id: number;
  } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      /* A pinch on a trackpad arrives as a wheel with Ctrl. */
      if (e.ctrlKey && view === 'open') {
        e.preventDefault();
        setZoom((v) => {
          const next = Math.max(1, Math.min(3, v * Math.exp(-e.deltaY * 0.01)));
          return next < 1.04 ? 1 : next;
        });
      } else if (deep) {
        e.preventDefault();
        const [nx, ny] = hold(x.get() - e.deltaX, y.get() - e.deltaY, z.get());
        x.set(nx);
        y.set(ny);
      }
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [deep, hold, setZoom, view, x, y, z]);
  const pulling = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (!deep || e.button) return;
      pull.current = {
        x: e.clientX,
        y: e.clientY,
        ax: x.get(),
        ay: y.get(),
        id: e.pointerId,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: PointerEvent) => {
      const p = pull.current;
      if (!p || p.id !== e.pointerId) return;
      const [nx, ny] = hold(
        p.ax + e.clientX - p.x,
        p.ay + e.clientY - p.y,
        z.get(),
      );
      x.set(nx);
      y.set(ny);
    },
    onPointerUp: () => (pull.current = null),
    onPointerCancel: () => (pull.current = null),
  };
  return (
    <div
      className="dc-desk"
      ref={box}
      data-gone={view === 'whole' || still || undefined}
      inert={view === 'whole'}
      {...pulling}
    >
      <motion.div className="dc-camera" style={{ x, y, scale: z }}>
        {styles.map((s, i) => (
          <Volume
            key={s}
            style={s}
            {...placeOf(
              view === 'whole' ? 'open' : view,
              i,
              open,
              wide,
              high,
              all,
            )}
            line={view === 'line'}
            ar={ar}
            deep={deep}
          />
        ))}
      </motion.div>
      <div
        className="dc-names"
        data-four={all > 3 || undefined}
        role="radiogroup"
        aria-label={useRoom().c.designs}
        data-gone={deep || undefined}
      >
        {styles.map((s, i) => (
          <Name
            key={s}
            style={s}
            x={nameAt(
              view === 'whole' ? 'open' : view,
              i,
              open,
              wide,
              high,
              all,
            )}
            ar={ar}
          />
        ))}
      </div>
    </div>
  );
}

/** One of the books. It keeps its own hands: what it shows, how far it is open, and where it is going. */
function Volume({
  style,
  x: toX,
  s: toS,
  side,
  line,
  ar,
  deep,
}: {
  style: DocumentDesignId;
  x: number;
  s: number;
  side: number;
  line: boolean;
  ar: boolean;
  deep: boolean;
}) {
  const {
    kind,
    shelf,
    pageIn,
    setPage,
    use,
    style: chosen,
    setView,
    shown,
    c,
  } = useRoom();
  const calm = Boolean(useReducedMotion());
  const made = shelf.of(kind, style);
  const page = pageIn(made);
  const mine = style === chosen;
  const front = mine && !line;
  const rtl = shown === 'ar';
  const total = made.book?.pages.length ?? 0;
  /* The spine is the book's own zero. One page out: the middle is the middle of that page. */
  const spread = spreadOf(page);
  const hasFirst = front ? spread > 0 : page % 2 === 0;
  const hasSecond = front ? spread * 2 + 1 <= total : page % 2 === 1;
  const aside =
    hasFirst === hasSecond ? 0 : (hasFirst ? 0.5 : -0.5) * (rtl ? -1 : 1);
  const sx = toX * (ar ? -1 : 1);
  const slot = useMotionValue(sx);
  const scale = useMotionValue(toS);
  const shift = useMotionValue(aside);
  const fold = useMotionValue(front ? 0 : 1);
  const x = useTransform(
    () => slot.get() + shift.get() * (PAGE_W + GAP) * scale.get(),
  );
  const [both, setBoth] = useState(front);
  if (front && !both) setBoth(true);
  const seenAs = useMotionValue(1);
  const seen = useRef({ front, wide: sx, page, side });
  useLayoutEffect(() => {
    const before = seen.current;
    seen.current = { front, wide: sx, page, side };
    const how = calm ? { duration: 0 } : carry;
    /* From one side to the other its way would lead through the open book. It goes, and is there. */
    if (!calm && side && before.side && side > 0 !== before.side > 0) {
      let on = true;
      let last = animate(seenAs, 0, { duration: 0.12 });
      last.then(() => {
        if (!on) return;
        slot.set(sx);
        scale.set(toS);
        shift.set(aside);
        last = animate(seenAs, 1, { duration: 0.24, delay: 0.08 });
      });
      return () => {
        on = false;
        last.stop();
      };
    }
    const all = [
      animate(slot, sx, how),
      animate(scale, toS, how),
      animate(fold, front ? 0 : 1, how),
      animate(seenAs, 1, { duration: calm ? 0 : 0.2 }),
    ];
    /* One page out, and only its content changed: it stays where it is. */
    if (!front && !before.front && before.page !== page) shift.set(aside);
    else all.push(animate(shift, aside, how));
    all[2]!.then(() => !front && setBoth(false));
    return () => all.forEach((a) => a.stop());
  }, [
    sx,
    toS,
    aside,
    front,
    page,
    side,
    calm,
    slot,
    scale,
    shift,
    fold,
    seenAs,
  ]);
  return (
    <motion.div
      className="dc-vol"
      data-side={side || undefined}
      data-front={front || undefined}
      style={{
        x,
        scale,
        opacity: seenAs,
        insetBlockEnd: CAPTION,
        zIndex: front ? 3 : side === 2 ? 1 : 2,
      }}
    >
      <div className={made.root.className} {...made.root.props} inert={!front}>
        {made.book ? (
          <Turn
            made={made}
            page={page}
            onPage={setPage}
            rtl={rtl}
            scope={`dc-${style}`}
            still={calm || !front}
            scale={scale}
            fold={fold}
            both={both}
            grab={front && !deep}
          />
        ) : (
          <div className="dc-turn">
            <i className="dc-half dc-blank" data-right={!rtl || undefined} />
          </div>
        )}
      </div>
      {front ? null : (
        <Cover
          side={(page % 2 === 0) === rtl}
          onPress={() => {
            use(style);
            setView('open');
          }}
          label={mine ? c.open(c.design(style)) : c.use(c.design(style))}
        />
      )}
    </motion.div>
  );
}
/** The whole of a waiting book can be pressed. Its name below does the same for the keyboard. */
const Cover = ({
  side,
  onPress,
  label,
}: {
  side: boolean;
  onPress: () => void;
  label: string;
}) => (
  <button
    type="button"
    tabIndex={-1}
    className="dc-press"
    data-right={side || undefined}
    aria-label={label}
    onClick={onPress}
  />
);

/** A book may go behind the edge of the desk; its name stays in sight. */
const within = (x: number, wide: number) =>
  Math.max(76 - wide / 2, Math.min(wide / 2 - 76, x));

function Name({
  style,
  x: toX,
  ar,
}: {
  style: DocumentDesignId;
  x: number;
  ar: boolean;
}) {
  const { c, kind, use, style: chosen, styles, setView, view } = useRoom();
  const state = stateOf(useBooks(), kind, style);
  const calm = useReducedMotion();
  const to = toX * (ar ? -1 : 1);
  const x = useMotionValue(to);
  const seen = useMotionValue(1);
  /* Names do not slide through each other: they go, and stand under their book when it has arrived. */
  useEffect(() => {
    if (calm || Math.abs(x.get() - to) < 90) {
      x.set(to);
      seen.set(1);
      return;
    }
    let on = true;
    let last = animate(seen, 0, { duration: 0.09 });
    last.then(() => {
      if (!on) return;
      x.set(to);
      last = animate(seen, 1, { duration: 0.22, delay: 0.16 });
    });
    return () => {
      on = false;
      last.stop();
    };
  }, [to, calm, x, seen]);
  const mine = chosen === style;
  return (
    <motion.button
      type="button"
      role="radio"
      className="dc-name"
      style={{ x, opacity: seen }}
      aria-checked={mine}
      tabIndex={mine ? 0 : -1}
      onClick={() => {
        use(style);
        if (view === 'line') setView('open');
      }}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const next =
          styles[
            (styles.indexOf(style) + step + styles.length) % styles.length
          ]!;
        use(next);
        (
          e.currentTarget.parentElement!.children[
            styles.indexOf(next)
          ] as HTMLElement
        ).focus();
      }}
    >
      <span>{c.design(style)}</span>
      {state ? <small data-state={state}>{c[state]}</small> : null}
    </motion.button>
  );
}

/* ------------------------------------------------------------- the line */

/** The book from cover to end as one line. It speaks in meals and exercises, not in page numbers. */
export function Scrub() {
  const { c, made, page, setPage, shown, view } = useRoom();
  const total = made.book?.pages.length ?? 1;
  const marks = marksOf(made);
  const name = nameOf(made, page, c);
  return (
    <div className="dc-scrub" dir={shown === 'ar' ? 'rtl' : 'ltr'}>
      <p aria-hidden>
        <bdi>{name}</bdi>
        {/* Three books, three counts: a number belongs to one that is open. */}
        {view === 'line' ? null : <small>{c.of(page, total)}</small>}
      </p>
      <div style={css({ '--at': total > 1 ? (page - 1) / (total - 1) : 0 })}>
        <span aria-hidden>
          {marks.map((m) => (
            <i
              key={m}
              data-past={m <= page || undefined}
              style={{
                insetInlineStart: `${total > 1 ? ((m - 1) / (total - 1)) * 100 : 0}%`,
              }}
            />
          ))}
        </span>
        <input
          type="range"
          min={1}
          max={total}
          value={page}
          aria-label={c.place}
          aria-valuetext={`${name}, ${c.of(page, total)}`}
          onChange={(e) => setPage(Number(e.target.value))}
        />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ whole book */

/** Every page at once, as it will be printed. */
function Whole() {
  const { c, made, page, setPage, setView, shown } = useRoom();
  const here = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const el = here.current;
    const box = el?.offsetParent;
    if (!el || !box) return;
    /* Only this list moves, never the page around it, and only when the page is not in sight. */
    if (el.offsetTop + el.offsetHeight + 30 > box.clientHeight)
      box.scrollTop = el.offsetTop - (box.clientHeight - el.offsetHeight) / 2;
    el.focus({ preventScroll: true });
  }, []);
  const pages = made.book?.pages ?? [];
  const high = 264;
  return (
    <motion.div
      className="dc-whole"
      initial={{ opacity: 0, scale: 1.03 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 1.03 }}
      transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
      dir={shown === 'ar' ? 'rtl' : 'ltr'}
    >
      <ol className={made.root.className} {...made.root.props}>
        {pages.map((_, i) => {
          const n = i + 1;
          const name = nameOf(made, n, c);
          return (
            <li key={n} style={{ inlineSize: (PAGE_W * high) / PAGE_H }}>
              <button
                ref={n === page ? here : undefined}
                type="button"
                aria-current={n === page ? 'page' : undefined}
                aria-label={`${name}, ${c.page(n)}`}
                style={{ blockSize: high }}
                onClick={() => {
                  setPage(n);
                  setView('open');
                }}
              >
                <span style={{ scale: high / PAGE_H }} aria-hidden inert>
                  <BookPage made={made} n={i} scope="dc-whole" />
                </span>
              </button>
              <p className="dc-whole-name">
                <bdi>{name}</bdi>
              </p>
            </li>
          );
        })}
      </ol>
    </motion.div>
  );
}

/** The whole screen for the books. Where the browser has no such thing, the page around them steps back. */
function useFull(root: RefObject<HTMLDivElement | null>) {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const read = () =>
      setFull(
        document.fullscreenElement !== null &&
          document.fullscreenElement === root.current,
      );
    document.addEventListener('fullscreenchange', read);
    return () => document.removeEventListener('fullscreenchange', read);
  }, [root]);
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (root.current?.requestFullscreen)
      root.current.requestFullscreen().catch(() => setFull((v) => !v));
    else setFull((v) => !v);
  };
  return [full, toggle] as const;
}
