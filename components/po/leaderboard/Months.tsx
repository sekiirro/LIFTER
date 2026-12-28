'use client';

/** Every month since the first result, in the direction the two orders below are read, each with what happened to it. */
import { CircleDashed, Eye, EyeOff, Hourglass, X } from 'lucide-react';
import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import type { Copy, Words } from './copy';
import { stateOf, type Ledger, type MonthState } from './model';

const MARK: Partial<Record<MonthState, typeof Eye>> = {
  visible: Eye,
  waiting: Hourglass,
  open: CircleDashed,
  rejected: X,
};
export function Months({
  months,
  ledger,
  today,
  month,
  against,
  onMonth,
  c,
  w,
}: {
  months: string[];
  ledger: Ledger;
  today: string;
  month: string;
  /** The month it is held against. */
  against?: string;
  onMonth: (m: string) => void;
  c: Copy;
  w: Words;
}) {
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const reach = () => {
      const on = el.querySelector<HTMLElement>('[aria-current]');
      if (!on || el.scrollWidth <= el.clientWidth) return;
      const a = el.getBoundingClientRect(),
        b = on.getBoundingClientRect();
      if (b.left < a.left + 40 || b.right > a.right - 40)
        el.scrollLeft += b.left - a.left - (a.width - b.width) / 2;
    };
    reach();
    /* The words get their real width once the font is there. */
    const watch = new ResizeObserver(reach);
    watch.observe(el.firstElementChild!);
    return () => watch.disconnect();
  }, [month]);
  const walk = (e: KeyboardEvent) => {
    const on = getComputedStyle(e.currentTarget).direction === 'rtl' ? -1 : 1,
      by = e.key === 'ArrowRight' ? on : e.key === 'ArrowLeft' ? -on : 0;
    const to = months[months.indexOf(month) + by];
    if (!by || !to) return;
    e.preventDefault();
    onMonth(to);
    requestAnimationFrame(() =>
      box.current?.querySelector<HTMLElement>('[aria-current]')?.focus(),
    );
  };
  return (
    <nav ref={box} className="lb-months" aria-label={c.months} onKeyDown={walk}>
      <ul>
        {months.map((m) => {
          const s = stateOf(ledger, m, today),
            /* Nothing can be decided while it is off. */
            idle = !ledger.on && (s === 'waiting' || s === 'open'),
            Icon = idle ? EyeOff : MARK[s];
          return (
            <li key={m}>
              <button
                type="button"
                data-state={idle ? 'off' : s}
                data-against={m === against || undefined}
                aria-current={m === month ? 'page' : undefined}
                onClick={() => onMonth(m)}
              >
                <b>{w.month(m)}</b>
                <span key={s}>
                  {Icon ? <Icon size={14} aria-hidden /> : null}
                  {idle ? c.group.off : c.state[s]}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
