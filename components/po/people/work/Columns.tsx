'use client';

/**
 * The marks: one block is one check-in. They stand on the day their 24 hours ended, on the time the reply took, or on their
 * month. Time runs from left to right in both languages. Heights come from a scale and the number over the tallest column has
 * its own room, so nothing can grow over what stands above it.
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  daysIn,
  ENOUGH,
  STEPS,
  type Lens,
  type Mark,
} from '../../../../lib/platform-owner/performance';
import { put } from '../copy';
import { useTeam } from '../store';
import { monthName } from '../words';
import {
  checks,
  dayLong,
  dayOf,
  monthShort,
  own,
  say,
  stepName,
} from './words';

/** From here on a block is thick enough to be counted by eye. */
const COUNTABLE = 5;
const GLIDE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const iso = (m: string, d: number) => `${m}-${String(d).padStart(2, '0')}`;
const ORDER = ['on', 'open', 'late', 'in'] as const;
/** The end of the 24 hours stands after the twelfth step. */
const EDGE = 12;
/** Where a reply of so many hours stands, 0 to 1. */
export const spotOfReply = (hours: number) =>
  (hours <= 24
    ? (hours / 24) * EDGE
    : hours <= 72
      ? EDGE + (hours - 24) / 24
      : EDGE + 2.5) / STEPS;

export function Axis({
  lens,
  month,
  months,
  today,
  says,
}: {
  lens: Lens;
  month: string;
  months: readonly string[];
  today: number | null;
  says: string;
}) {
  const { locale } = useTeam(),
    w = say(locale);
  const n =
    lens === 'days' ? daysIn(month) : lens === 'reply' ? STEPS : months.length;
  return (
    <div
      className="wk-axis"
      dir="ltr"
      data-lens={lens}
      style={{ '--n': n } as CSSProperties}
    >
      <span className="ptr-ro-sr">{says}</span>
      {lens === 'days'
        ? [1, 8, 15, 22, 29]
            .filter((d) => d <= n && (!today || Math.abs(d - today) > 2))
            .map((d) => (
              <span
                key={d}
                data-near={(today && Math.abs(d - today) < 5) || undefined}
                style={{ gridColumn: d }}
                aria-hidden
              >
                {d}
              </span>
            ))
        : null}
      {lens === 'days' && today ? (
        <span key="now" data-now style={{ gridColumn: today }} aria-hidden>
          {w.today}
        </span>
      ) : null}
      {lens === 'reply'
        ? (
            [
              [0, w.xStart],
              [6, w.x12],
              [EDGE, w.x24],
              [14.5, w.x3],
              [15.5, w.xNone],
            ] as const
          ).map(([at, x]) => (
            <span
              key={at}
              data-at={at}
              lang={locale}
              style={{ '--x': at / STEPS } as CSSProperties}
              aria-hidden
            >
              <bdi>{x}</bdi>
            </span>
          ))
        : null}
      {lens === 'months'
        ? months.map((m, i) => (
            <span
              key={m}
              data-now={m === month || undefined}
              style={{ gridColumn: i + 1 }}
              aria-hidden
            >
              {monthShort(m, locale)}
            </span>
          ))
        : null}
    </div>
  );
}

