'use client';

/**
 * The year itself, and its history. They share one time axis, so they are one thing seen two ways: asked for its
 * changes, the picture draws together into a strip and the record opens underneath it, month for month. The strip then
 * is the way through the record. Closing it lets the year stand up again.
 */
import {
  ChartNoAxesColumn,
  ChevronLeft,
  ChevronRight,
  HandCoins,
  UserPlus,
} from 'lucide-react';
import {
  animate,
  AnimatePresence,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
  type MotionValue,
} from 'motion/react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useCompactViewport } from '../../shell/wo/hooks';
import { brief, day, egp, monthName, monthShort, num } from './copy';
import { History, type Jump } from './History';
import { more } from './more';
import { travel, unfold } from './move';
import { Apart, ChangeIcon, changeText, isNew } from './parts';
import type {
  Change,
  Month,
} from '../../../lib/platform-owner/workspace-studio-model';
import { useStudio, useWidth } from './store';
import { Roll } from './ui';
import { plusEgp } from './words';
import { drawn, shape, spot } from './year-shape';

export function TheYear() {
  const { model, t, w, locale } = useStudio();
  const m = more(locale);
  const phone = useCompactViewport();
  const [month, setMonth] = useState(11);
  const [over, setOver] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [jump, setJump] = useState<Jump>({ n: 0, month: 11 });
  const card = useRef<HTMLElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const changes = useMemo(() => {
    const by: Change[][] = Array.from({ length: 12 }, () => []);
    const at = new Map(model.months.map((x, i) => [x.key, i]));
    for (const c of model.changes) by[at.get(spot(c.at).key) ?? -1]?.push(c);
    return by;
  }, [model.changes, model.months]);
  const first = Math.max(
    0,
    model.months.findIndex((x) => x.joined !== null),
  );
  const at = over ?? month;
  /* Which way time went, so the month's name comes from that side. */
  const [seen, setSeen] = useState({ at, on: true });
  if (seen.at !== at) setSeen({ at, on: at > seen.at });

  const pick = (i: number) => {
    const to = Math.max(first, Math.min(11, i));
    setMonth(to);
    setJump((j) => ({ n: j.n + 1, month: to }));
  };
  /* Said aloud only when an arrow button was pressed; the picture itself is a slider and speaks for itself. */
  const [told, setTold] = useState('');
  const step = (i: number) => {
    pick(i);
    const v = model.months[i]!;
    setTold(
      `${monthName(v.key, locale)}: ${num(v.joined ?? 0)} ${t.year.joined}, ${egp(v.egp ?? 0)} ${w.year.money}`,
    );
  };
  const show = (c?: Change) => {
    setOpen(true);
    setOver(null);
    const i = c
      ? model.months.findIndex((x) => x.key === spot(c.at).key)
      : month;
    const to = i < 0 ? null : i;
    if (to !== null) setMonth(to);
    setJump((j) => ({ n: j.n + 1, month: to, id: c?.id }));
  };

  /* From the list beside the picture: the list steps back, so the keyboard goes to the way back. */
  const read = (c: Change) => {
    show(c);
    back.current?.focus({ preventScroll: true });
  };

  /* One value moves the chart and the record, so turning round halfway is just another target. */
  const still = useReducedMotion();
  const p = useMotionValue(0);
  const tall = useMotionValue(420);
  useEffect(() => {
    if (open && p.get() < 0.02) {
      /* As tall as the screen has room for, measured once so it does not change while it is read. */
      const r = card.current!.getBoundingClientRect();
      const room = window.innerHeight - Math.max(72, r.top) - 124 - 56;
      tall.set(Math.max(360, Math.min(620, room)));
    }
    if (still) {
      p.set(open ? 1 : 0);
      return;
    }
    /* What stands below only moves, so it is carried as one picture and never drawn again on the way. */
    const below = card.current?.nextElementSibling as HTMLElement | null;
    if (below) below.style.willChange = 'transform';
    const run = animate(p, open ? 1 : 0, {
      ...unfold,
      onComplete: () => {
        if (below) below.style.willChange = '';
      },
    });
    return () => run.stop();
  }, [open, still, p, tall]);
  const opacity = useTransform(p, [0.12, 0.7], [0, 1]);
  const visibility = useTransform(p, (v) => (v ? 'visible' : 'hidden'));
  const display = useTransform(() => (phone && !p.get() ? 'none' : 'block'));
  const height = useTransform(() =>
    phone ? 'auto' : `${Math.max(0, p.get() * tall.get())}px`,
  );

  const x = model.months[at]!;
  const prev = at > 0 ? model.months[at - 1]! : null;
  const now = at === 11;
  const none = isNew(model);
  const today = Number(model.today.slice(8));
  const name = monthName(x.key, locale);
  const prevName = prev ? monthName(prev.key, locale) : '';
  const compare = (v: string | null, same: string | null) =>
    now
      ? same !== null
        ? t.month.was(same, brief(sameDay(prev!.key, today), locale))
        : t.month.first
      : v !== null
        ? t.month.whole(v, prevName)
        : prev
          ? t.month.first
          : '';
  const of = daysIn(x.key);
  const here = changes[at]!;
  /* Two lines fit beside the picture. More than two: the newest, and how many others. */
  const few = here.length > 2 ? 1 : 2;
  return (
    <section
      className="st-year"
      ref={card}
      aria-label={open ? m.history.label : t.year.label}
      data-open={open || undefined}
      data-new={none || undefined}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        setOpen(false);
        back.current?.focus();
      }}
    >
      <div className="st-rail st-in">
        <header>
          <div>
            <h2 key={x.key} data-from={seen.on ? 'right' : 'left'}>
              {name}
            </h2>
            <p>{now ? w.year.soFar(today, of) : w.year.whole}</p>
          </div>
          {/* Time runs left to right on the picture in both languages, so its two arrows do too. */}
          <span dir="ltr">
            <button
              type="button"
              className="dk-icon"
              aria-label={t.year.prev}
              data-tip={t.year.prev}
              disabled={month <= first}
              onClick={() => step(month - 1)}
            >
              <ChevronLeft size={20} aria-hidden />
            </button>
            <button
              type="button"
              className="dk-icon"
              aria-label={t.year.next}
              data-tip={t.year.next}
              disabled={month === 11}
              onClick={() => step(month + 1)}
            >
              <ChevronRight size={20} aria-hidden />
            </button>
          </span>
          <p className="sr-only" role="status">
            {told}
          </p>
        </header>
        {none ? (
          <p className="st-rail-new">{w.year.empty}</p>
        ) : (
          <dl>
            <div>
              <dt data-c="up">
                <UserPlus size={16} aria-hidden />
                {t.year.joined}
              </dt>
              <dd className="st-fig">
                <Roll>{num(x.joined ?? 0)}</Roll>
              </dd>
              <dd data-pace={now && model.same ? '' : undefined}>
                {compare(
                  prev && prev.joined !== null ? num(prev.joined) : null,
                  model.same ? num(model.same.joined) : null,
                )}
                {now && model.same ? (
                  <i className="st-pace-key" aria-hidden />
                ) : null}
              </dd>
            </div>
            <div>
              <dt data-c="down">
                <HandCoins size={16} aria-hidden />
                {w.year.money}
              </dt>
              <dd className="st-fig">
                <Roll>{egp(x.egp ?? 0)}</Roll>
              </dd>
              <dd data-pace={now && model.same ? '' : undefined}>
                {compare(
                  prev && prev.egp !== null ? egp(prev.egp) : null,
                  model.same ? egp(model.same.egp) : null,
                )}
              </dd>
            </div>
          </dl>
        )}
        <div className="st-went" inert={open}>
          <h3>{here.length ? m.year.in(name) : w.year.quiet(name)}</h3>
          <ul>
            {here.slice(0, few).map((c) => {
              const text = changeText(c, t, locale);
              return (
                <li key={c.id}>
                  <button type="button" onClick={() => read(c)}>
                    <ChangeIcon on={c.what.on} size={16} />
                    <span>
                      <bdi>{text.head}</bdi> {text.rest}
                    </span>
                    <small>{brief(c.at, locale)}</small>
                  </button>
                </li>
              );
            })}
            {here.length > few ? (
              <li>
                <button type="button" onClick={() => read(here[few]!)}>
                  <span className="st-went-more">
                    {m.year.rest(here.length - few)}
                  </span>
                </button>
              </li>
            ) : null}
          </ul>
        </div>
        <button
          ref={back}
          type="button"
          className="st-btn st-year-turn"
          aria-expanded={open}
          onClick={() => (open ? setOpen(false) : show())}
        >
          {open ? <ChartNoAxesColumn size={16} aria-hidden /> : null}
          {open
            ? m.year.close
            : m.year.open(model.older ? model.recorded : model.changes.length)}
        </button>
      </div>
      <Chart
        at={at}
        month={month}
        first={first}
        changes={changes}
        open={open}
        p={p}
        onOver={setOver}
        onPick={pick}
        onPin={show}
      />
      <motion.div
        className="st-record"
        inert={!open}
        style={{
          opacity,
          visibility,
          display,
          height,
        }}
      >
        <History
          open={open}
          flow={phone}
          jump={jump}
          onSee={(i) => i >= first && setMonth(i)}
        />
      </motion.div>
      {model.months[month]!.apart ? (
        <Apart
          month={model.months[month]!.key}
          {...model.months[month]!.apart!}
        />
      ) : null}
    </section>
  );
}
const daysIn = (key: string) =>
  new Date(
    Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5)), 0),
  ).getUTCDate();
