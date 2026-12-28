'use client';

/**
 * One choice out of a few. The chosen look is a second copy of the row, lying on the timeline's own colour and seen
 * through a window. The window's leading edge sets off first and the other follows, so you see where it went.
 * Radio group semantics with roving focus follow Klyv's MIT SegmentedControl; the stretch is after 21st.dev Stretch Tabs.
 */
import { animate, useMotionValue, useReducedMotion } from 'motion/react';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

export type Segment<T extends string> = {
  value: T;
  label: string;
  count?: number;
  /** What the number stands for, or what the icon means. */
  hint?: string;
  icon?: ReactNode;
};
const LEAD = { type: 'spring', duration: 0.3, bounce: 0 } as const;
const TRAIL = { type: 'spring', duration: 0.46, bounce: 0 } as const;

export function Segments<T extends string>({
  label,
  options,
  value,
  onChange,
  quiet,
  small,
}: {
  label: string;
  options: readonly Segment<T>[];
  value: T;
  onChange: (v: T) => void;
  /** Icons only, for the smaller choice beside the main one. */
  quiet?: boolean;
  small?: boolean;
}) {
  const still = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const l = useMotionValue(0);
  const r = useMotionValue(0);
  const placed = useRef(false);
  const shape = options.map((o) => `${o.label}${o.count ?? ''}`).join();

  useEffect(() => {
    const paint = () => {
      if (top.current)
        top.current.style.clipPath = `inset(0 ${r.get()}px 0 ${l.get()}px round var(--seg-r))`;
    };
    const a = l.on('change', paint);
    const b = r.on('change', paint);
    paint();
    return () => {
      a();
      b();
    };
  }, [l, r]);

  /* Measured from the real buttons, so any label length and either direction works. */
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const to = (jump: boolean) => {
      const on = el.querySelector<HTMLElement>('[aria-checked="true"]');
      if (!on || !el.offsetWidth) return;
      const L = on.offsetLeft;
      const R = el.offsetWidth - L - on.offsetWidth;
      if (jump) {
        l.jump(L);
        r.jump(R);
        if (top.current)
          top.current.style.clipPath = `inset(0 ${R}px 0 ${L}px round var(--seg-r))`;
        return;
      }
      const left = L < l.get();
      animate(l, L, left ? LEAD : TRAIL);
      animate(r, R, left ? TRAIL : LEAD);
      const b = box.current;
      if (b && b.scrollWidth > b.clientWidth)
        b.scrollTo({
          left:
            b.scrollLeft +
            on.getBoundingClientRect().left -
            b.getBoundingClientRect().left -
            (b.clientWidth - on.offsetWidth) / 2,
          behavior: still ? 'auto' : 'smooth',
        });
    };
    to(!placed.current || !!still);
    placed.current = true;
    /* The first report repeats what was just measured, unless a sheet was still hidden then. */
    let width = el.offsetWidth;
    const watch = new ResizeObserver(() => {
      if (el.offsetWidth === width) return;
      width = el.offsetWidth;
      to(true);
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [value, shape, l, r, still]);

  const move = (e: KeyboardEvent) => {
    const flip = getComputedStyle(e.currentTarget).direction === 'rtl' ? -1 : 1;
    const by =
      e.key === 'ArrowRight'
        ? flip
        : e.key === 'ArrowLeft'
          ? -flip
          : e.key === 'ArrowDown'
            ? 1
            : e.key === 'ArrowUp'
              ? -1
              : 0;
    const at = options.findIndex((o) => o.value === value);
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? options.length - 1
          : by
            ? (at + by + options.length) % options.length
            : -1;
    if (next < 0) return;
    e.preventDefault();
    onChange(options[next]!.value);
    row.current?.querySelectorAll<HTMLElement>('button')[next]?.focus();
  };
  const face = (o: Segment<T>) => (
    <>
      {o.icon}
      {quiet ? null : <span>{o.label}</span>}
      {o.count === undefined ? null : <b>{o.count.toLocaleString('en')}</b>}
    </>
  );
  return (
    <div
      className="ln-seg"
      data-quiet={quiet || undefined}
      data-small={small || undefined}
      ref={box}
    >
      <div className="ln-seg-in">
        <div
          ref={row}
          className="ln-seg-row"
          role="radiogroup"
          aria-label={label}
          onKeyDown={move}
        >
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={o.value === value}
              aria-label={quiet ? o.label : undefined}
              data-hint={o.hint}
              data-hint-touch={quiet || undefined}
              tabIndex={o.value === value ? 0 : -1}
              onClick={() => onChange(o.value)}
            >
              {face(o)}
            </button>
          ))}
        </div>
        <div className="ln-seg-cast" aria-hidden>
          <div
            ref={top}
            className="ln-seg-row ln-seg-top"
            data-scope-theme="light"
          >
            {options.map((o) => (
              <span key={o.value} className="ln-seg-face">
                {face(o)}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
