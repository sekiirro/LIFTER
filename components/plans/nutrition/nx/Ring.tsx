'use client';

/*
 * The day as two drawings that never mean the same thing. The thick closed ring is what the calories are made of. The
 * open gauge of ticks around it is how far the day has gone towards its target.
 */
import { animate, motionValue, useReducedMotion } from 'motion/react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Macros } from '../../../../lib/nutrition-lab/types';
import { MACROS, macroShares } from './foods-ui';
import { OUT, travel } from './move';
import { useLab } from './store';
import { cx, Sky } from './ui';

export type MacroKey = (typeof MACROS)[number]['key'];

const TAU = Math.PI * 2;
const at = (c: number, r: number, a: number) =>
  `${(c + r * Math.sin(a)).toFixed(2)} ${(c - r * Math.cos(a)).toFixed(2)}`;

/** A piece of a ring with softened corners. Angles in radians from the top, clockwise. */
export function piece(
  c: number,
  r0: number,
  r1: number,
  from: number,
  to: number,
  soft: number,
) {
  const span = to - from;
  if (span <= 0.0005) return '';
  const q = Math.max(0.01, Math.min(soft, (r1 - r0) / 2, (span * r0) / 2.05));
  const o1 = Math.asin(q / (r1 - q));
  const o0 = Math.asin(q / (r0 + q));
  const e1 = Math.sqrt((r1 - q) ** 2 - q * q);
  const e0 = Math.sqrt((r0 + q) ** 2 - q * q);
  const big1 = span - 2 * o1 > Math.PI ? 1 : 0;
  const big0 = span - 2 * o0 > Math.PI ? 1 : 0;
  const p = (r: number, a: number) => at(c, r, a);
  const s = q.toFixed(2);
  return (
    `M${p(e1, from)}A${s} ${s} 0 0 1 ${p(r1, from + o1)}` +
    `A${r1} ${r1} 0 ${big1} 1 ${p(r1, to - o1)}A${s} ${s} 0 0 1 ${p(e1, to)}` +
    `L${p(e0, to)}A${s} ${s} 0 0 1 ${p(r0, to - o0)}` +
    `A${r0} ${r0} 0 ${big0} 0 ${p(r0, from + o0)}A${s} ${s} 0 0 1 ${p(e0, from)}Z`
  );
}

/** All the way round there are no ends to soften, so there is no seam to see. */
const hoop = (c: number, r0: number, r1: number) => {
  const turn = (r: number, way: 0 | 1) =>
    `M${c} ${c - r}A${r} ${r} 0 1 ${way} ${c} ${c + r}A${r} ${r} 0 1 ${way} ${c} ${c - r}Z`;
  return turn(r1, 1) + turn(r0, 0);
};

/* ---- The day ---------------------------------------------------------------------------------------- */

const C = 120;
const INNER = 63;
const OUTER = 86;
const LIFT = 5;
const TICKS = 64;
const SWEEP = Math.PI * 1.5;
const FROM = -SWEEP / 2;
const STILL = new Set<string>();

