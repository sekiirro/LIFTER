'use client';

/* Small shared pieces of the Revenue Overview: money, icons, count-up, grow animation, tooltip state. */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { fmtMinor } from '../../lib/revenue/overview';

export const ICONS: Record<string, string> = {
  chev: 'm9 6 6 6-6 6',
  chevl: 'm15 6-6 6 6 6',
  down: 'm6 9 6 6 6-6',
  up: 'm6 15 6-6 6 6',
  x: 'M6 6l12 12M18 6 6 18',
  clock: 'M12 7.5V12l3 2',
  info: 'M12 11v5M12 8v.01',
  cal: 'M4 10h16M9 3v4M15 3v4',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  shield: 'M12 3 5 6v5.5c0 4.4 3 8 7 9.5 4-1.5 7-5.1 7-9.5V6z',
  alert: 'M12 4 21 19.5H3zM12 10v4.5M12 17v.01',
  ext: 'M14 5h5v5M19 5l-8 8M17 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4',
  table: 'M4 10h16M4 14.5h16M10 10v9',
  bars: 'M6 19v-6M12 19V7M18 19v-9',
  step: 'M4 19h4v-5h4v-4h4V6h4',
  retry: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4',
  person: 'M4.5 20c1-3.8 4-6 7.5-6s6.5 2.2 7.5 6',
  hour: 'M7 3.5h10M7 20.5h10M8 3.5c0 4 8 4.5 8 8.5s-8 4.5-8 8.5M16 3.5c0 4-8 4.5-8 8.5s8 4.5 8 8.5',
  chart: 'M5 20V10M12 20V4M19 20v-7',
  box: 'm12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  inbox: 'M4 13.5 6.5 5h11L20 13.5V19H4zM4 13.5h4.5l1 2h5l1-2H20',
};
const CIRCLE = new Set(['clock', 'info', 'check-c']);

export function Ico({ n, c = '' }: { n: string; c?: string }) {
  const d = ICONS[n] ?? '';
  return (
    <svg className={`i ${c}`} viewBox="0 0 24 24" aria-hidden="true">
      {CIRCLE.has(n) ? <circle cx="12" cy="12" r="8.5" /> : null}
      {n === 'person' ? <circle cx="12" cy="8" r="3.8" /> : null}
      {n === 'cal' ? <rect x="4" y="5" width="16" height="15" rx="2" /> : null}
      {n === 'table' ? (
        <rect x="4" y="5" width="16" height="14" rx="2" />
      ) : null}
      {n === 'dash' ? (
        <circle cx="12" cy="12" r="8.5" strokeDasharray="3 3" />
      ) : null}
      {n === 'checkc' ? (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="m8.5 12.3 2.4 2.4 4.6-5" />
        </>
      ) : null}
      {d ? <path d={d} /> : null}
    </svg>
  );
}

export function Amt({
  minor,
  cur,
  className = '',
}: {
  minor: number;
  cur: string;
  className?: string;
}) {
  const f = fmtMinor(minor);
  return (
    <span className={`amt ${className}`} dir="ltr">
      {f.whole}
      <span className="fr">{f.frac}</span>
      <span className="c">{cur}</span>
    </span>
  );
}

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 620 ms ease-out-cubic count-up from the last shown value; runs only when the value changes. */
export function CountAmt({ v, cur }: { v: number; cur: string }) {
  const [shown, setShown] = useState(v);
  const from = useRef(v);
  const first = useRef(true);
  useEffect(() => {
    const start = first.current ? 0 : from.current;
    first.current = false;
    if (prefersReducedMotion() || start === v) {
      from.current = v;
      setShown(v);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / 620);
      const e = 1 - Math.pow(1 - p, 3);
      const val = p < 1 ? Math.round(start + (v - start) * e) : v;
      from.current = val;
      setShown(val);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [v]);
  return <Amt minor={shown} cur={cur} />;
}

/** Value that starts at its last shown value (0 on mount) and moves to `target` one paint later, so CSS transitions play. */
export function useGrow(target: number) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let a = requestAnimationFrame(() => {
      a = requestAnimationFrame(() => setV(target));
    });
    return () => cancelAnimationFrame(a);
  }, [target]);
  return v;
}

