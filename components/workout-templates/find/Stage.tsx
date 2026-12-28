'use client';

/* One program, seen as what it does to a body. The light, the numbers around it and the week under it all speak of the
   same program; a day of the week lights only what that day trains. Nothing here ever changes its size. */
import {
  ArrowLeftRight,
  Ban,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Copy,
  Ellipsis,
  Send,
  ChartNoAxesColumnIncreasing,
  Pin,
  PencilLine,
  Repeat2,
  RotateCw,
  Target,
  Trash2,
  TriangleAlert,
  Type,
  UserPlus,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { DropdownMenu, Popover } from 'radix-ui';
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import type { View } from '../../../lib/anatomy/regions';
import { MUSCLE } from '../../workout-lab/words';
import { compareSession, variantOf, type Ex, type Locale } from './program';
import { whenText, wordsOf } from './words';
import { drawn, type Cond } from './conds';
import {
  Air,
  BACK_AT,
  Figure,
  H,
  SHAPES,
  W,
  sideOf,
  type Values,
} from './Body';
import { dayMuscles, type Fact } from './facts';
import { half, sum } from './rank';
import { num, part, type Say } from './say';
import { shareWords } from './share-words';

/** Muscles that are told on the front of the body. */
const FRONT = new Set([
  'chest',
  'front_delts',
  'side_delts',
  'biceps',
  'forearms',
  'abs',
  'adductors',
  'quads',
]);
const TOP = 118,
  TALL = 1010;
export const valuesOf = (f: Fact | null, day: number | null = null): Values =>
  !f
    ? new Map()
    : day === null
      ? new Map([...f.muscles].map(([m, v]) => [m, v.sets]))
      : dayMuscles(f, day);

/** A number that has just become another one says so once. */
export const Num = ({ children }: { children: string | number }) => (
  <span className="wd-num" key={String(children)}>
    {children}
  </span>
);

export type Does = {
  assign: (f: Fact) => void;
  /** To other workspaces. Only the platform owner has it. */ send?: (
    f: Fact,
  ) => void;
  duplicate: (f: Fact) => void;
  remove: (f: Fact) => void;
  rename: (f: Fact, title: string) => Promise<string | null>;
  compare: () => void;
  swap: () => void;
  replace: (f: Fact, x: Ex) => void;
  edit: (id: string) => string;
  leave: () => void;
};
export type Asked = { code: string; x: number; y: number } | null;

type Spot = {
  m: string;
  side: 0 | 1;
  ax: number;
  ay: number;
  y: number;
  sets: number;
  /** Beside another program: how many more or fewer. */ by: number | null;
  times: number;
};
/** Where each number stands: beside its muscle, never over another, the asked ones always there. */
function spotsOf(
  v: Values,
  f: Fact,
  asked: ReadonlySet<string>,
  k: number,
  x: number,
  y: number,
  low: readonly [number, number],
  high: number,
  room: number,
  /** The program it is compared with. */ base: Fact | null = null,
): Spot[] {
  const out: Spot[] = [];
  for (const side of [0, 1] as const) {
    const view: View = side ? 'back' : 'front';
    const here = SHAPES.filter((s) => s.view === view).flatMap((s) => {
      const codes = [
        s.code,
        ...(s.also && s.also !== 'glutes' ? [s.also] : []),
      ];
      return codes.flatMap((m) => {
        const n = v.get(m) ?? 0;
        const was = base ? half(base.muscles.get(m)?.sets ?? 0) : null;
        /* Seen from both sides, it is told where it is seen best. */
        if (!MUSCLE[m]?.en || (n <= 0 && !asked.has(m) && !was)) return [];
        if (was !== null && was === half(n) && !asked.has(m)) return [];
        const both = SHAPES.some(
          (o) => o.view !== view && (o.code === m || o.also === m),
        );
        if (both && FRONT.has(m) !== (view === 'front')) return [];
        const [bx, by, bw, bh] = s.box;
        const out = sideOf(bw) + (m === 'side_delts' ? bw * 0.05 : 0);
        return [
          {
            m,
            side,
            sets: half(n),
            by: was === null ? null : half(n) - was,
            times: f.muscles.get(m)?.times ?? 0,
            ax: x + (bx + bw / 2 + (side ? out + BACK_AT : -out)) * k,
            ay: y + (by + bh * (m === 'side_delts' ? 0.72 : 0.45)) * k,
            y: 0,
          },
        ];
      });
    });
    const most = Math.max(2, Math.floor((high - low[side]) / room));
    const chosen = here
      .sort(
        (a, b) =>
          Number(asked.has(b.m)) - Number(asked.has(a.m)) ||
          Math.abs(b.by ?? b.sets) - Math.abs(a.by ?? a.sets),
      )
      .slice(0, most)
      .sort((a, b) => a.ay - b.ay || a.ax - b.ax);
    let at = low[side];
    for (const s of chosen) {
      s.y = Math.max(at, s.ay - room / 2);
      at = s.y + room;
    }
    let end = high;
    for (const s of [...chosen].reverse()) {
      s.y = Math.min(s.y, end - room);
      end = s.y;
    }
    out.push(...chosen);
  }
  return out;
}

export function Stage({
  f,
  base,
  day,
  setDay,
  conds,
  full,
  l,
  t,
  now,
  does,
  point,
  setPoint,
  ask,
  why,
  fresh,
  naming,
  setNaming,
  small,
  stacked,
  glance,
}: {
  f: Fact;
  /** The one it is compared with. */ base: Fact | null;
  day: number | null;
  setDay: (d: number | null) => void;
  conds: readonly Cond[];
  full: number;
  l: Locale;
  t: Say;
  now: number;
  does: Does;
  point: string | null;
  setPoint: (m: string | null) => void;
  ask: (c: Cond, on: boolean) => void;
  why: ReactNode;
  /** It was only just chosen by hand: compare waits for a second one. */ fresh: boolean;
  naming: boolean;
  setNaming: (on: boolean) => void;
  /** One body that turns. */ small: boolean;
  /** Above the list, not beside it. */ stacked: boolean;
  /** Only looked at, not chosen: what can be done waits for the chosen one. */ glance: boolean;
}) {
  const w = wordsOf(l),
    ar = l === 'ar';
  const root = useRef<HTMLElement>(null);
  const [size, setSize] = useState<[number, number, number]>([0, 0, 0]);
  const [press, setPress] = useState<Asked>(null);
  const [turned, setTurned] = useState<View>('front');
  /** A day the pointer rests on: its light, before it is opened. */
  const [rests, setRests] = useState<{ id: string; day: number } | null>(null);
  const peek = rests?.id === f.p.id ? rests.day : null;
  const setPeek = useCallback(
    (d: number | null) => setRests(d === null ? null : { id: f.p.id, day: d }),
    [f],
  );
  /* Whoever goes on with the keyboard is no longer looking at what the pointer was left on. */
  useEffect(() => {
    const off = () => setRests(null);
    document.addEventListener('keydown', off);
    return () => document.removeEventListener('keydown', off);
  }, []);
  useLayoutEffect(() => {
    const el = root.current!.querySelector<HTMLElement>('.wd-scene')!;
    const measure = () =>
      setSize([el.clientWidth, el.clientHeight, el.offsetTop]);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const p = f.p;
  const [wide, tall, top] = size;
  const values = useMemo(
    () => valuesOf(f, base && base !== f ? null : (day ?? peek)),
    [f, base, day, peek],
  );
  /* Beside another program the light is the difference: what this one does more of, and what it does less of. */
  const [more, less] = useMemo(() => {
    const more = new Map<string, number>(),
      less = new Map<string, number>();
    if (base && base !== f)
      for (const m of new Set([...f.muscles.keys(), ...base.muscles.keys()])) {
        const by =
          half(f.muscles.get(m)?.sets ?? 0) -
          half(base.muscles.get(m)?.sets ?? 0);
        if (by) (by > 0 ? more : less).set(m, Math.abs(by));
      }
    return [more, less];
  }, [f, base]);
  const asked = useMemo(
    () => new Set(conds.flatMap((c) => (c.k === 'muscle' ? drawn(c.m) : []))),
    [conds],
  );
  const out = useMemo(
    () => new Set(conds.flatMap((c) => (c.k === 'skip' ? drawn(c.m) : []))),
    [conds],
  );
  const two = !!base && base !== f;
  const panel = day !== null && !stacked;
  const single = small;
  const long = p.title.length > 30;
  /* With a day open there is less room: one side of the body, the one that day trains most, when both would be cramped. */
  const beside = panel ? Math.min(360, wide * 0.38) + 16 : 0,
    area = wide - beside,
    solo = panel && wide < 1000;
  const strongest = useMemo((): View => {
    let front = 0;
    for (const [m, n] of values) front += FRONT.has(m) ? n : -n;
    return front >= 0 ? 'front' : 'back';
  }, [values]);
  const side: View | null = single ? turned : solo ? strongest : null;
  const band = stacked ? 4 : wide < 1000 ? 78 : 44;
  const col = panel && !solo ? 118 : 148;
  const k = Math.max(
    0.2,
    Math.min(
      (tall - band) / TALL,
      single
        ? wide / 470
        : solo
          ? (area - 60) / 640
          : panel
            ? (area - 2 * col - 40) / 1050
            : wide / 1180,
    ),
  );
  const middle = (ar ? beside : 0) + area / 2;
  const y = -TOP * k + band;
  /* The name keeps clear of the neck, and keeps its lines when the body steps aside. */
  const rest = wide / 2 - ((W + BACK_AT) / 2) * k;
  const free = Math.max(
    220,
    wide < 1000
      ? wide - 330
      : (ar ? wide - rest - (BACK_AT + 425) * k : rest + 300 * k) - 40,
  );
  const x = side
    ? middle +
      (solo ? (side === 'front' ? col / 2 : -col / 2) : 0) -
      (W / 2 + (side === 'back' ? BACK_AT : 0)) * k
    : middle - ((W + BACK_AT) / 2) * k;
  const room = 50;
  /* The places are the week's, so nothing jumps when one day is looked at: only the numbers and the light change. */
  const week = useMemo(() => valuesOf(f), [f]);
  const spots = useMemo(
    () =>
      wide && !single
        ? spotsOf(
            week,
            f,
            asked,
            k,
            x,
            y,
            stacked
              ? [4, 4]
              : wide < 1000
                ? [band + 4, band + 4]
                : ar
                  ? [70, long ? 150 : 118]
                  : [long ? 150 : 118, 70],
            tall - (stacked ? 0 : 26),
            room,
            two ? base : null,
          )
            .map((s) =>
              two || (day === null && peek === null)
                ? s
                : { ...s, sets: half(values.get(s.m) ?? 0) },
            )
            /* A day only names what it trains, and what was asked for. The places stay the week's. */
            .filter((s) => two || s.sets > 0 || asked.has(s.m))
        : [],
    [
      wide,
      tall,
      two,
      base,
      single,
      week,
      values,
      f,
      asked,
      k,
      x,
      y,
      ar,
      stacked,
      long,
      band,
      day,
      peek,
    ],
  );
  /* Where most of the work is, the room is brightest. */
  const heart = useMemo(() => {
    let n = 0,
      at = 0;
    for (const s of SHAPES) {
      const v = values.get(s.code) ?? 0;
      n += v;
      at += v * (s.box[1] + s.box[3] / 2);
    }
    return n ? at / n : 420;
  }, [values]);
  /* A muscle that has just been asked for, by a word or by hand, is where the water moves. */
  const [drop, setDrop] = useState<{ x: number; y: number } | null>(null);
  const before = useRef(asked);
  useEffect(() => {
    const fresh = [...asked].find((m) => !before.current.has(m));
    before.current = asked;
    const s = fresh && SHAPES.find((s) => s.code === fresh || s.also === fresh);
    if (!s) return;
    /* With one body, it turns to what was asked for. */
    if (single) setTurned(FRONT.has(fresh) ? 'front' : 'back');
    if (side && s.view !== side) return;
    const [bx, by, bw, bh] = s.box;
    setDrop({
      x: x + (bx + bw / 2 + (s.view === 'back' ? BACK_AT : 0)) * k,
      y: top + y + (by + bh / 2) * k,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new wish moves it, not a new place
  }, [asked]);
  const has = (m: string) =>
    conds.find((c) => (c.k === 'muscle' || c.k === 'skip') && c.m === m);
  /** The first press asks for the muscle, there and then. A second one offers the rest. */
  const pick = (code: string, cx: number, cy: number, spot = false) => {
    /* Lats are already asked for when the whole back is. */
    if (!has(code) && !asked.has(code))
      return ask(
        { k: 'muscle', m: code, level: 'focus', sets: null, times: null },
        true,
      );
    const r = root.current!.getBoundingClientRect();
    from.current = spot ? code : null;
    setPress({ code, x: cx - r.left, y: cy - r.top });
  };
  const from = useRef<string | null>(null);
  const gone = p.days.flatMap((d) => d.exs.filter((e) => e.gone));

  return (
    <section
      ref={root}
      className="wd-stage"
      aria-label={p.title}
      data-two={two || undefined}
      data-panel={panel || undefined}
      data-glance={glance || undefined}
      style={
        {
          '--free': `${free}px`,
        } as CSSProperties
      }
    >
      <Air
        body={
          wide
            ? [
                middle,
                top + y + (heart * 0.6 + H * 0.2) * k,
                (side ? 430 : 680) * k,
                560 * k,
              ]
            : null
        }
        drop={drop}
      />
      <header className="wd-who">
        <div>
          {naming ? (
            <Naming
              f={f}
              t={t}
              w={w}
              does={does}
              onDone={() => setNaming(false)}
            />
          ) : (
            <h2 key={p.id} data-long={long || undefined}>
              <bdi>{p.title}</bdi>
            </h2>
          )}
          <p className="wd-facts">
            <span>
              <b>
                <Num>{f.days}</Num>
              </b>{' '}
              {w.days(f.days).replace(/^\d+\s*/, '')}
              {two && <By n={f.days - base.days} />}
            </span>
            {f.average > 0 && (
              <span
                data-tip={
                  f.longest
                    ? `${t.longest}: ${t.minutes(f.longest)}`
                    : undefined
                }
              >
                <b>
                  <Num>{f.average}</Num>
                </b>{' '}
                {t.avg}
                {two && <By n={f.average - base.average} />}
              </span>
            )}
            <span>
              <b>
                <Num>{f.sets}</Num>
              </b>{' '}
              {t.sets}
              {two && <By n={f.sets - base.sets} />}
            </span>
            {glance && <span className="wd-role">{t.previewing}</span>}
          </p>
          {two && (
            <p className="wd-from wd-beside-of">
              <span>
                {t.against} <bdi>{base.p.title}</bdi>
              </span>
              {stacked && <Sides t={t} />}
            </p>
          )}
          {!two && !small && !panel && (
            <p className="wd-from">
              {whenText(p.savedAt, now, l)}
              {p.by && (
                <>
                  {' '}
                  · <bdi>{t.by(p.by)}</bdi>
                </>
              )}
            </p>
          )}
        </div>
        <div className="wd-does" inert={glance}>
          {gone.length > 0 && !two && <Gone {...{ f, gone, t, l, does }} />}
          {two ? (
            <>
              <button
                type="button"
                className="wd-glassy"
                onClick={does.swap}
                aria-label={t.swap}
                data-tip={t.swap}
              >
                <ArrowLeftRight size={17} aria-hidden />
              </button>
              <button
                type="button"
                className="wd-glassy"
                onClick={does.compare}
                data-tip-key="Esc"
                data-tip={t.stop}
              >
                <X size={17} aria-hidden />
                <span>{t.stop}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="wd-glassy"
                aria-pressed={!!base}
                onClick={does.compare}
                data-tip={t.compare}
                data-tip-key="C"
              >
                <ArrowLeftRight size={17} aria-hidden />
                <span>{t.compare}</span>
              </button>
              <Link
                className="wd-glassy"
                href={does.edit(p.id)}
                onClick={does.leave}
                data-edit
                data-tip={t.edit}
                data-tip-key="E"
              >
                <PencilLine size={17} aria-hidden />
                <span>{t.edit}</span>
              </Link>
            </>
          )}
          <button
            type="button"
            className="wd-main"
            disabled={!p.training || p.empty.length === p.training}
            onClick={() => does.assign(f)}
            data-assign
            data-tip={t.assign}
            data-tip-key="A"
          >
            <UserPlus size={17} aria-hidden />
            <span>{t.assign}</span>
          </button>
          <DropdownMenu.Root modal={false} dir={ar ? 'rtl' : 'ltr'}>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                className="wd-glassy wd-round"
                aria-label={t.menu}
                data-share
              >
                <Ellipsis size={18} aria-hidden />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                className="wd-menu"
                lang={l}
                align="end"
                sideOffset={8}
                collisionPadding={12}
              >
                <DropdownMenu.Item onSelect={() => does.duplicate(f)}>
                  <Copy size={17} aria-hidden /> {t.duplicate} <kbd>D</kbd>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={() => requestAnimationFrame(() => setNaming(true))}
                >
                  <Type size={17} aria-hidden /> {t.rename} <kbd>R</kbd>
                </DropdownMenu.Item>
                {does.send ? (
                  <DropdownMenu.Item
                    onSelect={() => requestAnimationFrame(() => does.send?.(f))}
                  >
                    <Send size={17} aria-hidden /> {shareWords(l).send}
                  </DropdownMenu.Item>
                ) : null}
                <DropdownMenu.Item data-bad onSelect={() => does.remove(f)}>
                  <Trash2 size={17} aria-hidden /> {t.delete}
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </header>

      <div className="wd-scene" dir="ltr">
        {base && !two && fresh && (
          <p className="wd-hint" dir={ar ? 'rtl' : 'ltr'}>
            {t.comparing}
          </p>
        )}
        <div
          className="wd-cam"
          data-placed={wide ? '' : undefined}
          style={{
            transform: `translate3d(${x}px, ${y}px, 0) scale(${k})`,
          }}
        >
          {(['front', 'back'] as const).map((view) => (
            <div
              key={view}
              className="wd-place"
              data-hide={(side && side !== view) || undefined}
              style={{
                transform: `translateX(${view === 'back' ? BACK_AT : 0}px)`,
              }}
            >
              <Figure
                view={view}
                values={two ? more : values}
                less={two ? less : undefined}
                full={two ? 10 : full}
                asked={asked}
                out={out}
                point={point}
                onPoint={setPoint}
                onPick={pick}
              />
            </div>
          ))}
        </div>
        {spots.length > 0 && (
          <Spots
            {...{ spots, asked, point, setPoint, l }}
            ink={[x + 122 * k, x + (BACK_AT + 612) * k]}
            col={col}
            only={side ? (side === 'front' ? 0 : 1) : null}
            edge={[ar ? beside : 0, ar ? wide : area]}
            unit={two ? 'by' : day === null && peek === null ? 'times' : 'sets'}
            quiet={asked.size > 0}
            onPick={(m, el) => {
              const r = el.getBoundingClientRect();
              pick(m, r.left + r.width / 2, r.bottom - 6, true);
            }}
          />
        )}
        {single && (
          <button
            type="button"
            className="wd-glassy wd-turn"
            dir={ar ? 'rtl' : 'ltr'}
            onClick={() => setTurned(turned === 'front' ? 'back' : 'front')}
            data-turn
            data-tip={t.turn}
            data-tip-key="T"
          >
            <RotateCw size={15} aria-hidden />{' '}
            {turned === 'front' ? t.fromBack : t.fromFront}
          </button>
        )}
      </div>
      {!stacked && (
        <div className="wd-why wd-beside-of">
          {two ? (
            <Sides t={t} />
          ) : day === null && peek === null ? (
            why
          ) : (
            <bdi>
              {t.dayScale(
                p.days[day ?? peek!]?.title || w.day((day ?? peek!) + 1),
              )}
            </bdi>
          )}
        </div>
      )}
      {single && (
        <Tops
          {...{ values: two ? week : values, f, asked, l, setPoint }}
          base={two ? base : null}
          times={day === null && peek === null}
          onPick={(m, el) => {
            const r = el.getBoundingClientRect();
            pick(m, r.left + r.width / 2, r.bottom, true);
          }}
        />
      )}
      {panel && (
        <DayPanel {...{ f, day, setDay, l, t, w }} base={two ? base : null} />
      )}
      <Week
        {...{
          f,
          base: two ? base : null,
          day,
          setDay,
          setPeek,
          l,
          t,
          values: point,
        }}
      />
      {stacked && day !== null && (
        <DayPanel {...{ f, day, setDay, l, t, w }} base={two ? base : null} />
      )}

      <Popover.Root open={!!press} onOpenChange={(o) => !o && setPress(null)}>
        <Popover.Anchor asChild>
          <span
            className="wd-anchor"
            style={press ? { left: press.x, top: press.y } : undefined}
          />
        </Popover.Anchor>
        <Popover.Portal>
          <Popover.Content
            className="wd-pop wd-muscle"
            lang={l}
            dir={ar ? 'rtl' : 'ltr'}
            side={stacked ? 'bottom' : 'right'}
            sideOffset={stacked ? 10 : 34}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              if (from.current)
                root.current
                  ?.querySelector<HTMLElement>(
                    `button[data-muscle="${from.current}"]`,
                  )
                  ?.focus();
            }}
            collisionPadding={12}
            aria-label={press ? part(press.code, l) : undefined}
          >
            {press && (
              <Muscle
                m={press.code}
                f={f}
                l={l}
                t={t}
                now={has(press.code)}
                ask={(c, on) => (ask(c, on), setPress(null))}
              />
            )}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </section>
  );
}

const Sides = ({ t }: { t: Say }) => (
  <>
    <span data-more="">{t.moreOf}</span>
    <span data-less="">{t.lessOf}</span>
  </>
);
/** How far from the other program, in plain sight beside the number. */
const By = ({ n }: { n: number }) =>
  n ? (
    <em className="wd-by" data-less={n < 0 || undefined} dir="ltr">
      {n > 0 ? '+' : '−'}
      {num(Math.abs(n))}
    </em>
  ) : null;

/** Without room around the body, its numbers stand in a row under it. */
function Tops({
  values,
  f,
  asked,
  l,
  setPoint,
  onPick,
  base,
  times,
}: {
  values: Values;
  base: Fact | null;
  times: boolean;
  f: Fact;
  asked: ReadonlySet<string>;
  l: Locale;
  setPoint: (m: string | null) => void;
  onPick: (m: string, el: HTMLElement) => void;
}) {
  const by = (m: string, n: number) =>
    base ? n - half(base.muscles.get(m)?.sets ?? 0) : 0;
  const rows = [
    ...new Set([...asked, ...values.keys(), ...(base?.muscles.keys() ?? [])]),
  ]
    .filter((m) => MUSCLE[m]?.en)
    .map((m) => [m, half(values.get(m) ?? 0)] as const)
    .sort(
      (a, b) =>
        Number(asked.has(b[0])) - Number(asked.has(a[0])) ||
        (base ? Math.abs(by(...b)) - Math.abs(by(...a)) : b[1] - a[1]),
    );
  return (
    <ul className="wd-tops">
      {rows.map(([m, n]) => (
        <li key={m}>
          <button
            type="button"
            data-muscle={m}
            data-asked={asked.has(m) || undefined}
            onFocus={() => setPoint(m)}
            onBlur={() => setPoint(null)}
            onClick={(e) => onPick(m, e.currentTarget)}
          >
            <span>{part(m, l)}</span>
            <b>{num(n)}</b>
            {base && <By n={by(m, n)} />}
            {!base && times && !!f.muscles.get(m)?.times && (
              <small dir="ltr">{num(f.muscles.get(m)!.times)}×</small>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}
const Spots = memo(function Spots({
  spots,
  asked,
  point,
  setPoint,
  l,
  ink,
  col,
  only,
  edge,
  unit,
  quiet,
  onPick,
}: {
  spots: readonly Spot[];
  asked: ReadonlySet<string>;
  point: string | null;
  setPoint: (m: string | null) => void;
  l: Locale;
  /** Where the arms end. */ ink: readonly [number, number];
  col: number;
  only: 0 | 1 | null;
  /** Where there is room, from and to. */ edge: readonly [number, number];
  unit: 'times' | 'sets' | 'by';
  /** Something was asked for: the others step back. */ quiet: boolean;
  onPick: (m: string, el: HTMLElement) => void;
}) {
  /* Close to the arms, so that a number and its muscle are read together. */
  const place = [
    Math.max(edge[0] + 4, ink[0] - col - 22),
    Math.min(edge[1] - col - 4, ink[1] + 22),
  ] as const;
  const seen = spots.filter((s) => only === null || s.side === only);
  return (
    <>
      {/* When the body moves, its lines wait until it has arrived. */}
      <svg
        className="wd-leads"
        key={`${Math.round(ink[0])}.${Math.round(ink[1])}.${only}`}
        aria-hidden
      >
        {seen.map((s) => {
          const from = s.side ? place[1] : place[0] + col,
            y = s.y + 25,
            knee = s.side ? from - 12 : from + 12;
          return (
            <g
              key={`${s.side}.${s.m}`}
              data-point={point === s.m || undefined}
              data-asked={asked.has(s.m) || undefined}
            >
              <path d={`M${from} ${y}H${knee}L${s.ax} ${s.ay}`} />
              <circle cx={s.ax} cy={s.ay} r="2.5" />
            </g>
          );
        })}
      </svg>
      {seen.map((s) => (
        <button
          key={`${s.side}.${s.m}`}
          type="button"
          className="wd-spot"
          data-side={s.side}
          data-point={point === s.m || undefined}
          data-asked={asked.has(s.m) || undefined}
          data-quiet={
            (quiet && !asked.has(s.m)) ||
            (unit === 'sets' && !s.sets) ||
            undefined
          }
          data-muscle={s.m}
          dir="ltr"
          style={{
            transform: `translate(${place[s.side]}px, ${s.y}px)`,
            width: col,
          }}
          onPointerEnter={() => setPoint(s.m)}
          onPointerLeave={() => setPoint(null)}
          onFocus={() => setPoint(s.m)}
          onBlur={() => setPoint(null)}
          onClick={(e) => onPick(s.m, e.currentTarget)}
        >
          <span>
            <span dir="auto">{part(s.m, l)}</span>
            {/* How often stands with the name: beside the number it would read as sets and reps. */}
            {unit === 'times' && !!s.times && <small>{num(s.times)}×</small>}
          </span>
          <b>
            <Num>{num(s.sets)}</Num>
            {unit === 'by' && <By n={s.by ?? 0} />}
          </b>
        </button>
      ))}
    </>
  );
});

function Muscle({
  m,
  f,
  l,
  t,
  now,
  ask,
}: {
  m: string;
  f: Fact;
  l: Locale;
  t: Say;
  now: Cond | undefined;
  ask: (c: Cond, on: boolean) => void;
}) {
  const s = sum(f, m);
  const c = now?.k === 'muscle' ? now : null;
  const base = c ?? {
    k: 'muscle' as const,
    m,
    level: 'focus' as const,
    sets: null,
    times: null,
  };
  const least = Math.floor(s.sets);
  const rows: [string, ReactNode, boolean, Cond, boolean][] = [
    [
      t.more,
      <Target size={17} key="i" aria-hidden />,
      !!c && c.level === 'focus',
      { ...base, level: 'focus' },
      true,
    ],
    [
      t.much,
      <ChartNoAxesColumnIncreasing size={17} key="i" aria-hidden />,
      c?.level === 'high',
      { ...base, level: 'high' },
      true,
    ],
    ...(least > 0
      ? ([
          [
            t.keep(num(least)),
            <Pin size={17} key="i" aria-hidden />,
            c?.sets?.min === least,
            {
              ...base,
              sets: c?.sets?.min === least ? null : { min: least, max: null },
            },
            true,
          ],
        ] as [string, ReactNode, boolean, Cond, boolean][])
      : []),
    [
      t.twice,
      <Repeat2 size={17} key="i" aria-hidden />,
      c?.times?.min === 2 && c.times.max === null,
      {
        ...base,
        times:
          c?.times?.min === 2 && c.times.max === null
            ? null
            : { min: 2, max: null },
      },
      true,
    ],
    [
      t.out,
      <Ban size={17} key="i" aria-hidden />,
      now?.k === 'skip',
      { k: 'skip', m },
      true,
    ],
  ];
  const drop: Cond = now ?? { k: 'skip', m };
  return (
    <>
      <h3>
        {part(m, l)}
        <span>
          {t.setsOf(s.sets)} {s.times ? `· ${num(s.times)}×` : ''}
        </span>
      </h3>
      {s.sets > s.direct && (
        <p>{t.direct(num(s.direct), num(s.sets - s.direct))}</p>
      )}
      <ul>
        {rows.map(([text, icon, on, cond]) => (
          <li key={text}>
            <button
              type="button"
              aria-pressed={on}
              onClick={() =>
                ask(
                  cond,
                  !(
                    on &&
                    (cond.k === 'skip' ||
                      (cond.k === 'muscle' && !cond.sets && !cond.times))
                  ),
                )
              }
            >
              {icon}
              {text}
            </button>
          </li>
        ))}
        <li>
          <button type="button" onClick={() => ask(drop, false)}>
            <X size={17} aria-hidden />
            {t.drop}
          </button>
        </li>
      </ul>
    </>
  );
}

/* ---------------------------------------------------------------- the week */
function Week({
  f,
  base,
  day,
  setDay,
  setPeek,
  l,
  t,
  values,
}: {
  f: Fact;
  base: Fact | null;
  day: number | null;
  setDay: (d: number | null) => void;
  setPeek: (d: number | null) => void;
  l: Locale;
  t: Say;
  values: string | null;
}) {
  const most = Math.max(
    60,
    ...f.p.days.map((d) => d.minutes),
    ...(base?.p.days.map((d) => d.minutes) ?? []),
  );
  const rest = useRef<ReturnType<typeof setTimeout>>(undefined);
  const look = (d: number | null, after: number) => {
    clearTimeout(rest.current);
    rest.current = setTimeout(() => setPeek(d), after);
  };
  useEffect(() => () => clearTimeout(rest.current), []);
  const deltas = useMemo(
    () => (base ? variantOf(base.p, f.p) : null),
    [base, f],
  );
  const w = wordsOf(l);
  const row = (x: Fact, own: boolean) => (
    <ol
      className="wd-week"
      data-many={x.p.days.length > 8 || undefined}
      aria-label={x.p.title}
      style={{ '--n': x.p.days.length } as CSSProperties}
    >
      {x.p.days.map((d, i) =>
        d.rest ? (
          <li key={i} data-rest="">
            <span>{t.rest}</span>
          </li>
        ) : (
          <li
            key={i}
            data-lit={
              (values && d.exs.some((e) => e.muscle === values)) || undefined
            }
          >
            <button
              type="button"
              aria-pressed={own && day === i}
              disabled={!own}
              onPointerMove={(e) => {
                /* Only a pointer that moves is looking: a page that scrolls under it is not. */
                if (
                  e.pointerType === 'mouse' &&
                  (e.movementX || e.movementY) &&
                  d.exs.length &&
                  day === null
                )
                  look(i, 70);
              }}
              onPointerLeave={() => look(null, 140)}
              onClick={() => {
                look(null, 0);
                setDay(day === i ? null : i);
              }}
            >
              <span className="wd-day-top">
                <bdi>{d.title || t.day(i + 1)}</bdi>
                {d.minutes > 0 && <small>{t.minutes(d.minutes)}</small>}
              </span>
              {base && own && deltas?.[i] ? (
                <em>{w.delta(deltas[i])}</em>
              ) : d.exs.length ? (
                <span
                  className="wd-time-bar"
                  style={{ '--p': d.minutes / most } as CSSProperties}
                  aria-hidden
                >
                  {d.exs.map((e) => (
                    <i
                      key={e.key}
                      style={{ flexGrow: Math.max(1, e.sets) }}
                      data-lit={(values && e.muscle === values) || undefined}
                    />
                  ))}
                </span>
              ) : (
                <span className="wd-empty">{t.emptyDay}</span>
              )}
              {!base && d.muscles.length > 0 && (
                <span className="wd-of">
                  {d.muscles
                    .slice(0, 3)
                    .map((m) => part(m, l))
                    .join(l === 'ar' ? '، ' : ', ')}
                </span>
              )}
            </button>
          </li>
        ),
      )}
    </ol>
  );
  return (
    <div className="wd-weeks">
      {base && (
        <>
          <p>
            <b>{t.reference}</b>
            <bdi>{base.p.title}</bdi>
          </p>
          {row(base, false)}
          <p>
            <b>{t.this}</b>
            <bdi>{f.p.title}</bdi>
          </p>
        </>
      )}
      {row(f, true)}
    </div>
  );
}

/** What an exercise stands in for, or what is different in its numbers. */
function Beside({
  x,
  is,
  w,
}: {
  x: Ex;
  is: 'same' | { was: Ex } | { instead: Ex | null } | undefined;
  w: ReturnType<typeof wordsOf>;
}) {
  if (!is || is === 'same') return null;
  if ('instead' in is)
    return (
      <span className="wd-beside">
        {is.instead ? (
          <>
            {w.was} <bdi>{is.instead.name}</bdi>
          </>
        ) : (
          w.isNew
        )}
      </span>
    );
  const a = `${is.was.sets} × ${is.was.reps || '–'}`;
  return (
    <span className="wd-beside">
      {a === `${x.sets} × ${x.reps || '–'}` ? (
        w.cue
      ) : (
        <>
          {w.was} <bdi dir="ltr">{a}</bdi>
        </>
      )}
    </span>
  );
}

function DayPanel({
  f,
  base,
  w,
  day,
  setDay,
  l,
  t,
}: {
  f: Fact;
  /** Beside this program. */ base: Fact | null;
  w: ReturnType<typeof wordsOf>;
  day: number;
  setDay: (d: number | null) => void;
  l: Locale;
  t: Say;
}) {
  const d = f.p.days[day];
  /* Beside the session it stands for, even when that one is on another day. */
  const beside = useMemo(() => {
    if (!base || !d) return null;
    const v = variantOf(base.p, f.p)?.[day];
    return compareSession(base.p.days[v?.kind === 'moved' ? v.from : day], d);
  }, [base, f, day, d]);
  const train = f.p.days.flatMap((x, i) => (x.rest ? [] : [i]));
  const go = (by: number) =>
    setDay(
      train[(train.indexOf(day) + by + train.length) % train.length] ?? null,
    );
  if (!d) return null;
  return (
    <aside className="wd-day" aria-label={d.title || t.day(day + 1)}>
      <header>
        <div>
          <h3>
            <bdi>{d.title || t.day(day + 1)}</bdi>
          </h3>
          <p>
            {t.minutes(d.minutes)} · {t.setsOf(d.sets)}
          </p>
        </div>
        <button
          type="button"
          aria-label={t.prev}
          data-tip={t.prev}
          data-tip-key="←"
          onClick={() => go(-1)}
        >
          <ChevronLeft size={18} aria-hidden className="wd-flip" />
        </button>
        <button
          type="button"
          aria-label={t.next}
          data-tip={t.next}
          data-tip-key="→"
          onClick={() => go(1)}
        >
          <ChevronRight size={18} aria-hidden className="wd-flip" />
        </button>
        <button
          type="button"
          aria-label={t.shut}
          data-tip={t.shut}
          data-tip-key="Esc"
          onClick={() => setDay(null)}
        >
          <X size={17} aria-hidden />
        </button>
      </header>
      <ol key={day}>
        {d.exs.map((e, i) => (
          <li
            key={e.key}
            data-gone={e.gone || undefined}
            style={{ '--i': i } as CSSProperties}
          >
            <span>
              <bdi>{e.name}</bdi>
              <b dir="ltr">
                {e.sets} × {e.reps || '–'}
              </b>
            </span>
            {beside && <Beside x={e} is={beside.to.get(e.key)} w={w} />}
            <small>
              <span>{e.gone ? t.goneTitle : part(e.muscle, l)}</span>
              {e.rest !== null && (
                <span>
                  <Clock3 size={12} aria-hidden />{' '}
                  <bdi dir="ltr">{e.rest}s</bdi>
                </span>
              )}
              {e.rir && <bdi dir="ltr">RIR {e.rir}</bdi>}
            </small>
            {e.note && (
              <em>
                <bdi>{e.note}</bdi>
              </em>
            )}
          </li>
        ))}
        {!d.exs.length && <li className="wd-empty">{t.emptyDay}</li>}
        {beside && beside.out.length > 0 && (
          <li className="wd-left">
            <small>
              <span>
                {w.out}{' '}
                {beside.out.map((x) => x.name).join(l === 'ar' ? '، ' : ', ')}
              </span>
            </small>
          </li>
        )}
      </ol>
    </aside>
  );
}

/* ------------------------------------------------------------ small things */
function Naming({
  f,
  t,
  w,
  does,
  onDone,
}: {
  f: Fact;
  t: Say;
  w: ReturnType<typeof wordsOf>;
  does: Does;
  onDone: () => void;
}) {
  const [v, setV] = useState(f.p.title);
  const [bad, setBad] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const done = useRef(false);
  const save = async () => {
    if (busy || done.current) return;
    const s = v.trim();
    if (!s) return setBad(w.nameNeeded);
    if (s === f.p.title) return onDone();
    setBusy(true);
    const r = await does.rename(f, s);
    setBusy(false);
    if (r) setBad(r);
    else {
      done.current = true;
      onDone();
    }
  };
  return (
    <form
      className="wd-naming"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <input
        autoFocus
        value={v}
        maxLength={200}
        dir="auto"
        aria-label={w.name}
        aria-invalid={!!bad || undefined}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => (setV(e.target.value), setBad(null))}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onDone();
          }
        }}
      />
      <button type="submit" className="wd-main" disabled={busy}>
        {busy ? w.saving : w.save}
      </button>
      <button type="button" className="wd-glassy" onClick={onDone}>
        {w.cancel}
      </button>
      <p role={bad ? 'alert' : undefined}>{bad ?? w.nameSay}</p>
      <span hidden>{t.rename}</span>
    </form>
  );
}
function Gone({
  f,
  gone,
  t,
  l,
  does,
}: {
  f: Fact;
  gone: Ex[];
  t: Say;
  l: Locale;
  does: Does;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" className="wd-warn">
          <TriangleAlert size={16} aria-hidden />
          <span>{t.gone(gone.length)}</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="wd-pop"
          lang={l}
          dir={l === 'ar' ? 'rtl' : 'ltr'}
          align="end"
          sideOffset={8}
          collisionPadding={12}
          aria-label={t.goneTitle}
        >
          <h3>{t.goneTitle}</h3>
          <p>{t.goneSay}</p>
          <ul className="wd-gone">
            {gone.map((x) => (
              <li key={x.key}>
                <button type="button" onClick={() => does.replace(f, x)}>
                  <bdi>{x.name}</bdi>
                  <Repeat2 size={16} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
