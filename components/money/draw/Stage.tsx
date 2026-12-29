'use client';

/** The drawing itself: the lit body on its panel, the outlines beside it, and the words that stand on their pieces. */
import { ArrowUp, Hourglass } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { sumsOf, type Money, type Owed } from '../model';
import { amount, whole, type Words } from '../words';
import { Besides, Outstanding, Owing } from './Owed';
import { Marker, Sign, useIso, useWidth } from './bits';
import {
  Bodies,
  planOf,
  seamAt,
  seams,
  type Cut,
  type Place,
  type Plan,
} from './pieces';

const CUTS = ['whole', 'packs', 'days'] as const;
/** Speed of the pieces: on the way somewhere, and arriving. And the time between the first and the last one to leave. */
const PASS = 27;
/** Where the body is divided anew it has to lie there wholly, so it hurries. */
const HOME = 36;
const PULL = 14;
const WAVE = 0.13;

type Props = {
  w: Words;
  money: Money;
  cut: Cut;
  choose: (c: Cut) => void;
  labels: Record<Cut, string>;
  on: string | null;
  picked: string | null;
  setOver: (k: string | null) => void;
  pick: (k: string) => void;
  owes: (o: Owed) => void;
};
export function Stage(p: Props) {
  const [host, W] = useWidth<HTMLElement>();
  /* On a laptop the month takes the whole width and what isn't in lies under it; below that, the drawing of the phone. */
  const size: Size = W < 940 ? 'small' : W < 1300 ? 'mid' : 'wide';
  return (
    <section className="mn-stage" ref={host}>
      {W ? (
        <Drawing {...p} W={W} size={size} key={size} />
      ) : (
        <Waiting w={p.w} money={p.money} cut={p.cut} />
      )}
    </section>
  );
}
/** Before the width is known: the same places and the same two figures, so nothing under them moves when the drawing comes. */
function Waiting({ w, money, cut }: Pick<Props, 'w' | 'money' | 'cut'>) {
  const { t } = w;
  const all = sumsOf(money.month);
  const gym = whole(all.gym);
  return (
    <div className="mn-first">
      <div className="mn-first-in">
        <div className="mn-first-card">
          {cut === 'whole' ? (
            <>
              <div className="mn-say" data-k="gym">
                <span>{t.gym}</span>
                <b
                  dir="ltr"
                  style={{ '--digits': gym.length } as CSSProperties}
                >
                  {gym}
                  <small> EGP</small>
                </b>
                <em>{t.before}</em>
              </div>
              {all.paid ? <i aria-hidden /> : null}
            </>
          ) : null}
        </div>
        <section className="mn-out ow">
          <header>
            <Sign icon={Hourglass}>{t.out}</Sign>
            <b className="ow-total" dir="ltr">
              <Owing o={money.open} />
            </b>
            <Besides w={w} o={money.open} />
          </header>
        </section>
      </div>
    </div>
  );
}

type Size = 'small' | 'mid' | 'wide';
/** Where everything stands. The same drawing on both; only the measures differ. */
const measures = (W: number, size: Size) => {
  if (size === 'small') {
    /* Narrower than most phones: the words shrink with the drawing. */
    const fit = Math.min(1, (W - 36) / 322);
    return {
      fit,
      panel: W,
      start: 18,
      end: 18,
      H: 432,
      ground: 392,
      slab: 54,
      rise: 142,
      room: 246,
      line: 21,
      drop: 10,
      names: 0,
      thin: 0.44,
      row: [0, 146 * fit - 30 * (1 - fit), 254 * fit],
      rowY: 66,
      hero: 66,
    };
  }
  const wide = size === 'wide';
  const openW = wide ? Math.min(372, W * 0.25) : 0;
  return {
    fit: 1,
    panel: wide ? W - openW - 28 : W,
    start: 36,
    end: 72,
    H: 486,
    ground: 420,
    slab: 64,
    rise: 64,
    room: 290,
    line: 0,
    drop: 36,
    names: 350,
    thin: 0.38,
    row: wide ? [0, 330, 520] : [0, 300, 450],
    rowY: 20,
    hero: 158,
  };
};
/** The opening is shown once in a visit, not on every return. */
let opened = false;
type Leg = {
  plan: Plan;
  first?: Plan;
  pull: number;
  wave: number;
  near: number;
};

