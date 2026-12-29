'use client';

/** The Studio's own controls: figures that roll, steppers that repeat, notes on demand and the dock that keeps changes. */
import {
  Check,
  Info,
  Minus,
  Plus,
  RotateCw,
  TriangleAlert,
  Undo2,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { Panel } from '../deck/shared';
import { OUT, travel } from './move';
import { useWords } from './desk';
import type { SaveResult } from './store';

/** The height of what is inside, so a box can grow to it. */
export function useHeight() {
  const ref = useRef<HTMLDivElement>(null);
  const [high, setHigh] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setHigh(el.offsetHeight));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [ref, high] as const;
}

/**
 * A figure whose digits turn like a counter when it changes in front of someone. Each digit is one strip on its own
 * transition, so a new value halfway simply sends the strip somewhere else. Still on first sight.
 */
export function Roll({ children }: { children: string }) {
  const chars = [...children];
  return (
    <span className="st-roll" dir="ltr">
      <span className="sr-only">{children}</span>
      {chars.map((c, i) => {
        /* Counted from the end, so ones stay ones when a digit is added in front. */
        const place = chars.length - i;
        return /\d/.test(c) ? (
          <span key={`d${place}`} className="st-digit" aria-hidden>
            <span
              style={{
                transform: `translateY(${Number(c) * -10}%)`,
                /* The largest change is seen first, and in the first frame. */
                transitionDelay: `${Math.min(i, 6) * 10}ms`,
              }}
            >
              {'0123456789'.split('').map((d) => (
                <i key={d}>{d}</i>
              ))}
            </span>
          </span>
        ) : (
          <span key={`c${place}`} aria-hidden>
            {c}
          </span>
        );
      })}
    </span>
  );
}

/** A sentence whose figures turn and whose words hold still. */
export const Rolls = ({ children }: { children: string }) =>
  children
    .split(/(\d[\d,]*)/)
    .map((x, i) => (i % 2 ? <Roll key={i}>{x}</Roll> : x));

/** Press once for one step, hold for many. */
function useHold(run: () => void) {
  const timer = useRef(0);
  const act = useRef(run);
  const late = useRef(false);
  const from = useRef({ x: 0, y: 0 });
  useEffect(() => {
    act.current = run;
  });
  const stop = () => {
    late.current = false;
    window.clearTimeout(timer.current);
  };
  useEffect(() => stop, []);
  return {
    onPointerDown: (e: PointerEvent) => {
      if (e.button) return;
      /* A finger may only be starting to scroll: it steps when it lifts, or once it has clearly stayed. */
      late.current = e.pointerType !== 'mouse';
      from.current = { x: e.clientX, y: e.clientY };
      if (!late.current) act.current();
      let gap = 80;
      const next = () => {
        late.current = false;
        act.current();
        gap = Math.max(36, gap - 4);
        timer.current = window.setTimeout(next, gap);
      };
      timer.current = window.setTimeout(next, 400);
    },
    /* Gone somewhere else with it: that was a scroll, not a press. */
    onPointerMove: (e: PointerEvent) => {
      const { x, y } = from.current;
      if (late.current && Math.hypot(e.clientX - x, e.clientY - y) > 8) stop();
    },
    onPointerUp: () => {
      if (late.current) act.current();
      stop();
    },
    onPointerLeave: stop,
    onPointerCancel: stop,
    /* The pointer already acted; only keys arrive here without one. */
    onClick: (e: { detail: number }) => {
      if (!e.detail) act.current();
    },
  };
}

export const toDigits = (raw: string) =>
  raw
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\D/g, '')
    .slice(0, 6);
export const TOP = 999_999;