export function DayRing({
  macros,
  target,
  lens,
  onLens,
  onPin,
  meal,
  was,
  id,
  bare,
  children,
}: {
  macros: Macros;
  target: number | null;
  /** The macro being looked at: hovered, or kept by a press. */
  lens: MacroKey | null;
  onLens: (key: MacroKey | null) => void;
  onPin: (key: MacroKey) => void;
  /** Where one meal stands along the day, in calories, while it is pointed at. */
  meal: { from: number; to: number } | null;
  /** Where the day stood before a suggestion that is still being looked at, in calories. */
  was?: number | null;
  /** The drawing happens once for each day that is opened. */
  id: string;
  /** Only what it is made of: there is no target to go to, so no gauge. */
  bare?: boolean;
  children?: ReactNode;
}) {
  const calm = useReducedMotion();
  const mark = useId();
  const paths = useRef<(SVGPathElement | null)[]>([]);
  const shares = macroShares(macros);
  const some = macros.kcal > 0;
  const breath = useLab((s) => s.breath);
  const [move] = useState(() => ({
    a: motionValue(shares[0]!),
    b: motionValue(shares[0]! + shares[1]!),
    grow: motionValue(some && STILL.has(id) ? 1 : 0),
    lift: [motionValue(0), motionValue(0), motionValue(0)] as const,
  }));

  useLayoutEffect(() => {
    let frame = 0;
    const draw = () => {
      frame = 0;
      const turn = move.grow.get() * TAU;
      const cut = [0, move.a.get(), move.b.get(), 1];
      const gap = 1.6 / ((INNER + OUTER) / 2);
      for (let i = 0; i < 3; i++) {
        const from = cut[i]! * turn;
        const to = cut[i + 1]! * turn;
        const lift = move.lift[i]!.get();
        const [r0, r1] = [INNER - lift * 1.5, OUTER + lift * LIFT];
        paths.current[i]?.setAttribute(
          'd',
          to - from > TAU - 0.002
            ? hoop(C, r0, r1)
            : piece(C, r0, r1, from + gap, to - gap, 6),
        );
      }
    };
    draw();
    const ask = () => {
      frame ||= requestAnimationFrame(draw);
    };
    const stops = [move.a, move.b, move.grow, ...move.lift].map((value) =>
      value.on('change', ask),
    );
    return () => {
      cancelAnimationFrame(frame);
      stops.forEach((stop) => stop());
    };
  }, [move]);

  const [a, b] = [shares[0]!, shares[0]! + shares[1]!];
  useEffect(() => {
    /* An empty day has nothing to be made of: what was there closes up, and the ring is only its channel. */
    if (!some) {
      if (calm) return move.grow.jump(0);
      const run = animate(move.grow, 0, { duration: 0.36, ease: OUT });
      return () => run.stop();
    }
    if (calm) return move.grow.jump(1);
    if (move.grow.get() === 1) return;
    const run = animate(move.grow, 1, { duration: 0.72, ease: OUT });
    // Only a drawing that was seen counts as drawn.
    void run.then(() => STILL.add(id));
    return () => run.stop();
  }, [id, calm, move, some]);
  useEffect(() => {
    if (!some) return;
    if (calm || move.grow.get() < 0.02) {
      move.a.jump(a);
      move.b.jump(b);
      return;
    }
    const runs = [animate(move.a, a, travel), animate(move.b, b, travel)];
    return () => runs.forEach((run) => run.stop());
  }, [a, b, some, calm, move]);
  useEffect(() => {
    const runs = MACROS.map((macro, i) =>
      animate(move.lift[i]!, lens === macro.key ? 1 : 0, {
        type: 'spring',
        visualDuration: calm ? 0 : 0.22,
        bounce: 0.12,
      }),
    );
    return () => runs.forEach((run) => run.stop());
  }, [lens, calm, move]);

  /* Under the target the end of the gauge is the target. Over it, the gauge ends where the day is. */
  const goal = target ?? 0;
  const end = Math.max(goal, macros.kcal, 1);
  const on = goal ? (macros.kcal / end) * TICKS : 0;
  const line = goal ? (goal / end) * TICKS : TICKS;
  const ticks = useMemo(
    () =>
      Array.from({ length: TICKS }, (_, i) => {
        const angle = FROM + (SWEEP * (i + 0.5)) / TICKS;
        return { a: at(C, 101, angle), b: at(C, 111, angle) };
      }),
    [],
  );
  const aim = FROM + (SWEEP * line) / TICKS;
  /* The first time it fills from its start. After that only the ticks between the old place and the new one answer. */
  const [sweep, setSweep] = useState({ from: 0, to: on });
  if (sweep.to !== on) setSweep({ from: sweep.to, to: on });
  const spoke = (r0: number, r1: number, angle: number) =>
    `M${at(C, r0, angle)}L${at(C, r1, angle)}`;
  return (
    <div
      className="nx-dial"
      data-lens={lens ?? undefined}
      data-empty={!some || undefined}
      data-meal={meal ? '' : undefined}
    >
      <svg
        viewBox={bare ? `${C - 93} ${C - 93} 186 186` : '0 0 240 240'}
        aria-hidden
      >
        <defs>
          {MACROS.map((macro) => (
            <radialGradient
              key={macro.key}
              id={`${mark}${macro.key}`}
              gradientUnits="userSpaceOnUse"
              cx={C}
              cy={C}
              r={OUTER + LIFT}
            >
              <stop
                offset={INNER / (OUTER + LIFT)}
                className="nx-dial-in"
                data-macro={macro.key}
              />
              <stop offset="1" className="nx-dial-out" data-macro={macro.key} />
            </radialGradient>
          ))}
        </defs>
        <g className="nx-dial-ticks" data-goal={goal ? '' : undefined}>
          {(bare ? [] : ticks).map((tick, i) => {
            const kcal = ((i + 0.5) / TICKS) * end;
            const lit = i + 0.5 <= on;
            return (
              <path
                key={i}
                d={`M${tick.a}L${tick.b}`}
                data-lit={lit || undefined}
                data-over={(lit && i + 0.5 > line) || undefined}
                data-meal={
                  (meal && kcal >= meal.from && kcal < meal.to) || undefined
                }
                style={{
                  transitionDelay: `${Math.min(320, sweep.from ? Math.abs(i - sweep.from) * 14 : Math.min(i, on) * 5)}ms`,
                }}
              />
            );
          })}
        </g>
        <circle
          className="nx-dial-track"
          cx={C}
          cy={C}
          r={(INNER + OUTER) / 2}
          strokeWidth={OUTER - INNER}
        />
        {[INNER, OUTER].map((r) => (
          <circle key={r} className="nx-dial-rim" cx={C} cy={C} r={r} />
        ))}
        {MACROS.map((macro, i) => (
          <path
            key={macro.key}
            ref={(node) => {
              paths.current[i] = node;
            }}
            className="nx-dial-part"
            data-macro={macro.key}
            data-off={(lens && lens !== macro.key) || undefined}
            fill={`url(#${mark}${macro.key})`}
            onPointerEnter={(event) =>
              event.pointerType === 'mouse' && onLens(macro.key)
            }
            onPointerLeave={() => onLens(null)}
            onClick={() => onPin(macro.key)}
          />
        ))}
      </svg>
      {/* A slow breath over the gauge. The ticks never move: soft patches of the card's own colour pass over them, and
          only those turn, so it costs the page nothing. The target and a meal that is pointed at stand above it. */}
      {!bare && some && breath && (
        <span className="nx-dial-breath" aria-hidden>
          <i />
          <i />
        </span>
      )}
      {goal > 0 && !bare && (
        <svg className="nx-dial-top" viewBox="0 0 240 240" aria-hidden>
          {was !== null && was !== undefined && was > 0 && (
            <path
              className="nx-dial-was"
              d={spoke(98, 114, FROM + SWEEP * Math.min(1, was / end))}
            />
          )}
          <path className="nx-dial-aim" d={spoke(97, 117, aim)} />
        </svg>
      )}
      <div className="nx-dial-mid">{children}</div>
    </div>
  );
}

