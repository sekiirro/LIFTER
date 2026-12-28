'use client';

/**
 * What happened to someone, drawn. One horizon runs through the card and the events stand on it in the order they really
 * happened, a tick for every day between them when the days are few. The words are there at once; only the drawing takes its time.
 */
import { useReducedMotion } from 'motion/react';
import Link from 'next/link';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type ReactNode,
} from 'react';
import type { Detail } from '../../../lib/platform-owner/registration-approvals';
import {
  amount,
  daysText,
  fullDay,
  say,
  signupIso,
  todayIso,
  useWords,
} from './parts';

type Scene = 'joined' | 'paid' | 'agreed' | 'refused' | 'plans' | 'later';
type Stop = {
  key: string;
  scene: Scene;
  /** Only a day the record really holds. */
  day: string | null;
  done: boolean;
  late?: boolean;
  minor?: string;
  label: string;
  value: string;
  extra?: ReactNode;
};
const DAY = 86_400_000;
const between = (a: string, b: string) =>
  Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/** The events of a decided registration, in the order the dates give. What has no date in the record gets none. */
function useStops(
  detail: Detail,
  payments: ReactNode,
  more: (n: number) => ReactNode,
): Stop[] {
  const { t, locale } = useWords();
  const day = (iso: string) => fullDay(iso, locale);
  const joined: Stop = {
    key: 'joined',
    scene: 'joined',
    day: signupIso(detail.signup),
    done: true,
    label: t.factSigned,
    value: day(signupIso(detail.signup)),
  };
  if (detail.tab === 'rejected')
    return [
      joined,
      {
        key: 'refused',
        scene: 'refused',
        day: detail.decided,
        done: true,
        label: t.jTurned,
        value: t.rejectedSub,
      },
    ];
  const first: Stop | null = detail.receipt
    ? {
        key: 'paid',
        scene: 'paid',
        day: detail.receipt,
        done: true,
        minor: detail.parts[0]!.minor,
        label: t.factGot,
        value: day(detail.receipt),
        extra: payments,
      }
    : detail.subscription
      ? {
          /* It was recorded and taken back since. The payments page has the whole of it. */
          key: 'paid',
          scene: 'later',
          day: null,
          done: false,
          minor: detail.parts[0]!.minor,
          label: t.firstPay,
          value: t.neverRecorded,
          extra: payments,
        }
      : null;
  /* Money can come before someone signs up. Then it stands first. */
  const known = [joined, ...(first ? [first] : [])];
  if (known.every((s) => s.day))
    known.sort((a, b) => a.day!.localeCompare(b.day!));
  const { started } = detail;
  const plans: Stop = {
    key: 'plans',
    scene: 'plans',
    day: started?.on ?? null,
    done: !!started,
    label: !started
      ? t.jPlans
      : started.by === 'plans'
        ? t.factPlans
        : t.jStarted,
    value: started ? day(started.on) : t.jPlansWait,
  };
  const today = todayIso();
  const later = detail.parts.slice(1).map((p): Stop => {
    const due = detail.dues?.find((d) => d.seq === p.seq);
    const at = due ? (due.paid ? (due.collected ?? due.due) : due.due) : null;
    const late = !!at && !due!.paid && at < today;
    return {
      key: `p${p.seq}`,
      scene: 'later',
      day: at,
      done: !!due?.paid,
      late,
      minor: p.minor,
      label: due?.paid
        ? t.factGot
        : late
          ? t.jLate
          : say(t.payN, { i: String(p.seq), n: String(detail.parts.length) }),
      value: at
        ? due!.paid
          ? day(at)
          : say(late ? t.wasDue : t.dueOn, { day: fullDay(at, locale, false) })
        : p.offset === null
          ? t.noDay
          : p.offset
            ? say(t.afterPlans, { n: daysText(p.offset, locale) })
            : t.sameDay,
    };
  });
  /* A long plan shows the payment that matters now. The rest is one press away. */
  const open = later.find((p) => !p.done);
  const shown = later.length > 2 ? [open ?? later.at(-1)!] : later;
  if (later.length > shown.length)
    shown[0] = { ...shown[0]!, extra: more(later.length - shown.length) };
  const after = [plans, ...shown];
  if (after.every((s) => s.day))
    after.sort((a, b) => a.day!.localeCompare(b.day!));
  return [
    ...known,
    {
      key: 'agreed',
      scene: 'agreed',
      day: detail.decided,
      done: true,
      label: t.pastDone,
      value: detail.decided ? day(detail.decided) : t.jAgreed,
    },
    ...after,
  ];
}