/** A whole number that can be typed, stepped or held. */
export function Stepper({
  value,
  step = 1,
  big,
  label,
  less,
  more,
  onChange,
}: {
  value: number;
  step?: number;
  big?: boolean;
  label: string;
  less: string;
  more: string;
  onChange: (n: number) => void;
}) {
  const { w } = useWords();
  const [typed, setTyped] = useState<string | null>(null);
  const now = useRef(value);
  useEffect(() => {
    now.current = value;
  }, [value]);
  const to = (n: number) => {
    const v = Math.max(1, Math.min(TOP, n));
    setTyped(null);
    now.current = v;
    onChange(v);
  };
  /* Steps land on round numbers: 148 goes to 150, then 160. */
  const down = useHold(() =>
    to((Math.ceil(now.current / step) - 1) * step || 1),
  );
  const up = useHold(() => to((Math.floor(now.current / step) + 1) * step));
  const shown = typed ?? String(value);
  const bad = typed !== null && Number(typed) < 1;
  return (
    <span className="st-step" data-big={big || undefined}>
      <button type="button" aria-label={less} disabled={value <= 1} {...down}>
        <Minus size={big ? 20 : 16} strokeWidth={2.25} aria-hidden />
      </button>
      <input
        inputMode="numeric"
        autoComplete="off"
        role="spinbutton"
        dir="ltr"
        aria-label={label}
        aria-valuemin={1}
        aria-valuemax={TOP}
        aria-valuenow={value}
        aria-invalid={bad || undefined}
        title=""
        style={{ inlineSize: `${Math.max(big ? 3 : 2, shown.length) + 0.6}ch` }}
        value={shown}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const d = toDigits(e.target.value);
          setTyped(d);
          if (Number(d) >= 1) onChange(Number(d));
        }}
        onBlur={() => setTyped(null)}
        onKeyDown={(e) => {
          const by =
            e.key === 'ArrowUp'
              ? 1
              : e.key === 'ArrowDown'
                ? -1
                : e.key === 'PageUp'
                  ? step
                  : e.key === 'PageDown'
                    ? -step
                    : 0;
          if (!by) return;
          e.preventDefault();
          to(value + by);
        }}
      />
      <button type="button" aria-label={more} disabled={value >= TOP} {...up}>
        <Plus size={big ? 20 : 16} strokeWidth={2.25} aria-hidden />
      </button>
      {bad ? (
        <span className="st-step-bad" role="status">
          {w.seats.min}
        </span>
      ) : null}
    </span>
  );
}

/** A small note opened on purpose. Works by touch and keyboard, unlike a tooltip. */
export function Note({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Panel
      open={open}
      onOpenChange={setOpen}
      label={label}
      align="start"
      className="st-about"
      trigger={
        <button type="button" className="st-info" aria-label={label}>
          <Info size={16} aria-hidden />
        </button>
      }
    >
      <div className="st-about-in">{children}</div>
    </Panel>
  );
}

export const Toggle = ({ on }: { on: boolean }) => (
  <i className="st-toggle" data-on={on || undefined} aria-hidden />
);

export function CheckDraw({ size = 18 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className="st-draw"
      aria-hidden
    >
      <path d="M5 12.5l4.6 4.6L19 7.6" pathLength={1} />
    </svg>
  );
}

/** How far a phone's keyboard reaches over the page, so what is fixed to the bottom can stand on it. */
function useKeyboard() {
  const [over, setOver] = useState(0);
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const read = () => {
      const by = window.innerHeight - v.height - v.offsetTop;
      setOver(v.scale < 1.02 && by > 80 ? Math.round(by) : 0);
    };
    v.addEventListener('resize', read);
    v.addEventListener('scroll', read);
    return () => {
      v.removeEventListener('resize', read);
      v.removeEventListener('scroll', read);
    };
  }, []);
  return over;
}

/**
 * On a phone the bar rises over the page. The page moves up with it, by as little as it takes, so the bar's edge never
 * comes to rest across a control. Scrolling afterwards is the reader's own.
 */
