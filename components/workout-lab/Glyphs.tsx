/* What the set mark does for sets, for the other three numbers. Each one draws the thing itself: how far along the reps
   are, how far a set stops from failure, how much of five minutes the rest takes. One ink, and the number stays beside it. */
import { memo } from 'react';
import type { Range } from '../../lib/workout-lab/types';

const H = 14,
  INK = 'currentColor';
const None = ({ w }: { w: number }) => (
  <svg
    className="ec-glyph"
    width={w}
    height={H}
    viewBox={`0 0 ${w} ${H}`}
    aria-hidden
  >
    <rect
      x={(w - 4) / 2}
      y={H / 2 - 0.75}
      width={4}
      height={1.5}
      rx={0.75}
      fill={INK}
      opacity={0.3}
    />
  </svg>
);

/** A line from 1 to 20 reps, or to two minutes of holding, and the stretch of it that is asked for: heavy work lies at the
    start, light work far along, and 8-12 is longer than 8-10. More than that runs off the end. It reads left to right,
    like the digits. */
export const RepsGlyph = memo(function RepsGlyph({
  range,
  timed,
  w = 38,
}: {
  range: Range | null;
  timed?: boolean;
  w?: number;
}) {
  if (!range) return <None w={w} />;
  /* Each rep is a piece of the line, so three reps are three pieces long. */
  const top = timed ? 120 : 20,
    half = timed ? 0 : 0.5,
    from = timed ? 0 : 0.5,
    x = (n: number) =>
      ((Math.min(top + half, Math.max(from, n)) - from) / (top + half - from)) *
      w;
  const wide = Math.max(3, x(range.max + half) - x(range.min - half)),
    a = Math.min(w - wide, x(range.min - half));
  return (
    <svg
      className="ec-glyph"
      width={w}
      height={H}
      viewBox={`0 0 ${w} ${H}`}
      aria-hidden
    >
      <rect
        x={0}
        y={6.4}
        width={w}
        height={1.2}
        rx={0.6}
        fill={INK}
        opacity={0.24}
      />
      <rect x={a} y={4.5} width={wide} height={5} rx={1} fill={INK} />
      {range.max > top && (
        <path
          d={`M${w + 2} 4.5l2.5 2.5-2.5 2.5`}
          fill="none"
          stroke={INK}
          strokeWidth={1.3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
});

/** The line on top is failure. Each mark is a set, and the gap above it is what stays in the tank. */
export const RirGlyph = memo(function RirGlyph({
  rir,
}: {
  rir: number | number[] | null;
}) {
  if (rir === null) return <None w={12} />;
  const list = (Array.isArray(rir) ? rir : [rir]).slice(0, 6),
    one = list.length === 1,
    w = one ? 12 : Math.max(12, list.length * 4 + 1);
  return (
    <svg
      className="ec-glyph"
      width={w}
      height={H}
      viewBox={`0 0 ${w} ${H}`}
      aria-hidden
    >
      <rect
        x={0}
        y={0.4}
        width={w}
        height={1.3}
        rx={0.65}
        fill={INK}
        opacity={0.45}
      />
      {list.map((r, i) => {
        const y = 1.7 + Math.min(3.3, r) * 3.2;
        return (
          <rect
            key={i}
            x={one ? w / 2 - 1.75 : 1 + i * 4}
            y={y}
            width={one ? 3.5 : 2.6}
            height={H - 0.3 - y}
            rx={Math.min(1.3, (H - 0.3 - y) / 2)}
            fill={INK}
          />
        );
      })}
    </svg>
  );
});

const R = 5.4,
  C = H / 2,
  FULL = 300;
/** A clock whose full turn is five minutes. */
export const RestGlyph = memo(function RestGlyph({
  rest,
}: {
  rest: number | null;
}) {
  if (rest === null) return <None w={H} />;
  const part = Math.min(1, rest / FULL),
    a = part * Math.PI * 2;
  return (
    <svg
      className="ec-glyph"
      width={H}
      height={H}
      viewBox={`0 0 ${H} ${H}`}
      aria-hidden
    >
      <circle
        cx={C}
        cy={C}
        r={R + 0.9}
        fill="none"
        stroke={INK}
        strokeWidth={1}
        opacity={0.3}
      />
      {rest > FULL ? (
        <circle
          cx={C}
          cy={C}
          r={R - 1}
          fill="none"
          stroke={INK}
          strokeWidth={2.6}
        />
      ) : part >= 1 ? (
        <circle cx={C} cy={C} r={R} fill={INK} />
      ) : (
        part > 0 && (
          <path
            d={`M${C} ${C}V${C - R}A${R} ${R} 0 ${part > 0.5 ? 1 : 0} 1 ${(C + R * Math.sin(a)).toFixed(2)} ${(C - R * Math.cos(a)).toFixed(2)}Z`}
            fill={INK}
          />
        )
      )}
    </svg>
  );
});
