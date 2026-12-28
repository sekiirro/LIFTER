'use client';

/** The drawing itself: the lit body on its panel, the outlines beside it, and the words that stand on their pieces. */
import { ArrowUp } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useCallback, useId, useMemo, useRef, useState } from 'react';
import { openTotal, sumsOf, type Money } from '../model';
import { amount, whole, type Words } from '../words';
import { useIso, useWidth } from './bits';
import { Bodies, piecesOf, planOf, seamAt, seams, type Cut, type Place, type Plan } from './pieces';

const CUTS = ['whole', 'packs', 'days'] as const;
/** Speed of the pieces, and the time between the first and the last one to leave. */
const PULL = 11.5;
const WAVE = 0.24;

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
};
export function Stage(p: Props) {
  const [host, W] = useWidth<HTMLElement>();
  const phone = W < 760;
  return (
    <section className="mn-stage" ref={host}>
      {W ? <Drawing {...p} W={W} phone={phone} key={phone ? 'phone' : 'desk'} /> : null}
    </section>
  );
}

/** Where everything stands. The same drawing on both; only the measures differ. */
const measures = (W: number, phone: boolean) => {
  if (phone)
    return {
      panel: W, open: 0, openW: W, start: 18, end: 18, H: 410, all: 596,
      ground: 292, slab: 76, room: 150, line: 21, drop: 100, row: [0, 146, 246], rowY: 66, hero: 74, openGround: 552,
    };
  const openW = Math.min(372, W * 0.25);
  return {
    panel: W - openW - 28, open: W - openW, openW, start: 36, end: 68, H: 468, all: 468,
    ground: 380, slab: 104, room: 250, line: 0, drop: 46, row: [0, 330, 520], rowY: 22, hero: 168, openGround: 380,
  };
};