function clear(dock: HTMLElement) {
  /* The look editor pins its own picture above the choices, and moves the page itself. */
  if (dock.closest('.st-look')) {
    /* Only a field being written in is never left under the bar. */
    const at = document.activeElement;
    if (
      at?.matches('.st-look-side input') &&
      at.getBoundingClientRect().bottom > dock.getBoundingClientRect().top - 12
    )
      at.scrollIntoView({
        block: 'center',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'instant'
          : 'smooth',
      });
    return;
  }
  if (!matchMedia('(max-width: 1023px)').matches) return;
  const rise = new DOMMatrix(getComputedStyle(dock).transform).m42;
  const edge = dock.getBoundingClientRect().top - rise;
  const all = [
    ...document.querySelectorAll<HTMLElement>(
      '.st-stage :is(a, button, input, [role="slider"])',
    ),
  ]
    .filter((x) => !dock.contains(x))
    .map((x) => {
      const { top, bottom, height } = x.getBoundingClientRect();
      /* A tall row has room of its own around what is in it. */
      const room = Math.max(0, Math.min(12, (height - 44) / 2));
      return { top: top + room, bottom: bottom - room, height };
    })
    .filter((r) => r.height && r.bottom > edge - 10 && r.top < edge + 240);
  const most =
    document.documentElement.scrollHeight - innerHeight - window.scrollY;
  for (let by = 0; by <= Math.min(160, most); by += 4)
    if (!all.some((r) => r.top - by < edge && r.bottom - by > edge - 10)) {
      if (by)
        window.scrollBy({
          top: by,
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'instant'
            : 'smooth',
        });
      return;
    }
}

/** What was pressed is about to go. The keyboard lands on the open section's name instead of the top of the page. */
export function land(from: Element | null) {
  if (from?.contains(document.activeElement))
    document
      .querySelector<HTMLElement>(
        ':is(.st-tabs, .st-strip) [aria-current], .st-look-side > .st-seg [aria-checked="true"]',
      )
      ?.focus({ preventScroll: true });
}

/** What has to be approved before saving. It opens inside the dock, so the page it is about stays in sight. */
export type Review = {
  title: string;
  body: string;
  list: ReactNode;
  keep: string;
  confirm: string;
};
/**
 * Holds what has changed until it is kept or put back, and says how that went. One place answers for everything: what
 * will change, what needs approval first, "Saving", "Saved", or what went wrong.
 */
