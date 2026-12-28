'use client';

/**
 * Two different amounts, never mixed. One sum says how the large figure, what stays with the gym, comes from what was collected.
 * The line is what was collected, and only that: nobody has the daily shares. A reading head stands at today and follows a
 * finger, the pointer or the arrow keys to any day.
 */
import NumberFlow from '@number-flow/react';
import { ArrowDown, ArrowUp, Equal, Flag } from 'lucide-react';
import { animate, useReducedMotion } from 'motion/react';
import {
  memo,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { useDeckPage } from '../../po/deck/context';
import { money } from '../day/bits';
import type { Money } from '../day/model';
import { Go, useDates, whole } from './bits';
import { curve, passed, running, type Point } from './curve';
import { useBox, useIso, useLight, useSeen } from './decide';

const short = (minor: number) =>
  new Intl.NumberFormat('en', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(minor / 100);

/** Everything about the month that any drawing of it needs. */
function useMonth(m: Money, today: string) {
  const say = useDates();
  const { locale } = useLight();
  return useMemo(() => {
    const paid = Number(m.paid);
    const prev = m.previous === null ? null : Number(m.previous);
    const [y, mo] = today.split('-').map(Number) as [number, number];
    const before = new Date(Date.UTC(y, mo - 2, 15)).toISOString().slice(0, 10);
    return {
      total: m.days?.length ? running(m.days) : null,
      last: m.before?.length ? running(m.before) : null,
      paid,
      share: Number(m.share),
      stays: Number(m.stays),
      prev,
      diff: prev && prev > 0 ? Math.round(((paid - prev) / prev) * 100) : null,
      long: new Date(Date.UTC(y, mo, 0)).getUTCDate(),
      today: Number(today.slice(8, 10)),
      month: say.month(today),
      before: say.month(before),
      date: (n: number) =>
        say.date(`${today.slice(0, 8)}${String(n).padStart(2, '0')}`),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, today, locale]);
}
type F = ReturnType<typeof useMonth>;

export const Month = memo(function Month({
  m,
  day,
  ws,
  paid,
  behind,
}: {
  m: Money;
  day: string;
  ws: string;
  /** Bumped when money came in from this page. */
  paid: number;
  /** Something was recorded and these numbers are from before it. */
  behind: boolean;
}) {
  const { t, to } = useLight();
  const f = useMonth(m, day);
  const [read, setRead] = useState<number | null>(null);
  const today = (f.total?.length ?? 1) - 1;
  const Up = !f.diff ? Equal : f.diff > 0 ? ArrowUp : ArrowDown;
  return (
    <section
      className="hm-mo"
      data-tour="wo-home-insights"
      data-reading={read !== null || undefined}
    >
      <div className="hm-mo-in">
        {/* One sum across the top. It reads the way the language reads: collected, less LIFTER's part, is the gym's. */}
        <div className="hm-sums">
          <div className="hm-keep">
            <h2>
              {t.keeps} <small>{t.period(f.today, f.month)}</small>
            </h2>
            <p className="hm-big" dir="ltr">
              <span className="hm-sr">{money(String(f.stays))}</span>
              <span aria-hidden>
                <NumberFlow
                  value={Math.round(f.stays / 100)}
                  locales="en"
                  transformTiming={{
                    duration: 700,
                    easing: 'cubic-bezier(0.32,0.72,0,1)',
                  }}
                />
                <small>EGP</small>
              </span>
            </p>
          </div>
          <i data-op="1" aria-hidden />
          <div className="hm-fee">
            <h3>{t.lifter}</h3>
            <p>
              <b dir="ltr">{whole(f.share)}</b>
            </p>
          </div>
          <i data-op="2" aria-hidden />
          <div className="hm-got-in">
            <h3>
              <i aria-hidden />
              {t.collected(f.month)}
            </h3>
            <p>
              <b dir="ltr">{whole(f.paid)}</b>
            </p>
          </div>
          {f.diff !== null ? (
            <p className="hm-vs" data-up={f.diff > 0 || undefined}>
              <Up size={15} strokeWidth={2.8} aria-hidden />
              {f.diff > 0
                ? t.above(f.diff, f.before)
                : f.diff < 0
                  ? t.below(-f.diff, f.before)
                  : t.level(f.before)}
            </p>
          ) : (
            <p className="hm-vs">
              {f.prev === null ? t.noBefore : t.zeroBefore(f.before)}
            </p>
          )}
        </div>
        {f.total ? (
          <Plot
            f={f}
            total={f.total}
            joined={paid}
            at={read ?? today}
            reading={read !== null}
            onRead={setRead}
          />
        ) : (
          <p className="hm-nodays">{t.noDays}</p>
        )}
        <footer>
          {/* The key, where a phone has no room for it inside the drawing. */}
          {f.total ? (
            <span className="hm-leg">
              <span>
                <i data-now aria-hidden />
                {t.collectedShort(f.month)}
              </span>
              {f.prev && f.last ? (
                <span>
                  <i aria-hidden />
                  {t.total(f.before)} <b dir="ltr">{whole(f.prev)}</b>
                </span>
              ) : null}
            </span>
          ) : null}
          {behind ? <span data-behind>{t.behind}</span> : null}
          {m.back !== '0' ? <span>{t.refunds(money(m.back))}</span> : null}
          {m.unrated.map((u) => (
            <span key={u.currency}>
              {t.unrated(money(u.minor, u.currency))}
            </span>
          ))}
          <Go href={to(`/revenue?workspace=${ws}`)}>{t.moneyGo}</Go>
        </footer>
      </div>
    </section>
  );
});

const GAP = 14;
const TAG = 236;
/** Room the sentence about last month needs before its day. */
const SAID = 420;
const SAID_SHORT = 190;

function Plot({
  f,
  total,
  joined,
  at,
  reading,
  onRead,
}: {
  f: F;
  total: readonly number[];
  joined: number;
  at: number;
  reading: boolean;
  onRead: (d: number | null) => void;
}) {
  const { t } = useLight();
  const id = useId();
  const [ref, box] = useBox<HTMLDivElement>();
  const [host, seen] = useSeen<HTMLDivElement>();
  const still = !!useReducedMotion();
  const { arrival } = useDeckPage();
  const [note, setNote] = useState(false);
  const [W, H] = box ?? [0, 0];
  const today = total.length - 1;
  const wide = W >= 560;
  /* The last days keep room for the words under them. */
  const D = W - (wide ? 14 : 8);
  const g = useMemo(() => {
    if (!W || !H) return null;
    const floor = H - 28;
    const last = f.last;
    const n = Math.max(f.long, (last?.length ?? 1) - 1);
    const max = Math.max(total.at(-1)!, last?.at(-1) ?? 0, 1) * 1.015;
    const x = (v: number) => (v / n) * D;
    const y = (v: number) => floor - (v / max) * (floor - 12);
    const now = curve(total.map((v, i): Point => [x(i), y(v)]));
    const was = last && curve(last.map((v, i): Point => [x(i), y(v)]));
    const level = f.prev || null;
    const c = level ? passed(total, level) : null;
    let cross: number | null = null;
    if (c && level) {
      let [a, b] = [x(c - 1), x(c)];
      for (let i = 0; i < 24; i++) {
        const mid = (a + b) / 2;
        if (now.at(mid) > y(level)) a = mid;
        else b = mid;
      }
      cross = b;
    }
    const step = [50, 100, 200, 250, 500, 1000, 2000, 4000, 5000, 10000]
      .flatMap((s) => [s * 100, s * 10000, s * 1000000])
      .sort((a, b) => a - b)
      .find((s) => max / s <= 3.9)!;
    return {
      n,
      x,
      y,
      floor,
      now,
      was,
      level,
      c,
      cross,
      ticks: [1, 2, 3].map((k) => k * step).filter((v) => v < max * 0.9),
      end: x(today),
      /* The lower of the two lines at a place. */
      low: (v: number) => Math.max(now.at(v), was?.at(v) ?? 0),
    };
  }, [W, H, D, f, total, today]);

  /* First seen: last month is already there, and this month is drawn past it. The head rides on the line. */
  const straight = still || arrival === 'switch';
  const [drawn, setDrawn] = useState(false);
  const done = drawn || straight;
  const stop = useRef<(() => void) | null>(null);
  const put = (x: number, y: number) => {
    ref.current?.style.setProperty('--x', `${x}px`);
    ref.current?.style.setProperty('--y', `${y}px`);
  };
  const ready = !!g;
  useEffect(() => {
    if (!seen || !ready || done || !g) return;
    const run = animate(0, 1, {
      duration: 0.95,
      ease: [0.45, 0.05, 0.15, 1],
      onUpdate: (p) => {
        const x = p * g.end;
        put(x, g.now.at(x));
        const el = ref.current;
        if (el && g.cross && x >= g.cross) {
          el.dataset.passed = '';
          el.parentElement!.dataset.passed = '';
        }
      },
      onComplete: () => setDrawn(true),
    });
    stop.current = () => run.stop();
    return () => run.stop();
    // The drawing runs once, over the size it started with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seen, ready, done]);
  useIso(() => {
    if (!g) return;
    if (!done) put(0, g.floor);
    else put(g.x(at), g.y(total[at]!));
  }, [g, done, at, total]);

  /* On a phone the day is read in the place of the smaller sums. How high that place is depends on how their words wrap. */
  useIso(() => {
    const el = ref.current;
    if (!reading || wide || !el) return;
    const keep = el.closest('.hm-mo')?.querySelector('.hm-keep');
    if (!keep) return;
    const room =
      el.getBoundingClientRect().top - keep.getBoundingClientRect().bottom - 2;
    el.style.setProperty('--room', `${Math.max(96, Math.round(room))}px`);
  }, [reading, wide, ref]);

  if (!g)
    return (
      <div ref={host} className="hm-host">
        <div ref={ref} className="hm-plot" />
      </div>
    );
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const v = Math.round(((e.clientX - r.left) / D) * g.n);
    stop.current?.();
    setDrawn(true);
    onRead(v >= today ? null : Math.max(1, v));
  };
  const keys = (e: KeyboardEvent) => {
    const to = {
      ArrowLeft: at - 1,
      ArrowDown: at - 1,
      ArrowRight: at + 1,
      ArrowUp: at + 1,
      PageDown: at - 7,
      PageUp: at + 7,
      Home: 1,
      End: today,
    }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    setDrawn(true);
    const v = Math.min(today, Math.max(1, to));
    onRead(v === today ? null : v);
  };
  const same = f.last ? f.last[Math.min(at, f.last.length - 1)]! : null;
  const here = g.c === at;
  const said = !!g.c && g.x(g.c) > (wide ? SAID : SAID_SHORT);
  const crossed = g.c ? t.crossed(f.date(g.c), f.before) : '';
  /* Beside the head and never on it: to the left above the line, further on below it, and to the right in the first days. */
  const th = (same === null ? 76 : 102) + (here ? 48 : 0);
  const tw = Math.min(TAG, W);
  const hx = g.x(at);
  const left = hx - tw - GAP;
  const over = g.now.at(hx) - GAP - th;
  const tag = !wide
    ? /* A finger covers the line, so the day is read where the month's sum stands, and nothing is half covered. */
      { left: 0, top: 'calc(-1 * var(--room))' }
    : left < 0
      ? { left: hx + GAP, top: g.now.at(hx + GAP + tw) - GAP - th }
      : { left, top: over >= 0 ? over : g.now.at(left) + 12 };
  const line = g.now.path;
  const area = `${line}L${g.end},${g.floor}L0,${g.floor}Z`;
  const layer = (
    <svg width={W} height={H} aria-hidden>
      <path d={area} fill={`url(#${id}a)`} />
      {/* The glow is three wide, faint strokes: a blur would be painted again on every frame. */}
      {[16, 10, 6].map((w) => (
        <path
          key={w}
          d={line}
          className="hm-glow"
          strokeWidth={w}
          stroke={`url(#${id}b)`}
        />
      ))}
      <path d={line} className="hm-line" stroke={`url(#${id}s)`} />
    </svg>
  );
  return (
    <div ref={host} className="hm-host">
      <div
        ref={ref}
        className="hm-plot"
        role="slider"
        tabIndex={0}
        aria-label={t.reader}
        aria-valuemin={1}
        aria-valuemax={today}
        aria-valuenow={at}
        aria-valuetext={`${t.collectedShort(t.upTo(f.month, at))}: ${money(String(total[at]!))}${same === null ? '' : `. ${t.upTo(f.before, at)}: ${money(String(same))}`}${here ? `. ${crossed}` : ''}`}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={() => onRead(null)}
        onPointerCancel={() => onRead(null)}
        onKeyDown={keys}
        onBlur={() => onRead(null)}
        data-drawn={done || undefined}
        data-passed={(done && g.cross !== null) || undefined}
        data-reading={reading || undefined}
        data-narrow={!wide || undefined}
        style={{ '--floor': `${g.floor}px` } as CSSProperties}
      >
        <svg width="0" height="0" className="hm-sr" aria-hidden>
          <defs>
            <linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0"
                stopColor="var(--gym-glow)"
                stopOpacity="var(--fill)"
              />
              <stop offset="1" stopColor="var(--gym-glow)" stopOpacity="0" />
            </linearGradient>
            {(['s', 'b'] as const).map((k) => (
              <linearGradient
                key={k}
                id={`${id}${k}`}
                gradientUnits="userSpaceOnUse"
                x1="0"
                y1="0"
                x2={g.end}
                y2="0"
              >
                {k === 's' ? (
                  <>
                    <stop offset="0" stopColor="var(--gym-ramp-3)" />
                    {g.cross ? (
                      <stop
                        offset={(g.cross / g.end) * 0.985}
                        stopColor="var(--gym-ramp-4)"
                      />
                    ) : null}
                    <stop offset="1" stopColor="var(--tip)" />
                  </>
                ) : (
                  <>
                    <stop
                      offset="0.1"
                      stopColor="var(--gym-ramp-4)"
                      stopOpacity="0"
                    />
                    <stop offset="1" stopColor="var(--gym-ramp-4)" />
                  </>
                )}
              </linearGradient>
            ))}
            <linearGradient
              id={`${id}g`}
              gradientUnits="userSpaceOnUse"
              x1="0"
              y1="0"
              x2={D}
              y2="0"
            >
              <stop offset="0" stopColor="var(--label)" stopOpacity="0.1" />
              <stop offset="1" stopColor="var(--label)" stopOpacity="0.16" />
            </linearGradient>
            <clipPath id={`${id}v`}>
              <rect
                x={g.cross ?? 0}
                y="-40"
                width={Math.max(0, g.end - (g.cross ?? 0)) + 40}
                height={(g.level ? g.y(g.level) : 0) + 40}
              />
            </clipPath>
          </defs>
        </svg>
        <svg width={W} height={H} className="hm-back" aria-hidden>
          {g.ticks.map((v) => (
            <line
              key={v}
              x1="0"
              x2={D}
              y1={g.y(v)}
              y2={g.y(v)}
              stroke={`url(#${id}g)`}
            />
          ))}
          <line x1="0" x2={W} y1={g.floor} y2={g.floor} className="hm-base" />
          {g.was ? <path d={g.was.path} className="hm-was" /> : null}
        </svg>
        <div className="hm-dim">{layer}</div>
        <div className="hm-now">{layer}</div>
        {g.level && g.cross ? (
          /* Past last month's whole total: the only bright part, and it comes with the line. */
          <svg width={W} height={H} className="hm-now" aria-hidden>
            <g clipPath={`url(#${id}v)`}>
              <path d={area} fill="var(--gym-lit)" fillOpacity="var(--past)" />
              <path
                d={line}
                className="hm-glow"
                strokeWidth={12}
                stroke="var(--gym-lit)"
              />
              <path d={line} className="hm-line" stroke="var(--tip)" />
            </g>
          </svg>
        ) : null}
        {g.level && g.was && g.cross ? (
          <svg width={W} height={H} className="hm-over" aria-hidden>
            <line
              x1={g.cross}
              x2={g.x(f.last!.length - 1)}
              y1={g.y(g.level)}
              y2={g.y(g.level)}
            />
          </svg>
        ) : null}
        {g.ticks.map((v) => (
          <span key={v} className="hm-y" style={{ top: g.y(v) }} dir="ltr">
            {short(v)}
          </span>
        ))}
        {[1, 5, 10, 15, 20, 25]
          .filter(
            (v) => g.end - g.x(v) > 52 && (v === 1 || g.x(v) - g.x(1) > 84),
          )
          .map((v) => (
            <span
              key={v}
              className="hm-x"
              style={{ left: g.x(v) }}
              data-first={v === 1 || undefined}
            >
              {v === 1 ? f.date(1) : v}
            </span>
          ))}
        <span className="hm-x" data-now style={{ left: g.end }}>
          {t.today}
        </span>
        {g.was && f.prev && !wide ? (
          <span
            className="hm-was-name"
            style={{ left: g.x(g.n * 0.62), top: g.low(g.x(g.n * 0.62)) }}
          >
            {f.before}
          </span>
        ) : null}
        {g.level && g.was && wide ? (
          <span className="hm-total" style={{ top: g.y(g.level) + 12 }}>
            {t.total(f.before)}
            <b dir="ltr">{whole(g.level)}</b>
          </span>
        ) : null}
        <i className="hm-hair" aria-hidden />
        <i className="hm-halo" aria-hidden />
        <i className="hm-dot" aria-hidden>
          {/* Money that joined from here lights the end of the line once. */}
          {joined ? <i key={joined} /> : null}
        </i>
        <div
          className="hm-tag"
          style={{ width: wide ? tw : W, ...tag }}
          aria-hidden
        >
          {/* A phone's card is as high as the sum it covers, so there one line says both. */}
          {here && !wide ? (
            <em>{t.crossedShort(at, f.before)}</em>
          ) : (
            <small>{t.readTo(at)}</small>
          )}
          <span>
            <i data-now />
            {f.month}
            <b dir="ltr">{money(String(total[at]!))}</b>
          </span>
          {same !== null ? (
            <span>
              <i />
              {f.before}
              <b dir="ltr">{money(String(same))}</b>
            </span>
          ) : null}
          {here && wide ? <em>{crossed}</em> : null}
        </div>
      </div>
      {g.cross && g.level && g.c ? (
        <span
          className="hm-flag"
          data-up={done || undefined}
          data-note={note || undefined}
          /* Said in words where they fit before the line, behind a small mark where they don't. */
          data-said={said || undefined}
          data-away={reading || undefined}
          style={{ left: g.x(g.c), top: g.y(total[g.c]!) }}
        >
          {said ? null : (
            <button
              type="button"
              aria-label={crossed}
              aria-expanded={note}
              onPointerEnter={(e) => e.pointerType === 'mouse' && setNote(true)}
              onPointerLeave={(e) =>
                e.pointerType === 'mouse' && setNote(false)
              }
              onFocus={() => setNote(true)}
              onBlur={() => setNote(false)}
              onClick={() => setNote(true)}
            >
              <Flag size={12} strokeWidth={2.8} aria-hidden />
            </button>
          )}
          <span>{said && !wide ? t.crossedShort(g.c, f.before) : crossed}</span>
        </span>
      ) : null}
    </div>
  );
}