function Drawing({ w, money, cut, choose, labels, on, picked, setOver, pick, W, phone }: Props & { W: number; phone: boolean }) {
  const { t, rtl, monthName } = w;
  const { month, open } = money;
  const id = useId().replace(/:/g, '');
  const still = !!useReducedMotion();
  const [near, setNear] = useState<Cut | null>(null);
  const all = useMemo(() => sumsOf(month), [month]);
  const m = useMemo(() => measures(W, phone), [W, phone]);
  const { ground, slab, panel } = m;
  const top = ground - slab;
  const place: Place = useMemo(
    () => ({
      left: rtl ? W - panel + m.end : m.start,
      width: panel - m.start - m.end,
      slab,
      room: m.room,
      line: m.line,
      drop: m.drop,
      rtl,
    }),
    [W, panel, rtl, m, slab],
  );
  const pieces = useMemo(() => piecesOf(month), [month]);
  const plans = useMemo(() => {
    const make = (c: Cut, lying: 'packs' | 'days') => planOf(month, pieces, c, lying, place);
    return {
      packs: make('packs', 'packs'),
      days: make('days', 'days'),
      wholepacks: make('whole', 'packs'),
      wholedays: make('whole', 'days'),
    };
  }, [month, pieces, place]);
  const plan = cut === 'whole' ? plans.wholepacks : plans[cut];
  const seam = seamAt(month, place);

  /* ---- the moving part */
  const bodies = useRef<Bodies>(null);
  const was = useRef<{ cut: Cut; lying: 'packs' | 'days' }>({ cut: 'whole', lying: 'packs' });
  /** What it opens into once it lies: days never fly into packages, they lie down first and are cut anew. */
  const then = useRef<(() => void) | null>(null);
  const frame = useRef(0);
  const refs = useRef<Record<string, SVGPathElement | null>>({});
  const light = useRef<SVGLinearGradientElement>(null);
  /** 0: the light comes from the cut. 1: from above. */
  const tilt = useRef(0);
  const lit = useRef<string | null>(null);
  const paint = useCallback(() => {
    const b = bodies.current;
    if (!b) return;
    const key = lit.current;
    const mine = (x: { day: number; pack: string }) =>
      key !== null && (x.pack === key || String(x.day) === key);
    for (const kind of ['gym', 'fee', 'back'] as const) {
      refs.current[kind]?.setAttribute('d', b.draw(ground, (x) => x.kind === kind && !mine(x)));
      refs.current[`${kind}-on`]?.setAttribute('d', b.draw(ground, (x) => x.kind === kind && mine(x)));
    }
    const k = tilt.current;
    const g = light.current;
    if (g) {
      const { left, width } = place;
      const mix = (a: number, z: number) => a + (z - a) * k;
      g.setAttribute('x1', String(mix(seam, left + width / 2)));
      g.setAttribute('x2', String(mix(rtl ? left + width : left, left + width / 2)));
      g.setAttribute('y1', String(mix(ground - slab / 2, ground - m.room)));
      g.setAttribute('y2', String(mix(ground - slab / 2, ground)));
    }
  }, [place, rtl, seam, ground, slab, m]);
  const run = useCallback(() => {
    cancelAnimationFrame(frame.current);
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (then.current && bodies.current!.near(3)) {
        then.current();
        then.current = null;
      }
      const goal = was.current.cut === 'days' && !then.current ? 1 : 0;
      tilt.current += (goal - tilt.current) * (1 - Math.exp(-dt * 7));
      const busy = bodies.current!.step(dt, then.current ? PULL * 1.7 : PULL);
      if (Math.abs(goal - tilt.current) < 0.002) tilt.current = goal;
      paint();
      if (busy || then.current || tilt.current !== goal) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, [paint]);

  /* Another width or another month: at once. */
  useIso(() => {
    const b = (bodies.current ??= new Bodies(pieces));
    const now = was.current;
    then.current = null;
    b.set(now.cut === 'whole' ? plans[`whole${now.lying}`] : plans[now.cut]);
    tilt.current = now.cut === 'days' ? 1 : 0;
    paint();
    return () => cancelAnimationFrame(frame.current);
  }, [plans, pieces, paint]);

  useIso(() => {
    const b = bodies.current!;
    const from = was.current;
    if (from.cut === cut) return;
    const lying = cut === 'whole' ? from.lying : cut;
    was.current = { cut, lying };
    then.current = null;
    const to: Plan = cut === 'whole' ? plans[`whole${lying}`] : plans[cut];
    if (still) {
      b.set(to);
      tilt.current = cut === 'days' ? 1 : 0;
      paint();
      return;
    }
    const send = (next: Plan, wave: number, late: number) =>
      b.send(next, (x, i) => {
        /* By day it opens from the cut towards the far end, and LIFTER's parts leave once the columns have begun to stand. */
        if (cut === 'packs') {
          const n = next.groups.findIndex((g) => g.key === x.pack);
          return n < 0 ? 0 : n * wave * 0.16;
        }
        const at = (next.boxes[i]!.x - place.left) / place.width;
        return (rtl ? at : 1 - at) * wave + (x.kind === 'gym' ? 0 : late);
      });
    const openUp = () => {
      /* The lying body is divided anew. It looks the same. */
      if (lying !== from.lying) b.set(plans[`whole${lying}`]);
      send(to, WAVE, 0.09);
    };
    if (cut === 'whole') send(to, 0.08, 0);
    else if (from.cut === 'whole') openUp();
    else {
      send(plans[`whole${from.lying}`], 0.04, 0);
      then.current = openUp;
    }
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cut]);

  useIso(() => {
    /* The last one stays apart while the others come back, or it would jump. */
    if (on !== null) lit.current = on;
    paint();
  }, [on, paint]);

  /* ---- the words */
  const chosen =
    on === null ? all : cut === 'days' ? sumsOf(month, { day: Number(on) }) : cut === 'packs' ? sumsOf(month, { pack: on }) : all;
  const by = near && near !== 'whole' && cut === 'whole' ? near : null;
  const cuts = useMemo(
    () => ({ packs: seams(month, 'packs', place), days: seams(month, 'days', place) }),
    [month, place],
  );
  const lying = plans.wholepacks.groups;
  const part = (k: string) => lying.find((g) => g.key === k);
  const [gym, fee, back] = [part('gym'), part('fee'), part('back')];
  /** Distance from the side the page starts on. */
  const from = (g: { x: number; w: number } | undefined) => (g ? (rtl ? W - g.x - g.w : g.x) : 0);
  const k = all.gym > 0 ? gym!.w / all.gym : 0;
  const endOf = panel - m.end;
  const says = [
    { k: 'gym', label: t.gym, n: chosen.gym, lie: [from(gym), phone ? m.hero : top - m.hero] },
    { k: 'fee', label: t.fee, n: chosen.fee, lie: phone ? [endOf - 98, ground + 14] : [from(fee), top - 70] },
    ...(all.back
      ? [{ k: 'back', label: t.back, n: chosen.back, lie: phone ? [endOf - 220, ground + 14] : [from(back) - 64, top - 148] }]
      : []),
  ];

  /* On the same scale, one after another, away from the month. */
  const pots = [
    { key: 'late', ...open.late, label: t.late },
    { key: 'coming', ...open.coming, label: t.coming },
    { key: 'undated', ...open.undated, label: t.undated },
  ].filter((x) => x.minor > 0);
  const openAt = m.open + (phone ? m.start : 0);
  const hollow = pots.map((x, i) => {
    const before = pots.slice(0, i).reduce((a, y) => a + Math.max(4, y.minor * k) + 8, 0);
    const wide = Math.max(4, x.minor * k);
    const start = openAt + before;
    return { ...x, start, wide, x: rtl ? W - start - wide : start };
  });
  const potTop = m.openGround - slab;

  return (
    <div className="mn-draw" style={{ blockSize: m.all }} data-small={phone || undefined}>
      <div className="mn-panel" style={{ inlineSize: panel, blockSize: m.H }}>
        <i
          className="mn-glow"
          style={{
            transform: `translate(${(cut === 'days' ? place.left + place.width / 2 : seam) - (W - panel) * (rtl ? 1 : 0) - 330}px, ${(cut === 'whole' ? top + slab / 2 : cut === 'packs' ? ground + (m.drop - m.room) / 2 : ground) - 330}px)`,
          }}
        />
      </div>
      <div className="mn-top-row" style={{ inlineSize: panel }}>
        {month.before && !phone ? (
          <p className="mn-against" data-hide={cut !== 'whole' || undefined}>
            <ArrowUp size={17} strokeWidth={2.4} aria-hidden data-less={all.net < month.before.total || undefined} />
            {(all.net < month.before.total ? t.less : t.more)(
              amount(Math.abs(all.net - month.before.total)),
              monthName(month.before.month),
            )}
          </p>
        ) : null}
        <div className="mn-cuts" role="group" aria-label={t.cut} data-tour="wo-reports-tabs">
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

      <svg width={W} height={m.all} aria-hidden data-on={(on !== null && cut !== 'whole') || undefined}>
        <defs>
          <linearGradient id={`${id}l`} ref={light} gradientUnits="userSpaceOnUse">
            <stop offset="0" className="mn-s1" />
            <stop offset="0.3" className="mn-s2" />
            <stop offset="1" className="mn-s3" />
          </linearGradient>
          <linearGradient id={`${id}s`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={top} y2={ground}>
            <stop offset="0" stopColor="#fff" stopOpacity="0.2" />
            <stop offset="0.03" stopColor="#fff" stopOpacity="0.07" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.14" />
          </linearGradient>
          <linearGradient id={`${id}c`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={ground - m.room - 14} y2={ground + m.drop + 6}>
            <stop offset="0" className="mn-s1" stopOpacity="0" />
            <stop offset="0.2" className="mn-s1" />
            <stop offset="0.8" className="mn-s1" />
            <stop offset="1" className="mn-s1" stopOpacity="0" />
          </linearGradient>
          <pattern id={`${id}h`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" className="mn-h1" />
            <rect width="2" height="6" className="mn-h2" />
          </pattern>
        </defs>
        <line className="mn-ground" data-hide={cut === 'packs' || undefined} x1={place.left - 12} x2={place.left + place.width + 12} y1={ground + 0.5} y2={ground + 0.5} />
        <line className="mn-cutline" data-on={cut === 'packs' || undefined} stroke={`url(#${id}c)`} x1={seam} x2={seam + 0.01} y1={ground - m.room - 14} y2={ground + m.drop + 6} />
        <g className="mn-rest">
          <path ref={(e) => void (refs.current.gym = e)} fill={`url(#${id}l)`} />
          <path ref={(e) => void (refs.current.fee = e)} fill={`url(#${id}h)`} />
          <path ref={(e) => void (refs.current.back = e)} className="mn-gone" />
        </g>
        <path ref={(e) => void (refs.current['gym-on'] = e)} fill={`url(#${id}l)`} />
        <path ref={(e) => void (refs.current['fee-on'] = e)} fill={`url(#${id}h)`} />
        <path ref={(e) => void (refs.current['back-on'] = e)} className="mn-gone" />
        {gym && all.gym > 0 ? (
          <rect className="mn-sheen" data-hide={cut !== 'whole' || undefined} x={gym.x} y={top} width={gym.w} height={slab} fill={`url(#${id}s)`} />
        ) : null}
        {(['packs', 'days'] as const).map((c) => (
          <path key={c} className="mn-seam" data-on={by === c || undefined} d={cuts[c].map((x) => `M${x.toFixed(1)} ${top}v${slab}`).join('')} />
        ))}
        {hollow.map((x) => (
          <rect
            key={x.key}
            className="mn-hollow"
            data-k={x.key}
            x={x.x + 0.75}
            y={potTop + 0.75}
            width={Math.max(2.5, x.wide - 1.5)}
            height={slab - 1.5}
            rx={x.wide > 12 ? 5 : 1.5}
          />
        ))}
      </svg>

      {/* The measures under the length */}
      <div className="mn-measures" aria-hidden={cut !== 'whole'}>
        {phone ? (
          <p className="mn-measure" style={{ insetInlineStart: from(gym), inlineSize: place.width, insetBlockStart: ground + 78 }}>
            <span>
              {t.paid} <b dir="ltr">{whole(all.paid)}</b>
            </span>
          </p>
        ) : (
          <>
            <p className="mn-measure" style={{ insetInlineStart: from(gym), inlineSize: (gym?.w ?? 0) + (fee?.w ?? 0) + 10, insetBlockStart: ground + 14 }}>
              <span>
                {t.net(monthName(month.month))} <b dir="ltr">{whole(all.net)}</b>
              </span>
            </p>
            <p className="mn-measure" style={{ insetInlineStart: from(gym), inlineSize: place.width, insetBlockStart: ground + 46 }}>
              <span>
                {t.paid} <b dir="ltr">{whole(all.paid)}</b>
              </span>
            </p>
          </>
        )}
      </div>

      {says.map((s, i) => {
        const [x, y] = cut === 'whole' ? s.lie : [m.start + m.row[i]!, m.rowY];
        return (
          <div key={s.k} className="mn-say" data-k={s.k} style={{ transform: `translate(${rtl ? -x! : x}px, ${y}px)` }}>
            <span>{phone && s.k === 'gym' && cut !== 'whole' ? t.gymHead : s.label}</span>
            <b dir="ltr">
              {whole(s.n)}
              {s.k === 'gym' ? <small> EGP</small> : null}
            </b>
            {s.k === 'gym' ? <em>{t.before}</em> : null}
          </div>
        );
      })}
      {back && !phone ? (
        <i className="mn-lead" data-hide={cut !== 'whole' || undefined} style={{ insetInlineStart: from(back) + back.w / 2, insetBlockStart: top - 94, blockSize: 88 }} />
      ) : null}

      {/* Not in the month */}
      <div className="mn-not" style={{ insetInlineStart: openAt, insetBlockStart: phone ? m.H + 14 : 22 }}>
        <span>{t.out}</span>
        <b dir="ltr">
          {whole(openTotal(open))}
          <small> EGP</small>
        </b>
        {phone ? null : <em>{t.outSay}</em>}
      </div>
      {hollow.map((x, i) => (
        <p
          key={x.key}
          className="mn-pot"
          data-k={x.key}
          style={{
            insetInlineStart: phone ? openAt + [0, 100, 210][i]! : x.start,
            insetBlockStart: phone ? m.openGround + 6 : x.key === 'late' ? top - 62 : ground + 14,
          }}
        >
          <span>{x.label}</span>
          <b dir="ltr">{whole(x.minor)}</b>
        </p>
      ))}

      {cut === 'days' ? <Days {...{ w, money, plan, W, ground, H: m.H, on, picked, setOver, pick, rtl, phone }} /> : null}
      {cut === 'packs' ? <Packs {...{ w, money, plan, W, ground, on, picked, setOver, pick, rtl, phone, seam, panel, line: m.line, start: m.start }} /> : null}
    </div>
  );
}

type Under = Pick<Props, 'w' | 'money' | 'on' | 'picked' | 'setOver' | 'pick'> & {
  plan: Plan;
  W: number;
  ground: number;
  rtl: boolean;
  phone: boolean;
};
const touch = (key: string, { setOver, pick, picked }: Pick<Props, 'setOver' | 'pick' | 'picked'>) => ({
  type: 'button' as const,
  'aria-pressed': picked === key,
  onPointerEnter: (e: React.PointerEvent) => e.pointerType === 'mouse' && setOver(key),
  onPointerLeave: () => setOver(null),
  onFocus: () => setOver(key),
  onBlur: () => setOver(null),
  onClick: () => pick(key),
});

/** What can be touched, and the days under the columns. */
function Days({ w, money, plan, W, ground, H, on, picked, setOver, pick, rtl, phone }: Under & { H: number }) {
  const { t } = w;
  const { month } = money;
  return (
    <ol className="mn-groups" data-cut="days" aria-label={t.days}>
      {plan.groups.map((g) => {
        const day = Number(g.key);
        if (day > month.upTo) return null;
        const s = sumsOf(month, { day });
        const lit = on === g.key;
        return (
          <li key={g.key} style={{ insetInlineStart: rtl ? W - g.x - g.w : g.x, inlineSize: g.w }}>
            <button
              {...touch(g.key, { setOver, pick, picked })}
              aria-label={`${w.weekday(`${month.month}-${g.key.padStart(2, '0')}`)}. ${t.netHead} ${amount(s.net)}. ${t.gymHead} ${amount(s.gym)}. ${t.fee} ${amount(s.fee)}`}
              style={{ insetBlockStart: phone ? 130 : 96, blockSize: H - (phone ? 130 : 96) }}
            />
            {lit ? (
              <b className="mn-top" dir="ltr" style={{ insetBlockStart: ground - g.up - 28 }}>
                {whole(s.net)}
              </b>
            ) : null}
            <span className="mn-under" data-quiet={(day % 5 !== 0 && day !== 1 && day !== month.upTo) || undefined} data-on={lit || undefined} style={{ insetBlockStart: ground + 8 + g.down }}>
              {day}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Names on their rows: inside where they fit, beyond the end where they don't. */
function Packs({ w, money, plan, W, ground, on, picked, setOver, pick, rtl, phone, seam, panel, line, start }: Under & { seam: number; panel: number; line: number; start: number }) {
  const { t } = w;
  const { month } = money;
  /** From the page's starting side. */
  const cutAt = rtl ? W - seam : seam;
  return (
    <ol className="mn-groups" data-cut="packs" aria-label={t.packs}>
      {plan.groups.map((g) => {
        const pack = month.packs.find((x) => x.id === g.key)!;
        const s = sumsOf(month, { pack: g.key });
        const tall = g.tall!;
        const inside = !phone && g.gym! > 440;
        const y = ground - g.up - line;
        return (
          <li key={g.key} data-dim={(on !== null && on !== g.key) || undefined} style={{ insetBlockStart: y, blockSize: tall + line, insetInlineStart: 0, inlineSize: panel }}>
            <button
              {...touch(g.key, { setOver, pick, picked })}
              aria-label={`${pack.name}. ${t.netHead} ${amount(s.net)}. ${t.gymHead} ${amount(s.gym)}. ${t.fee} ${amount(s.fee)}`}
            />
            <span
              className="mn-row"
              data-in={inside || undefined}
              style={
                phone
                  ? { insetInlineStart: start, inlineSize: cutAt - start - 6, blockSize: line }
                  : inside
                    ? { insetInlineStart: cutAt - g.gym! - 5, inlineSize: g.gym!, blockSize: tall }
                    : { insetInlineEnd: panel - cutAt + g.gym! + 18, blockSize: tall }
              }
            >
              <bdi>{pack.name}</bdi>
              <b dir="ltr">{whole(s.gym)}</b>
            </span>
            <span className="mn-row" data-k="fee" style={phone ? { insetInlineStart: cutAt + 6, blockSize: line } : { insetInlineStart: cutAt + g.rest! + 10, blockSize: tall }}>
              <b dir="ltr">{whole(s.fee)}</b>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
