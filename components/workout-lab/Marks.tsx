'use client';

/* One set is one small upright mark, here and in every other place. Hollow ones are warm-ups. Later sets of the same
   muscle on the same day are fainter, because each one adds a little less. */
import { memo } from 'react';
import { CURVES } from '../../lib/workout-lab/engine';

/** How strongly the n-th set of a muscle on one day is drawn. Our own gentle scale over the model's direction. */
export const STRENGTH: readonly number[] = Array.from(
  { length: 24 },
  (_, i) => {
    const c = CURVES.pelland;
    const adds = i + 1 < c.length ? c[i + 1]! - c[i]! : 0.2;
    return Math.round(Math.max(0.36, Math.pow(adds, 0.72)) * 100) / 100;
  },
);
export const strengthAt = (n: number) =>
  STRENGTH[Math.min(STRENGTH.length - 1, Math.max(0, Math.floor(n)))]!;

export const Marks = memo(function Marks({
  warm = 0,
  work,
  was,
  before = 0,
  size = 'row',
  warmFirst = true,
  max = 84,
}: {
  warm?: number;
  work: number;
  /** How many there were before the change on show. */ was?: number;
  /** Sets of the same muscle earlier that day. */ before?: number;
  size?: 'row' | 'line' | 'big';
  warmFirst?: boolean;
  /** They stand closer together rather than leave their place. */ max?: number;
}) {
  const [w0, h, gap0] =
    size === 'big' ? [5, 24, 4] : size === 'row' ? [4, 18, 3] : [2.5, 11, 2];
  const shown = Math.max(work, was ?? 0);
  const total = (warmFirst ? warm : 0) + shown;
  if (!total) return null;
  const squeeze = Math.min(1, (max - 3) / (total * (w0 + gap0)));
  const w = w0 * Math.max(0.45, squeeze),
    gap = gap0 * squeeze;
  const width = total * (w + gap) - gap + (warm && warmFirst ? 3 : 0);
  return (
    <svg
      className="ec-marks"
      data-size={size}
      width={width}
      height={h}
      viewBox={`0 0 ${width} ${h}`}
      aria-hidden
    >
      {warmFirst &&
        Array.from({ length: warm }, (_, i) => (
          <rect
            key={`w${i}`}
            className="ec-warm"
            x={i * (w + gap) + 0.6}
            y={h * 0.3}
            width={Math.max(0.6, w - 1.2)}
            height={h * 0.7 - 0.6}
            rx={Math.max(0.3, w / 2 - 0.6)}
          />
        ))}
      {Array.from({ length: shown }, (_, i) => {
        const x =
          (warmFirst && warm ? warm * (w + gap) + 3 : 0) + i * (w + gap);
        const state =
          was === undefined
            ? undefined
            : i >= was && i < work
              ? 'new'
              : i >= work
                ? 'gone'
                : undefined;
        return (
          <rect
            key={i}
            className="ec-mark"
            data-s={state}
            x={x}
            y={0}
            width={w}
            height={h}
            rx={w / 2}
            style={{ opacity: state ? undefined : strengthAt(before + i) }}
          />
        );
      })}
    </svg>
  );
});

/** A whole day in little: every set one upright mark, ten to a line. */
export const DayMarks = memo(function DayMarks({
  sets,
  per = 10,
  w = 2,
  h = 8,
  gap = 2,
  lines = 3,
}: {
  sets: number;
  per?: number;
  w?: number;
  h?: number;
  gap?: number;
  lines?: number;
}) {
  const n = Math.min(sets, per * lines);
  if (!n) return null;
  const rows = Math.ceil(n / per),
    width = Math.min(n, per) * (w + gap) - gap,
    height = rows * (h + gap + 1) - gap - 1;
  return (
    <svg
      className="ec-day-marks"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden
    >
      {Array.from({ length: n }, (_, i) => (
        <rect
          key={i}
          x={(i % per) * (w + gap)}
          y={Math.floor(i / per) * (h + gap + 1)}
          width={w}
          height={h}
          rx={w / 2}
        />
      ))}
    </svg>
  );
});