export function Grow({
  to,
  prop,
  className,
  ...rest
}: {
  to: number;
  prop: 'f' | 'w';
  className?: string;
} & Record<string, unknown>) {
  const v = useGrow(to);
  const style: CSSProperties =
    prop === 'f' ? { flexGrow: v } : { width: `${v}%` };
  return <i className={className} style={style} {...rest} />;
}

export type TipRow = { sw?: string; val: string; lab: string };
export type TipState = {
  rect: { left: number; top: number; bottom: number; width: number };
  title?: string;
  rows: TipRow[];
  foot?: string;
} | null;

export function Tip({ tip }: { tip: TipState }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!tip || !el) return;
    const tw = el.offsetWidth;
    const th = el.offsetHeight;
    const r = tip.rect;
    let x = r.left + r.width / 2 - tw / 2;
    let y = r.top - th - 10;
    if (y < 8) y = r.bottom + 10;
    x = Math.max(8, Math.min(window.innerWidth - tw - 8, x));
    setPos({ left: x, top: y });
  }, [tip]);
  return (
    <div
      ref={ref}
      className={`tip ${tip ? 'show' : ''}`}
      role="tooltip"
      aria-hidden={!tip}
      style={{ left: pos.left, top: pos.top }}
    >
      {tip?.title ? (
        <div className="t" dir="auto">
          {tip.title}
        </div>
      ) : null}
      {tip?.rows.map((r, i) => (
        <div className="r" key={i}>
          <span
            className="lk"
            style={{
              height: 8,
              width: 8,
              borderRadius: 2,
              background: 'transparent',
              ...(r.sw ? cssOf(r.sw) : {}),
            }}
          />
          <span
            className="val tnum"
            dir="ltr"
            style={{ unicodeBidi: 'isolate' }}
          >
            {r.val}
          </span>
          <span className="lab">{r.lab}</span>
        </div>
      ))}
      {tip?.foot ? (
        <div className="f" dir="auto">
          {tip.foot}
        </div>
      ) : null}
    </div>
  );
}

function cssOf(s: string): CSSProperties {
  const o: Record<string, string> = {};
  for (const part of s.split(/;(?![^(]*\))/)) {
    const i = part.indexOf(':');
    if (i < 0) continue;
    const k = part
      .slice(0, i)
      .trim()
      .replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
    o[k] = part.slice(i + 1).trim();
  }
  return o as CSSProperties;
}

export const SW = {
  over: 'background:var(--c-over)',
  up: 'background:var(--c-up)',
  nod: 'background:repeating-linear-gradient(135deg,var(--c-nod) 0 1.5px,transparent 1.5px 3.5px);box-shadow:inset 0 0 0 1px var(--c-nod)',
  cur: (c: string) => `background:var(--cur-${c})`,
  ref: 'background:repeating-linear-gradient(135deg,var(--refund) 0 1.5px,transparent 1.5px 3.5px);box-shadow:inset 0 0 0 1px var(--refund)',
  ghost: 'background:var(--ghost)',
};

/** Hook: tooltip state + helpers to show it from an element or a rect. */
export function useTip() {
  const [tip, setTip] = useState<TipState>(null);
  const show = (target: Element, t: Omit<NonNullable<TipState>, 'rect'>) => {
    const r = target.getBoundingClientRect();
    setTip({
      ...t,
      rect: { left: r.left, top: r.top, bottom: r.bottom, width: r.width },
    });
  };
  const showRect = (
    rect: { left: number; top: number; bottom: number; width: number },
    t: Omit<NonNullable<TipState>, 'rect'>,
  ) => setTip({ ...t, rect });
  const hide = () => setTip(null);
  useEffect(() => {
    const h = () => setTip(null);
    document.addEventListener('scroll', h, { passive: true, capture: true });
    return () => document.removeEventListener('scroll', h, { capture: true });
  }, []);
  return { tip, show, showRect, hide };
}