/** Drawn in full the first time you open someone, and in half the time after that. */
const seen = new Set<string>();

export function Journey({
  detail,
  name,
  paymentsHref,
  more,
  end,
}: {
  detail: Detail;
  name: string;
  paymentsHref: string;
  more: (n: number) => ReactNode;
  end?: ReactNode;
}) {
  const { t, locale } = useWords();
  const root = useRef<HTMLDivElement>(null);
  const glow = useRef<HTMLSpanElement>(null);
  const still = !!useReducedMotion();
  const quick = useMemo(() => seen.has(detail.id), [detail.id]);
  useEffect(() => {
    const id = setTimeout(() => seen.add(detail.id), 700);
    return () => clearTimeout(id);
  }, [detail.id]);
  const stops = useStops(
    detail,
    <Link href={paymentsHref}>{t.openPayments}</Link>,
    more,
  );
  const today = todayIso();
  const last = stops.findLastIndex((s) => s.done);
  /* The light stands where the story has got to. */
  useLayoutEffect(() => {
    const el = root.current!;
    const spot = (x: Element | null) => {
      const a = el.getBoundingClientRect();
      const b = x!.getBoundingClientRect();
      return `translate(${b.left + b.width / 2 - a.left}px, ${b.top + b.height / 2 - a.top}px)`;
    };
    const put = () => {
      const now = el.querySelector('[data-here]');
      if (now && glow.current) glow.current.style.transform = spot(now);
    };
    put();
    /* It walks along while the line is drawn. */
    if (!still && glow.current)
      glow.current.animate(
        {
          transform: [
            spot(el.querySelector('.jr-art')),
            glow.current.style.transform,
          ],
        },
        {
          duration: (400 + 95 * last) * (quick ? 0.5 : 1),
          easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
        },
      );
    const seenBox = new ResizeObserver(put);
    seenBox.observe(el);
    return () => seenBox.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each story
  }, [detail]);
  return (
    <div
      ref={root}
      className="jr"
      data-late
      data-fold
      data-many={stops.length > 4 || undefined}
      style={{ '--k': quick ? 0.5 : 1 } as CSSProperties}
    >
      <span className="jr-amb" aria-hidden>
        <span ref={glow} className="ar-glow" />
      </span>
      <ol aria-label={t.jTitle}>
        {stops.map((s, i) => {
          const next = stops[i + 1];
          const days = s.day && next?.day ? between(s.day, next.day) : null;
          /* How far today is on the way to something that has not happened. */
          const part = !next
            ? 0
            : next.done
              ? 1
              : !s.done
                ? 0
                : next.late
                  ? 1
                  : s.day && next.day
                    ? Math.min(
                        0.86,
                        Math.max(0.14, between(s.day, today) / (days || 1)),
                      )
                    : 0.42;
          const here = i === last && !!next && !next.late;
          return (
            <li
              key={s.key}
              data-scene={s.scene}
              data-done={s.done || undefined}
              data-late={undefined}
              data-overdue={s.late || undefined}
              style={{ '--i': i } as CSSProperties}
            >
              <span
                className="jr-art"
                data-here={(i === last && !here) || undefined}
              >
                <Art
                  scene={s.scene}
                  ghost={!s.done && !s.late}
                  letter={[...name.trim()][0] ?? ''}
                  minor={s.minor}
                  currency={detail.currency}
                />
              </span>
              <span className="jr-text">
                <span>
                  {s.label}
                  {s.minor ? (
                    <span className="sr-only">
                      {' '}
                      {amount(s.minor, detail.currency).whole}
                      {amount(s.minor, detail.currency).cents} {detail.currency}
                    </span>
                  ) : null}
                </span>
                <b>{s.value}</b>
                {s.extra}
              </span>
              {next || end ? (
                <span
                  className="jr-way"
                  aria-hidden={!here || undefined}
                  style={{ '--part': next ? part : 0 } as CSSProperties}
                >
                  <i />
                  {/* One tick is one day. Past two weeks they would only be a pattern, so the number speaks alone. */}
                  {days && days <= 14 && next!.done ? (
                    <span className="jr-ticks">
                      {Array.from({ length: days }, (_, n) => (
                        <i
                          key={n}
                          style={
                            {
                              '--at': (n + 1) / (days + 1),
                            } as CSSProperties
                          }
                        />
                      ))}
                    </span>
                  ) : null}
                  {days !== null && days > 0 && next!.done ? (
                    <small>{daysText(days, locale)}</small>
                  ) : null}
                  {here ? (
                    <span className="jr-now" data-here>
                      <span>{t.today}</span>
                    </span>
                  ) : null}
                </span>
              ) : s.done ? (
                <span className="jr-way jr-on" aria-hidden>
                  <i />
                </span>
              ) : null}
            </li>
          );
        })}
        {end ? <li className="jr-end">{end}</li> : null}
      </ol>
    </div>
  );
}