export function Columns({
  lens,
  month,
  months,
  marks,
  rates,
  max,
  tall,
  today,
  middle,
  label,
  at,
  onPick,
  down,
  light,
}: {
  lens: Lens;
  month: string;
  months: readonly string[];
  marks: readonly Mark[];
  /** Months only: how much of each was in time, 0 to 1. */
  rates?: readonly (number | null)[];
  max: number;
  /** Pixels the tallest column may take. */
  tall: number;
  today: number | null;
  /** The usual reply in hours, drawn on the reply time. */
  middle?: number | null;
  /** All of it in one sentence, for whoever listens to it. */
  label: string;
  /** The column that was chosen, from 0. */
  at?: number | null;
  /** Given: the columns can be chosen. */
  onPick?: (i: number | null) => void;
  /** Hangs from the line instead of standing on it. */
  down?: boolean;
  /** Many of these at once: they change together, as one movement each. */
  light?: boolean;
}) {
  const { locale } = useTeam(),
    w = say(locale),
    box = useRef<HTMLDivElement>(null),
    [over, setOver] = useState<number | null>(null),
    drag = useRef<{ x: number; y: number; on: boolean } | null>(null);
  const n = marks.length,
    u = tall / Math.max(max, 1),
    /* Whole pixels, so every block ends on a line. */
    unit = u >= COUNTABLE ? Math.min(Math.floor(u), tall > 60 ? 14 : 11) : u,
    /* Six months are compared by share, so a whole month is one height, and one with too few for a share stays low. */
    whole = lens === 'months',
    high = (d: Mark, s: (typeof ORDER)[number]) =>
      whole
        ? d.n
          ? (d[s] / d.n) * (d.in + d.late + d.open < ENOUGH ? 8 : tall)
          : 0
        : d[s] * unit * Math.min(1, max / Math.max(1, d.n)),
    worst = marks.reduce(
      (b, d, i) => (d.open > (marks[b]?.open ?? 0) ? i : b),
      0,
    ),
    peak = lens === 'days' && (marks[worst]?.open ?? 0) > 1 ? worst : -1;
  const from = (x: number) => {
    const b = box.current!.getBoundingClientRect();
    return Math.max(
      0,
      Math.min(n - 1, Math.floor(((x - b.left) / b.width) * n)),
    );
  };
  /* Beside an empty column the nearest one with something on it is meant. */
  const near = (i: number) => {
    if (marks[i]!.n) return i;
    for (let k = 1; k < 3; k++)
      for (const e of [i - k, i + k]) if (marks[e]?.n) return e;
    return null;
  };
  const step = (by: number) => {
    let i = (at ?? (by > 0 ? -1 : n)) + by;
    while (i >= 0 && i < n && !marks[i]!.n) i += by;
    if (i >= 0 && i < n) onPick?.(i);
  };

  /* A column grows from what it was: from the last month to this one, and out of the line when it stands for something else. */
  const heights = useRef<{
    lens: Lens;
    n: number;
    at: Map<string, [number, number]>;
  } | null>(null);
  const shape = `${lens}${n}${unit}${marks.map((d) => `${d.on}.${d.open}.${d.late}.${d.in}`).join()}`;
  useLayoutEffect(() => {
    const el = box.current!,
      next = new Map<string, [number, number]>();
    marks.forEach((d, i) => {
      let base = 0;
      for (const s of [...ORDER].reverse()) {
        const h = high(d, s);
        if (h) next.set(`${i}${s}`, [base, h]);
        base += h;
      }
    });
    const was = heights.current;
    heights.current = { lens, n, at: next };
    if (!was || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const same = was.lens === lens,
      sign = down ? -1 : 1;
    if (light) {
      el.querySelector('.wk-cols')?.animate(
        [
          {
            transform: `scaleY(${same ? 0.72 : 0.04})`,
            opacity: same ? 0.5 : 0,
          },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 300, easing: GLIDE },
      );
      return;
    }
    el.querySelectorAll<HTMLElement>('[data-k]').forEach((x) => {
      const k = x.dataset.k!,
        [b, h] = next.get(k)!,
        old = same ? was.at.get(k) : undefined,
        i = Number.parseInt(k, 10);
      if (old && old[0] === b && old[1] === h) return;
      x.animate(
        [
          {
            transform: old
              ? `translateY(${sign * (b - old[0])}px) scaleY(${old[1] / h})`
              : `translateY(${sign * b}px) scaleY(0.02)`,
          },
          { transform: 'none' },
        ],
        /* Out of the line they rise as one wave, the first a little before the last. Between two months all go together. */
        {
          duration: 380,
          easing: GLIDE,
          delay: same ? 0 : (i / n) * 90,
          fill: 'backwards',
        },
      );
    });
  }, [shape]); // eslint-disable-line react-hooks/exhaustive-deps -- the shape says all of it

  const lit = over ?? at ?? null,
    tip = over === null ? null : marks[over];
  useEffect(() => {
    if (!onPick) return;
    const el = box.current!;
    /* Across is the chart's, up and down stays the page's. */
    const move = (e: TouchEvent) => {
      if (drag.current?.on) e.preventDefault();
    };
    el.addEventListener('touchmove', move, { passive: false });
    return () => el.removeEventListener('touchmove', move);
  }, [onPick]);
  const name = (i: number) =>
    lens === 'days'
      ? dayLong(dayOf(iso(month, i + 1)), locale)
      : lens === 'reply'
        ? stepName(i, locale)
        : monthName(months[i]!, locale);
  const interact = onPick
    ? {
        role: 'slider',
        tabIndex: 0,
        'aria-label': label,
        'aria-valuemin': 1,
        'aria-valuemax': n,
        'aria-valuenow': (at ?? 0) + 1,
        'aria-valuetext':
          at === null || at === undefined
            ? label
            : `${name(at)}: ${checks(marks[at]?.n ?? 0, locale)}`,
        onKeyDown: (e: React.KeyboardEvent) => {
          const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
          if (by && !e.altKey && !e.metaKey && !e.ctrlKey) {
            e.preventDefault();
            e.stopPropagation();
            step(by);
          } else if (
            (e.key === 'Escape' || e.key === 'Backspace') &&
            at !== null &&
            at !== undefined &&
            lens !== 'months'
          ) {
            e.preventDefault();
            e.stopPropagation();
            onPick(null);
          }
        },
        onPointerDown: (e: React.PointerEvent) => {
          drag.current = { x: e.clientX, y: e.clientY, on: false };
          if (e.pointerType !== 'mouse') setOver(near(from(e.clientX)));
        },
        onPointerMove: (e: React.PointerEvent) => {
          const d = drag.current;
          if (
            d &&
            !d.on &&
            e.pointerType !== 'mouse' &&
            Math.abs(e.clientX - d.x) > 6 &&
            Math.abs(e.clientX - d.x) > Math.abs(e.clientY - d.y)
          ) {
            d.on = true;
            e.currentTarget.setPointerCapture(e.pointerId);
          }
          if (e.pointerType === 'mouse' || d?.on)
            setOver(near(from(e.clientX)));
        },
        onPointerUp: (e: React.PointerEvent) => {
          const i = near(from(e.clientX)),
            moved = drag.current?.on;
          drag.current = null;
          if (i !== null)
            onPick(i === at && !moved && lens !== 'months' ? null : i);
          if (e.pointerType !== 'mouse') setOver(null);
        },
        onPointerCancel: () => {
          drag.current = null;
          setOver(null);
        },
        onPointerLeave: () => {
          if (!drag.current?.on) setOver(null);
        },
      }
    : { role: 'img', 'aria-label': label };
  return (
    <div
      ref={box}
      dir="ltr"
      className="wk-days"
      data-lens={lens}
      data-down={down || undefined}
      data-pick={onPick ? '' : undefined}
      data-some={(onPick && lit !== null && lens !== 'months') || undefined}
      style={
        { '--n': n, '--tall': `${tall}px`, '--u': `${unit}px` } as CSSProperties
      }
      data-blocks={(!whole && unit >= COUNTABLE) || undefined}
      {...interact}
    >
      {lens === 'days' && today ? (
        <i
          className="wk-today"
          style={{ '--x': (today - 0.5) / n } as CSSProperties}
        />
      ) : null}
      {lens === 'reply' ? (
        <i
          className="wk-today"
          data-edge
          style={{ '--x': EDGE / STEPS } as CSSProperties}
        />
      ) : null}
      {lens === 'reply' && middle !== null && middle !== undefined ? (
        <i
          className="wk-middle"
          style={{ '--x': spotOfReply(middle) } as CSSProperties}
        />
      ) : null}
      <div className="wk-cols">
        {marks.map((d, i) => (
          <span
            key={i}
            className="wk-day"
            data-lit={lit === i || undefined}
            data-this={(lens === 'months' && months[i] === month) || undefined}
            data-later={
              (lens === 'days' && today && i + 1 > today) ||
              (lens === 'reply' && i >= EDGE) ||
              undefined
            }
          >
            {lens === 'months' ? (
              rates?.[i] !== null && rates?.[i] !== undefined ? (
                <b className="wk-peak" data-all>
                  {Math.round(rates[i] * 100)}%
                </b>
              ) : null
            ) : d.n > max ? (
              <b className="wk-peak" data-all={d.open < d.n || undefined}>
                {d.n}
              </b>
            ) : i === peak ? (
              <b className="wk-peak">{d.open}</b>
            ) : null}
            {ORDER.map((s) =>
              d[s] ? (
                <i
                  key={s}
                  data-k={`${i}${s}`}
                  data-s={s}
                  style={{ blockSize: high(d, s) }}
                />
              ) : null,
            )}
            {!whole && d.n > max ? <em className="wk-cut" /> : null}
          </span>
        ))}
      </div>
      {tip?.n ? (
        <span
          className="wk-tip"
          style={
            {
              '--x': (over! + 0.5) / n,
              '--k': (over! + 1) / n,
            } as CSSProperties
          }
          lang={locale}
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
        >
          <b>{name(over!)}</b>
          {(
            [
              [tip.open, w.cOpen, 'open'],
              [tip.late, w.gLate, 'late'],
              [tip.in, w.gIn, 'in'],
              [tip.on, w.gOn, 'on'],
            ] as const
          ).map(([k, x, s]) =>
            k ? (
              <span key={s} data-s={s}>
                {x} <em>{own(k)}</em>
              </span>
            ) : null,
          )}
          {lens === 'months' &&
          rates?.[over!] !== null &&
          rates?.[over!] !== undefined ? (
            <small>
              {put(w.tipRate, { p: `${Math.round(rates[over!]! * 100)}%` })}
            </small>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}