/** The 31st reads against the last day of a shorter month. */
const sameDay = (key: string, day: number) =>
  `${key}-${String(Math.min(day, daysIn(key))).padStart(2, '0')}T10:00:00Z`;

/* ---------------------------------------------------------- the picture */

const SPINE = 62;
const mix = (a: number, b: number, p: number) => a + (b - a) * p;

function Chart({
  at,
  month,
  first,
  changes,
  open,
  p,
  onOver,
  onPick,
  onPin,
}: {
  at: number;
  month: number;
  first: number;
  changes: Change[][];
  open: boolean;
  /** 0 is the year, 1 the strip it folds into. */
  p: MotionValue<number>;
  onOver: (i: number | null) => void;
  onPick: (month: number) => void;
  onPin: (c: Change) => void;
}) {
  const { model, t, w: words, locale } = useStudio();
  const [ref, width] = useWidth<HTMLDivElement>();
  const id = useId();
  const still = useReducedMotion();
  const none = isNew(model);
  /* A half with nothing to draw keeps its line, not its height. */
  const flat = (get: (m: Month) => number | null) =>
    model.months.every((x) => !get(x));
  const small = width > 0 && width < 560;
  const UP = none ? 1 : flat((x) => x.joined) ? 20 : small ? 112 : 146;
  const noMoney = flat((x) => x.egp);
  const DOWN = none ? 1 : noMoney ? 6 : small ? 88 : 104;
  const HEAD = none ? 4 : 26;
  const FOOT = none || noMoney ? 0 : 26;
  const H = HEAD + UP + SPINE + DOWN + FOOT;
  const months = useMemo(() => drawn(model.months), [model.months]);
  const part = spot(model.now).part;
  const top = Math.max(4, ...months.map((x) => x.joined ?? 0));
  const low = Math.max(1, ...months.map((x) => x.egp ?? 0));
  const g = useMemo(
    () =>
      width ? shape(months, width, UP, DOWN, SPINE, top, low, part) : null,
    [months, width, UP, DOWN, top, low, part],
  );
  const w = width / 12;
  const same = none ? null : model.same;
  const pace =
    same && width
      ? {
          up: `M${11 * w} ${UP - (same.joined / top) * UP}H${(11 + part) * w}`,
          down: `M${11 * w} ${UP + SPINE + (Math.max(0, same.egp) / low) * DOWN}H${(11 + part) * w}`,
        }
      : null;

  const svg = useRef<SVGSVGElement>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const draw = useCallback(
    (v: number) => {
      const el = box.current;
      const art = svg.current;
      if (!el || !art) return;
      const h = mix(HEAD, 8, v);
      const u = mix(UP, Math.min(UP, 30), v);
      const d = mix(DOWN, Math.min(DOWN, 20), v);
      const f = mix(FOOT, 4, v);
      const line = h + u;
      const up = `translate(0 ${line}) scale(1 ${u / UP}) translate(0 ${-UP})`;
      const down = `translate(0 ${line + SPINE}) scale(1 ${d / DOWN}) translate(0 ${-(UP + SPINE)})`;
      for (const n of art.querySelectorAll('.st-up'))
        n.setAttribute('transform', up);
      for (const n of art.querySelectorAll('.st-down'))
        n.setAttribute('transform', down);
      for (const n of el.querySelectorAll<HTMLElement>('[data-line]'))
        n.style.transform = `translateY(${line + Number(n.dataset.line)}px)`;
      for (const n of el.querySelectorAll<HTMLElement>('.st-half'))
        n.style.opacity = v ? String(Math.max(0, 1 - v * 3)) : '';
      el.style.blockSize = `${line + SPINE + d + f}px`;
    },
    [HEAD, UP, DOWN, FOOT],
  );
  useMotionValueEvent(p, 'change', draw);
  useLayoutEffect(() => draw(p.get()), [draw, p, g, w]);

  /* The window of full colour slides along the year; the year itself stays still. */
  const x = useMotionValue(0);
  const known = useRef(false);
  useEffect(() => {
    if (!w) return;
    if (!known.current || still) {
      x.set(at * w);
      known.current = true;
      return;
    }
    const run = animate(x, at * w, {
      type: 'spring',
      visualDuration: 0.22,
      bounce: 0,
    });
    return () => run.stop();
  }, [at, w, still, x]);

  /* Changes close together share one pin. */
  const pins = useMemo(() => {
    const out: { x: number; month: number; all: Change[] }[] = [];
    if (!w) return out;
    const near = small ? 34 : 38;
    for (const [i, all] of changes.entries())
      for (const c of [...all].reverse()) {
        const px = Math.min(
          width - 16,
          Math.max(16, (i + spot(c.at).part) * w),
        );
        const last = out.at(-1);
        if (last && last.month === i && px - last.x < near) last.all.push(c);
        else
          out.push({
            x: last ? Math.max(px, last.x + near) : px,
            month: i,
            all: [c],
          });
      }
    for (let i = out.length - 1, edge = width - 16; i >= 0; i--) {
      out[i]!.x = Math.min(out[i]!.x, edge);
      edge = out[i]!.x - near;
    }
    /* A busy year: one pin a month, in the middle of it, instead of beads that say nothing. */
    if (out.length > 12) {
      const by = new Map<number, Change[]>();
      for (const pin of out)
        by.set(pin.month, [...(by.get(pin.month) ?? []), ...pin.all]);
      return [...by].map(([month, all]) => ({
        x: Math.min(width - 16, (month + 0.5) * w),
        month,
        all,
      }));
    }
    return out;
  }, [changes, w, width, small]);

  const read = months[at]!;
  const peek = at !== month && !open;
  const upY = HEAD + UP - ((read.joined ?? 0) / top) * UP - 26;
  const downY =
    HEAD + UP + SPINE + ((read.egp ?? 0) / low) * DOWN + (noMoney ? 0 : 4);
  const xOf = (i: number) =>
    (i === 11 ? 11 + Math.min(0.5, part) : i + 0.5) * w;
  const say = (i: number) => {
    const v = model.months[i]!;
    return `${monthName(v.key, locale)}: ${num(v.joined ?? 0)} ${t.year.joined}, ${egp(v.egp ?? 0)} ${words.year.money}`;
  };
  const find = (clientX: number, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    return Math.max(
      first,
      Math.min(11, Math.floor(((clientX - r.left) / r.width) * 12)),
    );
  };
  const joinedAll = model.months.reduce((n, v) => n + (v.joined ?? 0), 0);
  const moneyAll = model.months.reduce((n, v) => n + (v.egp ?? 0), 0);
  /* From January to December it is this year; any other twelve months are said as twelve months. */
  const whole = model.months[0]!.key.endsWith('-01');
  return (
    <div
      className="st-chart"
      ref={(n) => {
        ref(n);
        box.current = n;
      }}
      dir="ltr"
      style={{ blockSize: H }}
    >
      {g ? (
        <>
          <div
            className="st-chart-hit"
            role="slider"
            tabIndex={0}
            aria-label={t.year.pick}
            aria-valuemin={first + 1}
            aria-valuemax={12}
            aria-valuenow={month + 1}
            aria-valuetext={say(month)}
            onPointerMove={(e) => {
              const i = find(e.clientX, e.currentTarget);
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                if (i !== month) onPick(i);
              } else if (e.pointerType === 'mouse') onOver(i);
            }}
            onPointerDown={(e) => {
              /* Held, the lit month follows the hand along the year. */
              if (e.button) return;
              onOver(null);
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerLeave={() => onOver(null)}
            onClick={(e) => {
              onOver(null);
              onPick(find(e.clientX, e.currentTarget));
            }}
            onKeyDown={(e) => {
              const to =
                e.key === 'ArrowRight' || e.key === 'ArrowUp'
                  ? month + 1
                  : e.key === 'ArrowLeft' || e.key === 'ArrowDown'
                    ? month - 1
                    : e.key === 'Home'
                      ? first
                      : e.key === 'End'
                        ? 11
                        : null;
              if (to === null) return;
              e.preventDefault();
              onPick(to);
            }}
          >
            <svg ref={svg} width={width} height={H} aria-hidden>
              <defs>
                <clipPath id={`${id}-slice`}>
                  <motion.rect x={x} y={0} width={w} height={H} />
                </clipPath>
                {/* Money gathers: the fullest colour sits where the amount ends. */}
                <linearGradient id={`${id}-in`} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0" className="st-in-0" />
                  <stop offset="1" className="st-in-1" />
                </linearGradient>
              </defs>
              <g>
                <path className="st-up" d={g.up} />
                {noMoney ? null : (
                  <path
                    className="st-down"
                    d={g.down}
                    style={{ fill: `url(#${id}-in)` }}
                  />
                )}
              </g>
              {/* Where last month stood on this same day: the fair measure of a month that is not over. */}
              <g clipPath={`url(#${id}-slice)`}>
                <path
                  className="st-up"
                  data-on
                  data-none={read.joined ? undefined : ''}
                  d={g.up}
                />
                {noMoney ? null : (
                  <path
                    className="st-down"
                    data-on
                    data-none={read.egp ? undefined : ''}
                    d={g.down}
                  />
                )}
              </g>
              {pace ? (
                <g className="st-pace" data-on={at === 11 || undefined}>
                  <path className="st-up" d={pace.up} />
                  {noMoney ? null : <path className="st-down" d={pace.down} />}
                </g>
              ) : null}
            </svg>
            <AnimatePresence>
              {peek ? (
                <motion.div
                  key="peek"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.1 }}
                >
                  <Value x={xOf(at)} y={upY} high={width}>
                    {`+${num(read.joined ?? 0)}`}
                  </Value>
                  {noMoney ? null : (
                    <Value x={xOf(at)} y={downY} high={width}>
                      {plusEgp(model.months[at]!.egp ?? 0)}
                    </Value>
                  )}
                </motion.div>
              ) : null}
            </AnimatePresence>
            <div className="st-months" data-line={1} aria-hidden>
              {months.map((v, i) => (
                <span
                  key={v.key}
                  lang={locale}
                  data-on={i === at || undefined}
                  data-out={v.joined === null || undefined}
                >
                  {!small || i === at || (i % 2 && Math.abs(i - at) > 1)
                    ? monthShort(v.key, locale)
                    : null}
                </span>
              ))}
            </div>
          </div>
          {none ? null : (
            <>
              <p
                className="st-half"
                data-c="up"
                data-hush={(peek && at < 4) || undefined}
                lang={locale}
                dir="auto"
              >
                {words.year.peopleAll(joinedAll, whole)}
              </p>
              {noMoney ? null : (
                <p
                  className="st-half"
                  data-c="down"
                  data-hush={(peek && at < 4) || undefined}
                  lang={locale}
                  dir="auto"
                >
                  {words.year.moneyAll(egp(moneyAll), whole)}
                </p>
              )}
            </>
          )}
          <div className="st-pins" data-line={SPINE - 33}>
            {pins.map((pin) => {
              const sep = locale === 'ar' ? '، ' : ', ';
              const said = pin.all
                .map((c) => {
                  const c2 = changeText(c, t, locale);
                  return `${c2.head} ${c2.rest}`.trim();
                })
                .join(sep);
              return (
                <button
                  key={pin.all[0]!.id}
                  type="button"
                  style={{ left: pin.x }}
                  aria-label={`${day(pin.all[0]!.at, locale)}${sep}${said}`}
                  data-on={pin.month === at || undefined}
                  data-tip={
                    open
                      ? undefined
                      : pin.all.length > 2
                        ? t.n.changes(pin.all.length)
                        : said
                  }
                  onClick={() => {
                    onPick(pin.month);
                    onPin(pin.all.at(-1)!);
                  }}
                >
                  <span>
                    {pin.all.length > 1 ? (
                      num(pin.all.length)
                    ) : (
                      <ChangeIcon on={pin.all[0]!.what.on} size={14} />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      ) : null}
    </div>
  );
}

/** A figure standing on the shape itself, kept inside the picture at both ends. */
function Value({
  x,
  y,
  high,
  children,
}: {
  x: number;
  y: number;
  high: number;
  children: string;
}) {
  const half = children.length * 4.4 + 6;
  const at = Math.min(high - half, Math.max(half, x));
  return (
    <motion.span
      className="st-value"
      initial={false}
      animate={{ x: at, y }}
      transition={travel}
    >
      <span>{children}</span>
    </motion.span>
  );
}