/* ------------------------------------------------------------ drawing */

/** A stamp's edge: small scallops all the way round. */
export const SEAL = (() => {
  const n = 14;
  const at = (r: number, i: number) => {
    const a = (i / (n * 2)) * Math.PI * 2;
    return `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
  };
  let d = `M${at(15.4, 0)}`;
  for (let i = 0; i < n; i++)
    d += `Q${at(19.6, i * 2 + 1)} ${at(15.4, i * 2 + 2)}`;
  return `${d}Z`;
})();

type Mark = {
  d: string;
  /** Order inside its own scene. */
  g: number;
  /** `w` hides what is behind, `t` carries the workspace's colour, `f` is a finer line. */
  k?: 'w' | 't' | 'f' | 'dots';
};
const box = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;
const ring = (x: number, y: number, r: number) =>
  `M${x} ${y - r}a${r} ${r} 0 1 1 0 ${2 * r}a${r} ${r} 0 1 1 0 ${-2 * r}`;

function Lines({
  list,
  ghost,
  dots,
}: {
  list: Mark[];
  ghost: boolean;
  dots: string;
}) {
  return list.map((m, i) => {
    const style = { '--g': m.g } as CSSProperties;
    if (m.k === 'w' || m.k === 't')
      return <path key={i} className={`jr-${m.k}`} d={m.d} style={style} />;
    if (m.k === 'dots')
      return ghost ? null : (
        <path
          key={i}
          className="jr-dots"
          d={m.d}
          fill={`url(#${dots})`}
          style={style}
        />
      );
    return (
      <path
        key={i}
        className={m.k === 'f' ? 'jr-l jr-f' : 'jr-l'}
        d={m.d}
        pathLength={1}
        style={style}
      />
    );
  });
}

/** Everything leans the same way, like papers laid out on one table. */
const LEAN = 'skewY(-7)';