/* ---- Small rings ------------------------------------------------------------------------------------ */

/** The same two meanings, small: colours are what it is made of, how far it goes round is the target. */
export function Ring({
  macros,
  target,
  size,
  width,
  children,
  label,
  className,
}: {
  macros: Macros;
  target: number | null;
  size: number;
  width: number;
  children?: ReactNode;
  label: string;
  className?: string;
}) {
  const r = (size - width) / 2;
  const length = TAU * r;
  const ratio =
    target && target > 0 ? macros.kcal / target : macros.kcal > 0 ? 1 : 0;
  const lap = Math.min(1, ratio);
  const shares = macroShares(macros);
  const gap = 2 / length;
  const arcs = MACROS.map((macro, i) => {
    const from = shares.slice(0, i).reduce((sum, x) => sum + x, 0) * lap;
    const part = shares[i]! * lap;
    const cut = part > gap * 2 && part < 0.995 ? gap : 0;
    return { key: macro.key, from: from + cut / 2, part: part - cut };
  });
  return (
    <div
      className={cx('nx-ring', className)}
      style={{ inlineSize: size, blockSize: size }}
    >
      <svg
        viewBox={`0 0 ${size} ${size}`}
        {...(label
          ? { role: 'img', 'aria-label': label }
          : { 'aria-hidden': true })}
      >
        <circle
          className="nx-ring-track"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={width}
        />
        {arcs.map((arc) => (
          <circle
            key={arc.key}
            className="nx-ring-arc"
            data-macro={arc.key}
            cx={size / 2}
            cy={size / 2}
            r={r}
            strokeWidth={width}
            style={{
              strokeDasharray: `${Math.max(0, arc.part) * length} ${length}`,
              strokeDashoffset: -arc.from * length,
            }}
          />
        ))}
      </svg>
      <div className="nx-ring-in">{children}</div>
    </div>
  );
}

/** One meal's own mix, with its mark in the middle. */
export function MealDonut({
  macros,
  name,
  size = 72,
}: {
  macros: Macros;
  name: { ar: string; en: string };
  size?: number;
}) {
  return (
    <Ring macros={macros} target={null} size={size} width={size / 8} label="">
      <Sky name={name} size={Math.round(size * 0.5)} />
    </Ring>
  );
}