function Drawing({
  w,
  money,
  cut,
  choose,
  labels,
  on,
  picked,
  setOver,
  pick,
  owes,
  W,
  size,
}: Props & { W: number; size: Size }) {
  const phone = size === 'small';
  const { t, rtl, monthName } = w;
  const { month } = money;
  const id = useId().replace(/:/g, '');
  const still = !!useReducedMotion();
  const [near, setNear] = useState<Cut | null>(null);
  const all = useMemo(() => sumsOf(month), [month]);
  const m = useMemo(() => measures(W, size), [W, size]);
  const { ground, slab, panel } = m;
  /* The lying month: its lower and its upper edge. */
  const foot = ground - m.rise;
  const top = foot - slab;
  const place: Place = useMemo(
    () => ({
      left: rtl ? W - panel + m.end : m.start,
      width: panel - m.start - m.end,
      slab,
      room: m.room,
      line: m.line,
      drop: m.drop,
      rise: m.rise,
      names: m.names,
      thin: m.thin,
      rtl,
    }),
    [W, panel, rtl, m, slab],
  );
  const plans = useMemo(
    () => ({
      packs: planOf(month, 'packs', 'packs', place),
      days: planOf(month, 'days', 'days', place),
      lid: planOf(month, 'lid', 'days', place),
      one: planOf(month, 'one', 'packs', place),
      wholepacks: planOf(month, 'whole', 'packs', place),
      wholedays: planOf(month, 'whole', 'days', place),
    }),
    [month, place],
  );
  const plan = cut === 'whole' ? plans.wholepacks : plans[cut];
  const seam = seamAt(month, place);
  const tallest = Math.max(1, ...plans.days.groups.map((g) => g.up));

  /* ---- the moving part */
  const bodies = useRef<Bodies>(null);
  const was = useRef<Cut>(cut);
  const both = useRef<HTMLDivElement>(null);
  /** The way there. By day it always leads through the lying body, so nothing ever flies across from one cut to another. */
  const legs = useRef<Leg[]>([]);
  const frame = useRef(0);
  const refs = useRef<Record<string, SVGPathElement | null>>({});
  const light = useRef<SVGLinearGradientElement>(null);
  /** 0: the light comes from the cut. 1: from above. */
  const tilt = useRef(0);
  const lit = useRef<string | null>(null);
  /** Before the cut, the light lies on everything. */
  const uncut = useRef(false);
  const paint = useCallback(() => {
    const b = bodies.current;
    if (!b) return;
    const d = b.draw(ground, lit.current);
    for (const kind in d)
      refs.current[kind]?.setAttribute('d', d[kind as keyof typeof d]);
    if (was.current === 'whole')
      refs.current.sheen?.setAttribute(
        'd',
        d.gym + d['gym-on'] + (uncut.current ? d.fee + d.back : ''),
      );
    const k = tilt.current;
    const g = light.current;
    if (g) {
      const { left, width } = place;
      const mix = (a: number, z: number) => a + (z - a) * k;
      g.setAttribute('x1', String(mix(seam, left + width / 2)));
      g.setAttribute(
        'x2',
        String(mix(rtl ? left + width : left, left + width / 2)),
      );
      g.setAttribute('y1', String(mix(top, ground - tallest)));
      g.setAttribute('y2', String(mix(top, ground)));
    }
  }, [place, rtl, seam, ground, top, tallest]);
  const send = useCallback(
    (leg: Leg) => {
      const b = bodies.current!;
      /* The lying body is divided anew. It looks the same. */
      if (leg.first) b.set(leg.first);
      const rows = leg.plan.groups[0]?.tall !== undefined;
      b.send(leg.plan, (piece, to) => {
        if (rows)
          return (
            leg.plan.groups.findIndex((g) => g.key === piece.key) *
            leg.wave *
            0.2
          );
        const at = (to.x - place.left) / place.width;
        return (rtl ? at : 1 - at) * leg.wave;
      });
    },
    [place, rtl],
  );
  const run = useCallback(() => {
    cancelAnimationFrame(frame.current);
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const b = bodies.current!;
      const leg = legs.current[0];
      const next = legs.current[1];
      /* Where it is divided anew it must really lie there first, or somebody would see it. */
      if (next && b.near(next.first ? 1.5 : leg!.near)) {
        legs.current.shift();
        send(next);
      }
      const goal = was.current === 'days' && legs.current.length < 2 ? 1 : 0;
      tilt.current += (goal - tilt.current) * (1 - Math.exp(-dt * 7));
      const busy = b.step(dt, legs.current[0]?.pull ?? PULL);
      if (Math.abs(goal - tilt.current) < 0.002) tilt.current = goal;
      paint();
      if (busy || legs.current.length > 1 || tilt.current !== goal)
        frame.current = requestAnimationFrame(tick);
      else legs.current = [];
    };
    frame.current = requestAnimationFrame(tick);
  }, [paint, send]);

  /* The first time, the month lies there in one piece and LIFTER's part is cut off. Another width: at once. Another month: the
     body grows or shrinks to its new length, on the same scale. */
  const [whole1, setWhole1] = useState(
    () => cut === 'whole' && !still && !opened && w.shell.arrival === 'open',
  );
  const last = useRef<{ month: string; paid: number } | null>(null);
  useIso(() => {
    const b = new Bodies();
    bodies.current = b;
    legs.current = [];
    uncut.current = whole1;
    b.set(
      was.current === 'whole'
        ? whole1
          ? plans.one
          : plans.wholepacks
        : plans[was.current],
    );
    tilt.current = was.current === 'days' ? 1 : 0;
    const before = last.current;
    if (before && before.month === month.month && all.paid > before.paid)
      both.current!.dataset.grown = '';
    last.current = { month: month.month, paid: all.paid };
    paint();
    if (
      before &&
      before.month !== month.month &&
      was.current === 'whole' &&
      all.paid &&
      !still
    ) {
      b.grow(
        before.paid / all.paid,
        rtl ? place.left + place.width : place.left,
      );
      paint();
      run();
    }
    return () => cancelAnimationFrame(frame.current);
  }, [plans, paint]);
  useEffect(() => {
    opened = true;
    if (!whole1) return;
    const wait = setTimeout(() => {
      setWhole1(false);
      uncut.current = false;
      if (was.current !== 'whole') return;
      legs.current = [
        { plan: plans.wholepacks, pull: PULL * 0.8, wave: 0, near: 0 },
      ];
      send(legs.current[0]!);
      run();
    }, 420);
    return () => clearTimeout(wait);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useIso(() => {
    const from = was.current;
    if (from === cut) return;
    was.current = cut;
    both.current!.dataset.moved = '';
    const p = plans;
    if (still) {
      legs.current = [];
      bodies.current!.set(cut === 'whole' ? p.wholepacks : p[cut]);
      tilt.current = cut === 'days' ? 1 : 0;
      paint();
      return;
    }
    const pass = (plan: Plan, first?: Plan): Leg => ({
      plan,
      first,
      pull: PASS,
      wave: 0,
      near: 36,
    });
    const end = (plan: Plan, first?: Plan): Leg => ({
      plan,
      first,
      pull: PULL,
      wave: WAVE,
      near: 0,
    });
    const b = bodies.current!;
    /* Divided into days or into packages; only the lying body can change that. */
    const lying = b.by === 'days' ? p.wholedays : p.wholepacks;
    const down: Leg[] =
      from === 'whole' && legs.current.length < 2 && b.near(1)
        ? []
        : from !== 'whole' && b.by === 'days'
          ? [pass(p.lid), { ...pass(lying), pull: HOME }]
          : [{ ...pass(lying), pull: HOME }];
    legs.current =
      cut === 'packs'
        ? b.by === 'packs'
          ? [end(p.packs)]
          : [...down, end(p.packs, p.wholepacks)]
        : cut === 'days'
          ? b.by === 'days'
            ? [pass(p.lid), end(p.days)]
            : [...down, pass(p.lid, p.wholedays), end(p.days)]
          : from === 'days' && b.by === 'days'
            ? [pass(p.lid), end(lying)]
            : [end(lying)];
    send(legs.current[0]!);
    run();
  }, [cut]);

  useIso(() => {
    /* The last one stays apart while the others come back, or it would jump. */
    if (on !== null) lit.current = on;
    /* A package can be lit in the lying month as well, once the body is divided that way. Nobody sees it being divided. */
    const b = bodies.current!;
    if (
      on !== null &&
      was.current === 'whole' &&
      b.by === 'days' &&
      !legs.current.length &&
      b.near(1)
    )
      b.set(plans.wholepacks);
    paint();
  }, [on, paint, plans]);

  /* ---- the words */
  const iso = (d: string) => `${month.month}-${d.padStart(2, '0')}`;
  const chosen =
    on === null || cut === 'whole'
      ? null
      : sumsOf(month, cut === 'days' ? { day: Number(on) } : { pack: on });
  const said = chosen ?? all;
  const by = near && near !== 'whole' && cut === 'whole' ? near : null;
  const cuts = useMemo(
    () => ({
      packs: seams(month, 'packs', place),
      days: seams(month, 'days', place),
    }),
    [month, place],
  );
  const lying = plans.wholepacks.groups;
  const part = (k: string) => lying.find((g) => g.key === k);
  const [gym, fee, back] = [part('gym'), part('fee'), part('back')];
  /** Distance from the side the page starts on. */
  const from = (g: { x: number; w: number } | undefined) =>
    g ? (rtl ? W - g.x - g.w : g.x) : 0;
  const name = monthName(month.month);
  const says = [
    {
      k: 'gym',
      label:
        phone && cut !== 'whole'
          ? t.gymHead
          : !chosen
            ? t.gym
            : cut === 'days'
              ? t.gymOn(w.date(iso(on!)))
              : t.gymPack,
      n: said.gym,
      lie: [gym ? from(gym) : m.start, phone ? m.hero : top - m.hero],
    },
    ...(all.paid
      ? [
          {
            k: 'fee',
            label: t.fee,
            n: said.fee,
            /* Words wider than their piece make room for the line that leads to the next one. */
            lie: [from(fee) - Math.max(0, 108 - (fee?.w ?? 108)), top - 66],
          },
        ]
      : []),
    ...(all.back
      ? [
          {
            k: 'back',
            label:
              phone || (size === 'mid' && cut !== 'whole')
                ? t.backShort
                : t.back,
            n: said.back,
            lie: [from(back) - 64, top - 140],
          },
        ]
      : []),
  ];

  return (
    <div
      ref={both}
      className="mn-both"
      data-small={phone || undefined}
      data-mid={size === 'mid' || undefined}
      style={
        phone
          ? ({
              '--fit': m.fit,
              /* The whole amount fits, however long it is. */
              '--hero': `${Math.min(58, (W - 84) / (whole(all.gym).length * 0.48))}px`,
            } as CSSProperties)
          : undefined
      }
    >
      <div className="mn-draw" style={{ blockSize: m.H, inlineSize: panel }}>
        <div className="mn-panel">
          <i
            className="mn-glow"
            style={{
              transform: `translate(${(cut === 'days' ? place.left + place.width / 2 : seam) - (rtl ? W - panel : 0) - 330}px, ${(cut === 'whole' ? top + slab / 2 : cut === 'packs' ? ground + (m.drop - m.room) / 2 : ground) - 330}px)`,
            }}
          />
        </div>
        <div className="mn-top-row">
          {phone ? null : (
            <Against {...{ w, month, net: all.net }} hide={cut !== 'whole'} />
          )}
          <div
            hidden={!all.paid}
            className="mn-cuts"
            role="group"
            aria-label={t.cut}
            data-tour="wo-reports-tabs"
          >
            <Marker at={cut} />
            {CUTS.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={cut === c}
                onPointerEnter={(e) => e.pointerType === 'mouse' && setNear(c)}
                onPointerLeave={() => setNear(null)}
                onFocus={() => setNear(c)}
                onBlur={() => setNear(null)}
                onClick={() => {
                  setNear(null);
                  choose(c);
                }}
              >
                {labels[c]}
              </button>
            ))}
          </div>
        </div>

        <svg
          width={W}
          height={m.H}
          style={{ [rtl ? 'right' : 'left']: 0 }}
          aria-hidden
          data-on={on !== null || undefined}
        >
          <defs>
            <linearGradient
              id={`${id}l`}
              ref={light}
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0" className="mn-s1" />
              <stop offset="0.17" className="mn-s2" />
              <stop offset="0.75" className="mn-s3" />
              <stop offset="1" className="mn-s3" />
            </linearGradient>
            <linearGradient
              id={`${id}s`}
              gradientUnits="userSpaceOnUse"
              x1="0"
              x2="0"
              y1={top}
              y2={foot}
            >
              <stop offset="0" stopColor="#fff" stopOpacity="0.24" />
              <stop offset="0.045" stopColor="#fff" stopOpacity="0.07" />
              <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
              <stop offset="1" stopColor="#000" stopOpacity="0.14" />
            </linearGradient>
            <linearGradient
              id={`${id}c`}
              gradientUnits="userSpaceOnUse"
              x1="0"
              x2="0"
              y1={ground + m.drop - m.room - 40}
              y2={ground + m.drop + 8}
            >
              <stop offset="0" className="mn-s1" stopOpacity="0" />
              <stop offset="0.16" className="mn-s1" />
              <stop offset="0.84" className="mn-s1" />
              <stop offset="1" className="mn-s1" stopOpacity="0" />
            </linearGradient>
            <pattern
              id={`${id}h`}
              width="5"
              height="5"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="5" height="5" className="mn-h1" />
              <rect width="1.8" height="5" className="mn-h2" />
            </pattern>
          </defs>
          <line
            className="mn-ground"
            data-hide={cut !== 'days' || undefined}
            x1={place.left}
            x2={place.left + place.width}
            y1={ground + 0.5}
            y2={ground + 0.5}
          />
          <line
            className="mn-cutline"
            data-on={cut === 'packs' || undefined}
            stroke={`url(#${id}c)`}
            x1={seam}
            x2={seam + 0.01}
            y1={ground + m.drop - m.room - 40}
            y2={ground + m.drop + 8}
          />
          <g className="mn-rest">
            <path
              ref={(e) => void (refs.current.gym = e)}
              fill={`url(#${id}l)`}
            />
            <path
              ref={(e) => void (refs.current.fee = e)}
              fill={`url(#${id}h)`}
            />
            <path
              ref={(e) => void (refs.current.back = e)}
              className="mn-gone"
            />
          </g>
          <path
            ref={(e) => void (refs.current['gym-on'] = e)}
            fill={`url(#${id}l)`}
          />
          <path
            ref={(e) => void (refs.current['fee-on'] = e)}
            fill={`url(#${id}h)`}
          />
          <path
            ref={(e) => void (refs.current['back-on'] = e)}
            className="mn-gone"
          />
          {fee && gym && all.paid ? (
            /* Until the cut, everything clients paid is lit alike. */
            <rect
              className="mn-uncut"
              data-hide={!whole1 || undefined}
              x={
                rtl ? gym.x - fee.w - (back?.w ?? 0) - 0.5 : gym.x + gym.w - 0.5
              }
              y={top}
              width={fee.w + (back?.w ?? 0) + 1}
              height={slab}
              fill={`url(#${id}l)`}
            />
          ) : null}
          <path
            ref={(e) => void (refs.current.sheen = e)}
            className="mn-sheen"
            data-hide={cut !== 'whole' || undefined}
            fill={`url(#${id}s)`}
          />
          {(['packs', 'days'] as const).map((c) => (
            <path
              key={c}
              className="mn-seam"
              data-on={by === c || undefined}
              d={cuts[c].map((x) => `M${x.toFixed(1)} ${top}v${slab}`).join('')}
            />
          ))}
        </svg>

        {phone ? (
          /* The whole sum, in the order the length is cut. */
          <dl
            className="mn-sum-list"
            data-hide={cut !== 'whole' || undefined}
            aria-hidden={cut !== 'whole'}
            style={{ insetBlockStart: foot + 12 }}
          >
            {(
              [
                ['paid', t.paid, all.paid, ''],
                ...(all.back ? [['back', t.back, all.back, '−'] as const] : []),
                ['net', t.netShort, all.net, '='],
                ['fee', t.fee, all.fee, all.fee ? '−' : ''],
              ] as const
            ).map(([key, label, n, sign]) => (
              <div key={key} data-k={key}>
                <dt>{label}</dt>
                <dd dir="ltr">
                  {sign === '−' ? '−' : ''}
                  {whole(n)}
                </dd>
              </div>
            ))}
            {month.unrated.map((x) => (
              <div key={x.currency} data-k="unrated">
                <dt>{t.noRate}</dt>
                <dd dir="ltr">{amount(x.minor, x.currency)}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <div
            className="mn-measures"
            aria-hidden={cut !== 'whole'}
            hidden={!all.paid}
          >
            <p
              className="mn-measure"
              style={{
                insetInlineStart: from(gym),
                inlineSize: (gym?.w ?? 0) + (fee?.w ?? 0) + 10,
                insetBlockStart: foot + 12,
              }}
            >
              <span>
                {t.net(name)} <b dir="ltr">{whole(all.net)}</b>
              </span>
            </p>
            {back ? (
              <p
                className="mn-measure"
                style={{
                  insetInlineStart: from(gym),
                  inlineSize: (gym?.w ?? 0) + (fee?.w ?? 0) + 16 + back.w,
                  insetBlockStart: foot + 50,
                }}
              >
                <span>
                  {t.paid} <b dir="ltr">{whole(all.paid)}</b>
                </span>
              </p>
            ) : null}
          </div>
        )}
        {!all.paid && month.before ? (
          /* Nothing came in: the last month's length is there as an outline, on its own scale. */
          <p
            className="mn-nothing"
            style={{
              insetInlineStart: m.start,
              insetBlockStart: top,
              blockSize: slab,
              inlineSize: place.width,
            }}
          >
            {t.whole30(monthName(month.before.month))}{' '}
            <b dir="ltr">{whole(month.before.total)}</b>
          </p>
        ) : null}
        {/* Received, but in no total in pounds: it has no rate yet. */}
        {month.unrated.length && !phone ? (
          <p
            className="mn-unrated"
            data-hide={cut !== 'whole' || undefined}
            style={{ insetInlineStart: m.start }}
          >
            <b dir="ltr">
              {month.unrated.map((x) => amount(x.minor, x.currency)).join(', ')}
            </b>{' '}
            {t.unrated}
          </p>
        ) : null}

        {says.map((s, i) => {
          const [x, y] =
            cut === 'whole' && !(phone && i)
              ? s.lie
              : [m.start + m.row[i]!, m.rowY];
          return (
            <div
              key={s.k}
              className="mn-say"
              data-k={s.k}
              data-hide={(phone && i > 0 && cut === 'whole') || undefined}
              style={{ transform: `translate(${rtl ? -x! : x}px, ${y}px)` }}
            >
              <span>{s.label}</span>
              <b dir="ltr">
                {whole(s.n)}
                {s.k === 'gym' ? <small> EGP</small> : null}
              </b>
              {s.k === 'gym' ? (
                <em>{chosen ? t.ofMonth(whole(all.gym), name) : t.before}</em>
              ) : null}
            </div>
          );
        })}
        {back && !phone ? (
          <i
            className="mn-lead"
            data-hide={cut !== 'whole' || undefined}
            style={{
              insetInlineStart: from(back) + back.w / 2,
              insetBlockStart: top - 82,
              blockSize: 77,
            }}
          />
        ) : null}

        {cut === 'days' ? (
          <Days
            {...{
              w,
              money,
              plan,
              W,
              ground,
              H: m.H,
              on,
              picked,
              setOver,
              pick,
              rtl,
              phone,
            }}
          />
        ) : null}
        {cut === 'packs' ? (
          <Packs
            {...{
              w,
              money,
              plan,
              W,
              ground,
              on,
              picked,
              setOver,
              pick,
              rtl,
              phone,
              seam,
              panel,
              line: m.line,
              start: m.start,
            }}
          />
        ) : null}
      </div>

      <Outstanding w={w} money={money} size={size} open={owes} />
    </div>
  );
}

/** How the month stands against the whole of the last one, in the words of the first page. The amounts are under the drawing. */
function Against({
  w,
  month,
  net,
  hide,
}: {
  w: Words;
  month: Money['month'];
  net: number;
  hide: boolean;
}) {
  const { t, monthName } = w;
  if (!month.before)
    return (
      <p className="mn-against" data-hide={hide || undefined}>
        {month.cells.length ? t.firstMonth : t.quiet}
      </p>
    );
  const by = net - month.before.total;
  return (
    <p className="mn-against" data-hide={hide || undefined}>
      <ArrowUp
        size={17}
        strokeWidth={2.4}
        aria-hidden
        data-less={by < 0 || undefined}
      />
      {(by < 0 ? t.less : t.more)(
        Math.round((Math.abs(by) / (month.before.total || 1)) * 100),
        monthName(month.before.month),
        month.upTo < month.length,
      )}
    </p>
  );
}

type Under = Pick<
  Props,
  'w' | 'money' | 'on' | 'picked' | 'setOver' | 'pick'
> & {
  plan: Plan;
  W: number;
  ground: number;
  rtl: boolean;
  phone: boolean;
};
/** One stop for Tab; the arrows run along the days or down the packages. */
function walk(
  e: React.KeyboardEvent<HTMLOListElement>,
  pick: (k: string) => void,
  picked: string | null,
) {
  const all = [...e.currentTarget.querySelectorAll('button')];
  const at = all.indexOf(e.target as HTMLButtonElement);
  if (at < 0) return;
  if (e.key === 'Escape' && picked) {
    e.preventDefault();
    e.stopPropagation();
    pick(picked);
    return;
  }
  const to =
    e.key === 'ArrowRight' || e.key === 'ArrowDown'
      ? at + 1
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
        ? at - 1
        : e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? all.length - 1
            : null;
  if (to === null) return;
  e.preventDefault();
  all[Math.max(0, Math.min(all.length - 1, to))]!.focus();
}
const touch = (
  key: string,
  first: string,
  { setOver, pick, picked }: Pick<Props, 'setOver' | 'pick' | 'picked'>,
) => ({
  type: 'button' as const,
  'aria-pressed': picked === key,
  tabIndex: (picked ?? first) === key ? 0 : -1,
  onPointerEnter: (e: React.PointerEvent) =>
    e.pointerType === 'mouse' && setOver(key),
  onPointerLeave: () => setOver(null),
  onFocus: () => setOver(key),
  onBlur: () => setOver(null),
  onClick: () => pick(key),
});

/** What can be touched, and the days under the columns. */
function Days({
  w,
  money,
  plan,
  W,
  ground,
  H,
  on,
  picked,
  setOver,
  pick,
  rtl,
  phone,
}: Under & { H: number }) {
  const { t } = w;
  const { month } = money;
  return (
    <ol
      className="mn-groups"
      data-cut="days"
      aria-label={t.days}
      onKeyDown={(e) => walk(e, pick, picked)}
    >
      {plan.groups.map((g) => {
        const day = Number(g.key);
        if (day > month.upTo) return null;
        const s = sumsOf(month, { day });
        const lit = on === g.key;
        return (
          <li
            key={g.key}
            style={{
              insetInlineStart: rtl ? W - g.x - g.w : g.x,
              inlineSize: g.w,
            }}
          >
            <button
              {...touch(g.key, plan.groups[0]!.key, { setOver, pick, picked })}
              aria-label={`${w.weekday(`${month.month}-${g.key.padStart(2, '0')}`)}. ${t.netHead} ${amount(s.net)}. ${t.gymHead} ${amount(s.gym)}. ${t.fee} ${amount(s.fee)}`}
              style={{
                insetBlockStart: phone ? 130 : 96,
                blockSize: H - (phone ? 130 : 96),
              }}
            />
            {lit ? (
              <b
                className="mn-top"
                dir="ltr"
                style={{ insetBlockStart: ground - g.up - 28 }}
              >
                {whole(s.net)}
              </b>
            ) : null}
            <span
              className="mn-under"
              data-quiet={
                (day % 5 !== 0 && day !== 1 && day !== month.upTo) || undefined
              }
              data-on={lit || undefined}
              data-beside={
                (phone && !lit && !!on && Math.abs(Number(on) - day) <= 2) ||
                undefined
              }
              style={{ insetBlockStart: ground + 8 + g.down }}
            >
              {day}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Names and amounts stand in columns, so the eye runs straight down; only the lengths differ. */
function Packs({
  w,
  money,
  plan,
  W,
  ground,
  on,
  picked,
  setOver,
  pick,
  rtl,
  phone,
  seam,
  panel,
  line,
  start,
}: Under & { seam: number; panel: number; line: number; start: number }) {
  const { t } = w;
  const { month } = money;
  /** From the page's starting side. */
  const cutAt = rtl ? W - seam : seam;
  const past = Math.max(...plan.groups.map((g) => g.rest!));
  return (
    <ol
      className="mn-groups"
      data-cut="packs"
      aria-label={t.packs}
      onKeyDown={(e) => walk(e, pick, picked)}
    >
      {plan.groups.map((g) => {
        const pack = month.packs.find((x) => x.id === g.key)!;
        const s = sumsOf(month, { pack: g.key });
        const tall = g.tall!;
        const y = ground - g.up - line;
        return (
          <li
            key={g.key}
            data-dim={(on !== null && on !== g.key) || undefined}
            style={{
              insetBlockStart: y,
              blockSize: tall + line,
              insetInlineStart: 0,
              inlineSize: panel,
            }}
          >
            <button
              {...touch(g.key, plan.groups[0]!.key, { setOver, pick, picked })}
              aria-label={`${pack.name}. ${t.netHead} ${amount(s.net)}. ${t.gymHead} ${amount(s.gym)}. ${t.fee} ${amount(s.fee)}`}
            />
            <span
              className="mn-row"
              style={{
                insetInlineStart: start,
                inlineSize: phone ? cutAt - start - 6 : 334,
                blockSize: phone ? line : tall,
              }}
            >
              <bdi>{pack.name}</bdi>
              <b dir="ltr">{whole(s.gym)}</b>
            </span>
            <span
              className="mn-row"
              data-k="fee"
              style={
                phone
                  ? { insetInlineStart: cutAt + 6, blockSize: line }
                  : { insetInlineStart: cutAt + past + 12, blockSize: tall }
              }
            >
              <b dir="ltr">{whole(s.fee)}</b>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