function Art({
  scene,
  ghost,
  letter,
  minor,
  currency,
}: {
  scene: Scene;
  ghost: boolean;
  letter: string;
  minor?: string;
  currency: string;
}) {
  const id = useId();
  const dots = `${id}d`;
  const cut = `${id}c`;
  const defs = (
    <defs>
      <pattern id={dots} width="3.6" height="3.6" patternUnits="userSpaceOnUse">
        <circle cx="1.8" cy="1.8" r="0.65" fill="currentColor" />
      </pattern>
    </defs>
  );
  const lines = (list: Mark[]) => (
    <Lines list={list} ghost={ghost} dots={dots} />
  );

  if (scene === 'paid' || scene === 'later') {
    const a = amount(minor!, currency);
    const text = `${a.whole}${a.cents}`;
    /* The note is as wide as what is written on it. */
    const w = Math.max(
      78,
      Math.round(text.length * 9 + currency.length * 8 + 30),
    );
    const big = scene === 'paid';
    const W = w + (big ? 26 : 12);
    return (
      <svg
        viewBox={`0 0 ${W} 84`}
        width={W}
        height="84"
        data-ghost={ghost || undefined}
      >
        {defs}
        <g transform={`translate(${big ? 4 : 3} ${big ? 34 : 31}) ${LEAN}`}>
          {big
            ? lines([
                { d: box(13, -9, w - 4, 40, 7), g: 0, k: 'w' },
                { d: box(13, -9, w - 4, 40, 7), g: 0, k: 'dots' },
                { d: box(13, -9, w - 4, 40, 7), g: 0 },
              ])
            : null}
          <g className="jr-note">
            {lines([
              { d: box(0, 0, w, 42, 7), g: 2, k: 'w' },
              { d: box(0, 0, w, 42, 7), g: 2, k: 't' },
              { d: box(0, 0, w, 42, 7), g: 2 },
              {
                d: `M10 5h${w - 20}a5 5 0 0 0 5 5v22a5 5 0 0 0-5 5h${-(w - 20)}a5 5 0 0 0-5-5v-22a5 5 0 0 0 5-5z`,
                g: 4,
                k: 'f',
              },
            ])}
            <text
              x={w / 2}
              y="26"
              textAnchor="middle"
              direction="ltr"
              style={{ '--g': 6 } as CSSProperties}
            >
              {text}
              <tspan dx="3">{currency}</tspan>
            </text>
          </g>
        </g>
        {big ? (
          <g transform={`translate(${W - 26} 62)`}>
            {lines([
              {
                d: 'M2 9v5a11 4.4 0 0 0 22 0v-5a11 4.4 0 0 0-22 0z',
                g: 6,
                k: 'w',
              },
              { d: 'M2 9v5a11 4.4 0 0 0 22 0v-5', g: 6 },
              {
                d: 'M2 4v5a11 4.4 0 0 0 22 0v-5a11 4.4 0 0 0-22 0z',
                g: 7,
                k: 'w',
              },
              { d: 'M2 4v5a11 4.4 0 0 0 22 0v-5', g: 7 },
              { d: 'M2 4a11 4.4 0 1 0 22 0a11 4.4 0 1 0-22 0', g: 8, k: 't' },
              { d: 'M2 4a11 4.4 0 1 0 22 0a11 4.4 0 1 0-22 0', g: 8 },
            ])}
          </g>
        ) : null}
      </svg>
    );
  }
  if (scene === 'joined')
    return (
      <svg viewBox="0 0 104 84" width="104" height="84">
        {defs}
        <g transform={`translate(46 17) ${LEAN}`}>
          {lines([
            { d: box(0, 0, 50, 54, 7), g: 0, k: 'w' },
            { d: box(0, 0, 50, 13, 6), g: 0, k: 'dots' },
            { d: box(0, 0, 50, 54, 7), g: 0 },
            { d: 'M0 13h50', g: 1, k: 'f' },
            { d: 'M23 24h18M23 32h20M23 40h13', g: 2, k: 'f' },
          ])}
        </g>
        <g transform={`translate(8 12) ${LEAN}`}>
          {lines([
            { d: box(0, 0, 44, 66, 9), g: 3, k: 'w' },
            { d: box(0, 0, 44, 66, 9), g: 3 },
            { d: 'M17 5.5h10', g: 4, k: 'f' },
            { d: ring(22, 21, 9), g: 5, k: 't' },
            { d: ring(22, 21, 9), g: 5 },
            { d: 'M9 38h26M9 45h18', g: 6, k: 'f' },
            { d: box(9, 51, 26, 8, 4), g: 7, k: 't' },
            { d: box(9, 51, 26, 8, 4), g: 7 },
          ])}
          <text
            className="jr-letter"
            x="22"
            y="25.4"
            textAnchor="middle"
            style={{ '--g': 6 } as CSSProperties}
          >
            {letter}
          </text>
        </g>
      </svg>
    );
  if (scene === 'agreed' || scene === 'refused') {
    const no = scene === 'refused';
    return (
      <svg
        viewBox="0 0 104 84"
        width="104"
        height="84"
        data-no={no || undefined}
      >
        {defs}
        <g transform={`translate(10 14) ${LEAN}`}>
          {lines([
            {
              d: 'M7 0h40l13 13v44a7 7 0 0 1-7 7h-46a7 7 0 0 1-7-7v-50a7 7 0 0 1 7-7z',
              g: 0,
              k: 'w',
            },
            {
              d: 'M7 0h40l13 13v44a7 7 0 0 1-7 7h-46a7 7 0 0 1-7-7v-50a7 7 0 0 1 7-7z',
              g: 0,
            },
            { d: 'M47 0v8a5 5 0 0 0 5 5h8', g: 1, k: 'f' },
            { d: 'M10 16h26M10 24h38M10 32h33', g: 2, k: 'f' },
            { d: 'M10 50c4-9 7-9 7-3s4 4 7 0 4 2 8 1', g: 4 },
          ])}
        </g>
        <g className="jr-seal" transform="translate(76 52)">
          <g>
            <path
              className="jr-w"
              d={SEAL}
              style={{ '--g': 6 } as CSSProperties}
            />
            <path
              className="jr-t"
              d={SEAL}
              style={{ '--g': 6 } as CSSProperties}
            />
            <path
              className="jr-l"
              d={SEAL}
              pathLength={1}
              style={{ '--g': 6 } as CSSProperties}
            />
            <path
              className="jr-l jr-mark"
              d={no ? 'M-5-5l10 10M5-5l-10 10' : 'M-6.5 .6l4.4 4.4 8.6-9.6'}
              pathLength={1}
              style={{ '--g': 9 } as CSSProperties}
            />
          </g>
        </g>
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 108 84"
      width="108"
      height="84"
      data-ghost={ghost || undefined}
    >
      {defs}
      {ghost ? (
        /* Nothing is filled in yet, so what stands in front is cut out of the board instead of painted over it. */
        <mask
          id={cut}
          maskUnits="userSpaceOnUse"
          x="0"
          y="0"
          width="108"
          height="84"
        >
          <path d="M0 0h108v84h-108z" fill="#fff" stroke="none" />
          <path
            d={[
              box(8, 3, 6.5, 21, 2.6),
              box(1.6, 7, 6.4, 13, 2.4),
              'M12 11h28v5h-28z',
            ].join('')}
            transform={`translate(50 56) ${LEAN}`}
            fill="#000"
            stroke="#000"
            strokeWidth="4.5"
          />
        </mask>
      ) : null}
      <g mask={ghost ? `url(#${cut})` : undefined}>
        <g transform={`translate(8 15) ${LEAN}`}>
          {lines([
            { d: box(0, 0, 56, 62, 7), g: 0, k: 'w' },
            /* The clip sits in a gap of its own when there is no paper to cover the line behind it. */
            {
              d: ghost
                ? 'M39.5 0h9.5a7 7 0 0 1 7 7v48a7 7 0 0 1-7 7h-42a7 7 0 0 1-7-7v-48a7 7 0 0 1 7-7h9.5'
                : box(0, 0, 56, 62, 7),
              g: 0,
            },
            { d: box(18, -5, 20, 9, 4), g: 1, k: 'w' },
            { d: box(18, -5, 20, 9, 4), g: 1 },
            ...[14, 27, 40].flatMap((y, i): Mark[] => [
              { d: box(9, y, 8, 8, 2.5), g: 2 + i, k: 'f' },
              /* Ticked once it is delivered. */
              ...(ghost ? [] : [{ d: `M10.8 ${y + 4.2}l2 2 3-3.6`, g: 6 + i }]),
              {
                d: `M23 ${y + 2.4}h${22 - i * 3}M23 ${y + 7}h${13 + i * 2}`,
                g: 3 + i,
                k: 'f',
              },
            ]),
          ])}
        </g>
      </g>
      <g transform={`translate(50 56) ${LEAN}`}>
        {lines([
          { d: 'M12 11h28v5h-28z', g: 6, k: 'w' },
          { d: 'M14 11h24M14 16h24', g: 6 },
          { d: box(8, 3, 6.5, 21, 2.6), g: 7, k: 'w' },
          { d: box(8, 3, 6.5, 21, 2.6), g: 7, k: 't' },
          { d: box(8, 3, 6.5, 21, 2.6), g: 7 },
          { d: box(1.6, 7, 6.4, 13, 2.4), g: 8, k: 'w' },
          { d: box(1.6, 7, 6.4, 13, 2.4), g: 8 },
          { d: box(37.5, 3, 6.5, 21, 2.6), g: 7, k: 'w' },
          { d: box(37.5, 3, 6.5, 21, 2.6), g: 7, k: 't' },
          { d: box(37.5, 3, 6.5, 21, 2.6), g: 7 },
          { d: box(44, 7, 6.4, 13, 2.4), g: 8, k: 'w' },
          { d: box(44, 7, 6.4, 13, 2.4), g: 8 },
        ])}
      </g>
    </svg>
  );
}