export function SaveDock({
  n,
  what,
  verbs = 'save',
  main,
  undo,
  blocked,
  busyWord,
  done,
  failed,
  review,
  onSave,
  onUndo,
  children,
}: {
  n: number;
  /** The change itself, when it fits in a line. */
  what?: ReactNode;
  verbs?: 'save' | 'publish';
  /** Replaces the main button's words, such as "Review 12 accounts". */
  main?: string;
  /** Replaces "Discard". */
  undo?: string;
  blocked?: boolean;
  /** What is happening right now, when it is not simply saving. */
  busyWord?: string;
  /** Said instead of "Published" when there is more to know, and for longer. */
  done?: string;
  /** Said instead of "Didn't save", when it is known what stopped it. */
  failed?: string;
  review?: Review;
  onSave: () => Promise<SaveResult>;
  onUndo: () => void;
  /** Consequences, above the buttons. */
  children?: ReactNode;
}) {
  const { w } = useWords();
  const id = useId();
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'failed'>(
    'idle',
  );
  const [asking, setAsking] = useState(false);
  /* The confirming button takes the place of the one just pressed, so it waits out a double click. */
  const [armed, setArmed] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const dock = useRef<HTMLElement>(null);
  const go = useRef<HTMLButtonElement>(null);
  const keyboard = useKeyboard();
  const [box, high] = useHeight();
  useEffect(() => {
    if (state !== 'done') return;
    const t = window.setTimeout(() => setState('idle'), done ? 6000 : 1500);
    return () => window.clearTimeout(t);
  }, [state, done]);
  useEffect(() => {
    if (!asking) return;
    title.current?.focus({ preventScroll: true });
    const t = window.setTimeout(() => setArmed(true), 600);
    return () => window.clearTimeout(t);
  }, [asking]);
  /* A new edit is a new change: "Saved" goes, and an approval given for something else does not count. */
  const [had, setHad] = useState(n);
  const [about, setAbout] = useState(review?.title);
  if (had !== n) {
    setHad(n);
    if (n && state !== 'busy') setState('idle');
  }
  if (about !== review?.title) {
    setAbout(review?.title);
    setAsking(false);
    setArmed(false);
  }
  const open = asking && Boolean(review);
  const close = () => {
    setAsking(false);
    setArmed(false);
    go.current?.focus({ preventScroll: true });
  };
  const save = async () => {
    setState('busy');
    const got = await onSave();
    if (got === 'ok') land(dock.current);
    setAsking(false);
    setArmed(false);
    setState(got === 'ok' ? 'done' : got === 'failed' ? 'failed' : 'idle');
  };
  const show = n > 0 || state === 'done' || state === 'busy';
  const busy = state === 'busy';
  useEffect(() => {
    if (!show) return;
    /* Once the bar is up and what the change unfolded has unfolded; never under a finger that is still down. */
    let timer = window.setTimeout(function settle() {
      if (document.querySelector('.st-stage :active'))
        timer = window.setTimeout(settle, 300);
      else if (dock.current) clear(dock.current);
    }, 340);
    return () => window.clearTimeout(timer);
  }, [show, n]);
  const word = busy
    ? (busyWord ?? (verbs === 'publish' ? w.save.publishing : w.save.saving))
    : open
      ? review!.confirm
      : state === 'failed' && !review
        ? w.save.again
        : (main ?? w.save[verbs]);
  return (
    <AnimatePresence>
      {show ? (
        <motion.section
          ref={dock}
          className="st-dock"
          data-state={state}
          data-open={open || undefined}
          style={{ '--kb': `${keyboard}px` } as CSSProperties}
          aria-label={w.save.n(n)}
          initial={{ opacity: 0, y: 28 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{
            opacity: 0,
            y: 16,
            transition: { duration: 0.16, ease: OUT },
          }}
          transition={{ ...travel, opacity: { duration: 0.14 } }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && open && !busy) close();
          }}
        >
          {/* It only ever grows upwards, from the row of buttons that never moves. */}
          <div
            className="st-dock-high"
            style={{ blockSize: high ?? undefined }}
          >
            <div ref={box}>
              {review ? (
                <div className="st-dock-ask" inert={!open}>
                  <div>
                    <h2 ref={title} tabIndex={-1} id={id}>
                      {review.title}
                    </h2>
                    <p>{review.body}</p>
                    {review.list}
                  </div>
                </div>
              ) : null}
              {children ? <div className="st-dock-more">{children}</div> : null}
              <div className="st-dock-row">
                {state === 'done' ? (
                  <p className="st-dock-done" role="status">
                    <CheckDraw />
                    <span>
                      {done ??
                        (verbs === 'publish' ? w.save.published : w.save.saved)}
                    </span>
                  </p>
                ) : (
                  <>
                    {state === 'failed' ? (
                      <p role="alert">
                        <TriangleAlert size={18} aria-hidden />
                        <span>{failed ?? w.save.failed}</span>
                      </p>
                    ) : (
                      <p role="status">{open ? null : (what ?? w.save.n(n))}</p>
                    )}
                    <button
                      type="button"
                      aria-disabled={busy || undefined}
                      data-word={Boolean(undo) || open || undefined}
                      onClick={() => {
                        if (busy) return;
                        if (open) {
                          close();
                          return;
                        }
                        setState('idle');
                        land(dock.current);
                        onUndo();
                      }}
                    >
                      <Undo2 size={18} className="dk-flip" aria-hidden />
                      <span>{open ? review!.keep : (undo ?? w.save.undo)}</span>
                    </button>
                    <button
                      ref={go}
                      type="button"
                      data-main={open ? undefined : ''}
                      data-danger={open || undefined}
                      disabled={blocked}
                      /* Still there for the keyboard; it only ignores the second half of a double click. */
                      aria-disabled={busy || (open && !armed) || undefined}
                      aria-expanded={review && !open ? false : undefined}
                      onClick={(e) => {
                        if (busy || (open && !armed && e.detail)) return;
                        if (review && !open) {
                          setState('idle');
                          setAsking(true);
                        } else void save();
                      }}
                    >
                      {busy ? (
                        <RotateCw size={16} data-spin aria-hidden />
                      ) : null}
                      {word}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </motion.section>
      ) : null}
    </AnimatePresence>
  );
}
export const Tick = () => <Check size={14} strokeWidth={3} aria-hidden />;
