'use client';
import { X } from 'lucide-react';
import {
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { Go } from './bits';
import { useLines } from './lines';
import {
  cairo,
  dayIn,
  daysIn,
  halves,
  linked,
  signed,
  type LinesPort,
  type MonthPoints,
} from './model';
import { Num, Story, useLang } from './parts';
import { brief, day, monthName, story } from './words';

const W = 1000,
  H = 300;
type Step = { d: number; n: number; from: number; to: number };

/** The balance as it stood: level between events, one soft step inside the day something was posted. Every month is
 *  drawn with the same 31 pieces, so one month can turn into another. */
function path(m: MonthPoints, days: number, until: number) {
  const net = new Map(m.days.map((d) => [d.d, d]));
  const all: Step[] = [];
  let run = 0;
  for (let d = 1; d <= days; d++) {
    const x = net.get(d);
    const from = run;
    run += x?.net ?? 0;
    all.push({ d, n: x?.n ?? 0, from, to: run });
  }
  const lo = Math.min(0, ...all.map((s) => s.to)),
    hi = Math.max(2, ...all.map((s) => s.to)),
    pad = (hi - lo) * 0.07;
  const Y = (v: number) => +(H - ((v - lo) / (hi + pad - lo)) * H).toFixed(2),
    X = (d: number) => +((Math.min(d, until) / days) * W).toFixed(2);
  let line = `M0 ${Y(0)}`;
  let falls = '';
  for (let d = 1; d <= 31; d++) {
    const s = all[Math.min(d, until) - 1]!;
    const over = d > until;
    const a = X(d - 1),
      b = X(d),
      c = (a + b) / 2,
      from = over ? s.to : s.from;
    const piece = `C${c} ${Y(from)} ${c} ${Y(s.to)} ${b} ${Y(s.to)}`;
    line += piece;
    if (!over && s.to < s.from) falls += `M${a} ${Y(s.from)}${piece}`;
  }
  const end = X(until);
  return {
    line,
    area: `${line}L${end} ${H}L0 ${H}Z`,
    falls,
    all,
    steps: all.filter((s) => s.n),
    Y,
    X,
    end,
    net: run,
  };
}
/** Browsers that can, turn one drawing into the next; the others show it at once. */
const shape = (d: string) => ({ d: `path("${d}")` }) as CSSProperties;

/** One day: what was posted, each on its own, and the balance it left. */
function Reader({
  m,
  s: step,
  pinned,
  port,
  close,
  go,
}: {
  m: MonthPoints;
  s: Step;
  pinned: boolean;
  port: LinesPort;
  close: () => void;
  go: (d: number) => void;
}) {
  const { l, t } = useLang();
  /* Under the hand only what is already here is shown; a day that is held open may ask for the rest. */
  const got = useLines(m, { day: step.d }, step.n, port, pinned && !!step.n);
  const es = got.lines;
  const kin = pinned ? es.flatMap((e) => linked(m.events, e)) : [];
  const pals = [...new Set(kin.map((e) => dayIn(e, m.month)))].filter(
    (d) => d !== step.d,
  );
  const away =
    pinned &&
    es.some(
      (e) =>
        e.of &&
        !m.events.some((x) => x.id === e.of) &&
        !linked(m.events, e).length,
    );
  const edge = es.find((e) => cairo(e.at).month !== m.month);
  return (
    <>
      <header>
        <time>
          {step.d} {monthName(m.month, l)}
        </time>
        <span>
          {step.n ? t('الرصيد بعدها', 'Balance after') : t('الرصيد', 'Balance')}{' '}
          <b>
            <Num>{signed(step.to)}</Num>
          </b>
        </span>
        {pinned ? (
          <button
            type="button"
            className="fin-x"
            aria-label={t('اقفل التفاصيل', 'Close the detail')}
            onClick={close}
          >
            <X aria-hidden />
          </button>
        ) : null}
      </header>
      {!step.n ? (
        <p>{t('مفيش حركة في اليوم ده', 'Nothing was posted this day')}</p>
      ) : es.length ? (
        <ul>
          {es.toReversed().map((e) => {
            const g = m.gyms.find((x) => x.ws === e.ws);
            return (
              <li key={e.id} data-off={halves(e.points) < 0 || undefined}>
                <b>
                  <Num>{signed(halves(e.points))}</Num>
                </b>
                <span>
                  <strong>{pinned ? <Story e={e} /> : brief(e, l)}</strong>
                  <small>
                    {pinned && !g?.left && story(e, l).why ? (
                      <span>{story(e, l).why}</span>
                    ) : null}
                    {g ? <bdi>{g.name}</bdi> : null}
                  </small>
                </span>
              </li>
            );
          })}
        </ul>
      ) : got.failed ? (
        <p>
          <button type="button" className="fin-text" onClick={got.more}>
            {t(
              'مقدرناش نجيب حركات اليوم. جرّب تاني',
              'This day could not be loaded. Try again',
            )}
          </button>
        </p>
      ) : (
        <p>
          <Num>{step.n}</Num>{' '}
          {pinned
            ? t('حركة، بنجيبهم', 'entries, loading')
            : t(
                'حركة في اليوم ده، اضغط تشوفهم',
                'entries this day, press to see them',
              )}
        </p>
      )}
      {edge ? (
        <p>
          {t(
            `اتسجّلت يوم ${day(edge.at, l)} ومحسوبة على ${monthName(m.month, l)}`,
            `Posted on ${day(edge.at, l)}, counted in ${monthName(m.month, l)}`,
          )}
        </p>
      ) : null}
      {pals.length || away ? (
        <footer>
          {pals.map((d) => (
            <button
              type="button"
              className="fin-text"
              key={d}
              onClick={() => go(d)}
            >
              <Go back={d < step.d}>
                {t(`مربوطة بيوم ${d}`, `Goes with day ${d}`)}
              </Go>
            </button>
          ))}
          {away ? (
            <span>
              {t(
                'مربوطة بحركة مش في الشهر ده',
                'Goes with an entry outside this month',
              )}
            </span>
          ) : null}
        </footer>
      ) : null}
    </>
  );
}

export function Balance({
  m,
  now,
  pin,
  setPin,
  port,
}: {
  m: MonthPoints;
  now: string;
  pin: number | null;
  setPin: (d: number | null) => void;
  port: LinesPort;
}) {
  const { l, t } = useLang();
  const id = useId().replace(/\W/g, '');
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ was: number | null; moved: boolean; x: number } | null>(
    null,
  );
  const [over, setOver] = useState<number | null>(null);
  const [wide, setWide] = useState(900);
  const days = daysIn(m.month),
    today = cairo(now),
    until = today.month === m.month ? today.day : days;
  const p = useMemo(() => path(m, days, until), [m, days, until]);
  const at = Math.min(over ?? pin ?? 0, until);
  const step = at ? p.all[at - 1] : undefined;
  const pinned = pin !== null && over === null;
  const dayAt = (e: { clientX: number }) => {
    const r = box.current!.getBoundingClientRect();
    if (Math.abs(r.width - wide) > 1) setWide(r.width);
    return Math.max(
      1,
      Math.min(until, Math.ceil(((e.clientX - r.left) / r.width) * days)),
    );
  };
  /* A finger is wider than a day: it takes the nearest posting beside it. */
  const near = (d: number) =>
    p.steps.find((s) => s.d === d)?.d ??
    p.steps.find((s) => s.d === d - 1)?.d ??
    p.steps.find((s) => s.d === d + 1)?.d ??
    d;
  const walk = (e: KeyboardEvent) => {
    const from = pin ?? 0;
    const to =
      e.key === 'ArrowRight'
        ? (p.steps.find((s) => s.d > from) ?? p.steps.at(-1))
        : e.key === 'ArrowLeft'
          ? (p.steps.findLast((s) => (from ? s.d < from : true)) ?? p.steps[0])
          : e.key === 'Home'
            ? p.steps[0]
            : e.key === 'End'
              ? p.steps.at(-1)
              : null;
    if (to) {
      setOver(null);
      setPin(to.d);
    } else if (e.key === 'Escape' && at) {
      setPin(null);
      setOver(null);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') return;
    drag.current = { was: pin, moved: false, x: e.clientX };
    setOver(near(dayAt(e)));
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') return setOver(dayAt(e));
    const g = drag.current;
    if (!g) return;
    if (Math.abs(e.clientX - g.x) > 6 && !g.moved) {
      g.moved = true;
      box.current!.setPointerCapture(e.pointerId);
    }
    if (g.moved) setOver(dayAt(e));
  };
  const up = (e: PointerEvent) => {
    const g = drag.current;
    drag.current = null;
    if (e.pointerType === 'mouse' || !g) return;
    const d = g.moved ? dayAt(e) : near(dayAt(e));
    setOver(null);
    setPin(!g.moved && g.was === d ? null : d);
  };
  const x = step ? (p.X(step.d) / W) * 100 : 0,
    y = step ? (p.Y(step.to) / H) * 100 : 0;
  /* The reader stands clear of the line: beside the cursor, above the highest point it passes over. */
  const before = x > 46,
    reach = ((336 + 24) / wide) * days,
    seen = step
      ? p.all.filter((s) =>
          s.d > until
            ? false
            : before
              ? s.d <= step.d && s.d >= step.d - reach
              : s.d >= step.d && s.d <= step.d + reach,
        )
      : [];
  const top = Math.max(
    0,
    ...seen.flatMap((s) =>
      s.d === step?.d && before ? [s.from] : [s.from, s.to],
    ),
  );
  /* Near the top of the month there is no room above without covering the net: it lies under the line instead. */
  const under = step ? 1 - p.Y(top) / H > 0.6 : false;
  return (
    <div className="fin-balance" dir="ltr">
      <div
        ref={box}
        className="fin-plot"
        data-key="plot"
        tabIndex={0}
        role="slider"
        aria-label={t('رصيد النقط بالأيام', 'Points balance by day')}
        aria-valuemin={1}
        aria-valuemax={days}
        aria-valuenow={at || until}
        aria-valuetext={
          step
            ? `${step.d} ${monthName(m.month, l)}: ${signed(step.to - step.from)}${l === 'ar' ? '، الرصيد ' : ', balance '}${signed(step.to)}`
            : `${until} ${monthName(m.month, l)}: ${signed(p.net)}`
        }
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => {
          drag.current = null;
          setOver(null);
        }}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setOver(null)}
        onClick={(e) => {
          if (
            (e.nativeEvent as unknown as PointerEvent).pointerType !== 'mouse'
          )
            return;
          const d = dayAt(e);
          setPin(pin === d ? null : d);
          setOver(null);
        }}
        onKeyDown={walk}
      >
        <i className="fin-level" style={{ top: `${(p.Y(0) / H) * 100}%` }} />
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0"
                stopColor="var(--fin-lit)"
                stopOpacity="var(--fill-top)"
              />
              <stop
                offset="0.45"
                stopColor="var(--fin-mid)"
                stopOpacity="var(--fill-mid)"
              />
              <stop offset="1" stopColor="var(--fin-mid)" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`${id}e`} x1="0" x2="1">
              <stop offset="0" stopColor="#fff" stopOpacity="0.5" />
              <stop offset="0.5" stopColor="#fff" stopOpacity="0.8" />
              <stop offset="0.93" stopColor="#fff" />
              <stop offset="1" stopColor="#fff" stopOpacity="0.25" />
            </linearGradient>
            <linearGradient
              id={`${id}l`}
              gradientUnits="userSpaceOnUse"
              x1="0"
              x2={W}
            >
              <stop offset="0" stopColor="var(--fin-mid)" />
              <stop offset="1" stopColor="var(--fin-lit)" />
            </linearGradient>
            <mask
              id={`${id}m`}
              maskUnits="userSpaceOnUse"
              x="0"
              y="0"
              width={W}
              height={H}
            >
              <rect width={W} height={H} fill={`url(#${id}e)`} />
            </mask>
          </defs>
          <path
            className="fin-area"
            d={p.area}
            style={shape(p.area)}
            fill={`url(#${id}f)`}
            mask={`url(#${id}m)`}
          />
          <path d={p.line} style={shape(p.line)} className="fin-halo" />
          <path
            d={p.line}
            style={shape(p.line)}
            className="fin-line"
            stroke={`url(#${id}l)`}
          />
          {p.falls ? (
            <path key={m.month} d={p.falls} className="fin-fall" />
          ) : null}
        </svg>
        <i
          className="fin-cursor"
          data-off={!step || undefined}
          style={{ left: `${step ? x : (p.end / W) * 100}%` }}
        />
        <i
          className="fin-dot"
          data-end={!step || undefined}
          data-off={(step && step.to < step.from) || undefined}
          style={{
            left: `${step ? x : (p.end / W) * 100}%`,
            top: `${step ? y : (p.Y(p.net) / H) * 100}%`,
          }}
        />
      </div>
      <ol className="fin-axis" aria-hidden>
        {[1, 8, 15, 22, days].map((d) => (
          <li key={d} style={{ left: `${((d - 0.5) / days) * 100}%` }}>
            {d}
          </li>
        ))}
      </ol>
      {step ? (
        <aside
          className="fin-reader"
          data-pinned={pinned || undefined}
          data-side={before ? 'before' : 'after'}
          data-under={under || undefined}
          style={{ '--x': x / 100, '--top': 1 - p.Y(top) / H } as CSSProperties}
          dir="ltr"
          aria-live={pinned ? 'polite' : 'off'}
        >
          <div key={step.d} dir={l === 'ar' ? 'rtl' : 'ltr'}>
            <Reader
              m={m}
              s={step}
              pinned={pinned}
              port={port}
              close={() => {
                setPin(null);
                box.current?.focus({ preventScroll: true });
              }}
              go={setPin}
            />
          </div>
        </aside>
      ) : null}
    </div>
  );
}
