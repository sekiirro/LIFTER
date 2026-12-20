/**
 * Bespoke dynamic SVG artwork & visualizations for Concept C — ELITE.
 * Ivory paper (var(--doc-color-f6f1e7)), double hairline gold frame (var(--doc-color-b08d57)), corner diamonds,
 * 100-tick nutrition medallion, and 7-spoke workout week dial.
 */
import { energySplit449 } from '../../../lib/documents/localization';
import type {
  MacroTargets,
  WorkoutDayData,
} from '../../../lib/documents/types';

export const ELITE_GOLD = 'var(--doc-color-b08d57)';
export const ELITE_INK = 'var(--doc-color-1e1d1b)';
export const ELITE_P = 'var(--doc-color-8e3b46)';
export const ELITE_C = 'var(--doc-color-b8893b)';
export const ELITE_F = 'var(--doc-color-4f6f6a)';

function polar(
  cx: number,
  cy: number,
  r: number,
  deg: number,
): [number, number] {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [
    Math.round((cx + r * Math.cos(rad)) * 100) / 100,
    Math.round((cy + r * Math.sin(rad)) * 100) / 100,
  ];
}

function arc(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
): string {
  const span = Math.min(359.4, Math.max(0.5, endDeg - startDeg));
  const [sx, sy] = polar(cx, cy, r, startDeg);
  const [ex, ey] = polar(cx, cy, r, startDeg + span);
  const large = span > 180 ? 1 : 0;
  return `M${sx} ${sy}A${r} ${r} 0 ${large} 1 ${ex} ${ey}`;
}

export function EliteFrameSvg() {
  return (
    <>
      <rect width="180" height="240" fill="var(--doc-color-f6f1e7)" />
      <rect
        x="7"
        y="7"
        width="166"
        height="226"
        fill="none"
        stroke={ELITE_GOLD}
        strokeWidth="0.25"
      />
      <rect
        x="8.6"
        y="8.6"
        width="162.8"
        height="222.8"
        fill="none"
        stroke={ELITE_GOLD}
        strokeWidth="0.12"
      />
      <path d="M7 5.4L8.6 7L7 8.6L5.4 7Z" fill={ELITE_GOLD} />
      <path d="M173 5.4L174.6 7L173 8.6L171.4 7Z" fill={ELITE_GOLD} />
      <path d="M7 231.4L8.6 233L7 234.6L5.4 233Z" fill={ELITE_GOLD} />
      <path d="M173 231.4L174.6 233L173 234.6L171.4 233Z" fill={ELITE_GOLD} />
    </>
  );
}

export function ElitePageBg() {
  return (
    <svg
      className="bg"
      viewBox="0 0 180 240"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <EliteFrameSvg />
    </svg>
  );
}

export function EliteNutritionCoverBg({ macros }: { macros: MacroTargets }) {
  const cx = 90;
  const cy = 134;
  const split = energySplit449(macros);
  const segs = [
    { pct: split.p, color: ELITE_P },
    { pct: split.c, color: ELITE_C },
    { pct: split.f, color: ELITE_F },
  ].filter((s) => s.pct > 0);
  let cursor = 0;

  return (
    <svg
      className="bg"
      viewBox="0 0 180 240"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <EliteFrameSvg />
      <g fill="none" stroke={ELITE_GOLD}>
        <circle cx={cx} cy={cy} r="44" strokeWidth="0.3" />
        <circle cx={cx} cy={cy} r="38.5" strokeWidth="0.12" />
        <circle cx={cx} cy={cy} r="29" strokeWidth="0.18" />
      </g>
      {Array.from({ length: 100 }, (_, i) => {
        const major = i % 10 === 0;
        const deg = (i / 100) * 360;
        const [x1, y1] = polar(cx, cy, 44.6, deg);
        const [x2, y2] = polar(cx, cy, major ? 47.4 : 46.0, deg);
        return (
          <line
            key={i}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={ELITE_GOLD}
            strokeWidth={major ? 0.3 : 0.15}
          />
        );
      })}
      {segs.map((seg, i) => {
        const sweep = (seg.pct / 100) * 360;
        const d = arc(cx, cy, 34, cursor + 2, cursor + sweep - 2);
        cursor += sweep;
        return (
          <path
            key={i}
            d={d}
            fill="none"
            stroke={seg.color}
            strokeWidth="2.4"
          />
        );
      })}
    </svg>
  );
}

export function EliteThinRing({
  macros,
  kcalLabel,
  kcalUnit,
}: {
  macros: MacroTargets;
  kcalLabel: string;
  kcalUnit: string;
}) {
  const split = energySplit449(macros);
  const segs = [
    { pct: split.p, color: ELITE_P },
    { pct: split.c, color: ELITE_C },
    { pct: split.f, color: ELITE_F },
  ].filter((s) => s.pct > 0);
  let cursor = 0;

  return (
    <figure className="fr" style={{ width: '30mm', height: '30mm' }}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle
          cx="50"
          cy="50"
          r="47.5"
          fill="none"
          stroke={ELITE_GOLD}
          strokeWidth="0.35"
        />
        <circle
          cx="50"
          cy="50"
          r="36"
          fill="none"
          stroke={ELITE_GOLD}
          strokeWidth="0.2"
        />
        {segs.map((seg, i) => {
          const sweep = (seg.pct / 100) * 360;
          const d = arc(50, 50, 42, cursor + 2, cursor + sweep - 2);
          cursor += sweep;
          return (
            <path
              key={i}
              d={d}
              fill="none"
              stroke={seg.color}
              strokeWidth="3.2"
            />
          );
        })}
      </svg>
      <figcaption>
        <b>
          <bdi dir="ltr" className="num">
            {kcalLabel}
          </bdi>
        </b>
        <span>{kcalUnit}</span>
      </figcaption>
    </figure>
  );
}

export function EliteWorkoutDialBg({
  days,
}: {
  days: readonly WorkoutDayData[];
}) {
  const cx = 90;
  const cy = 142;
  const list = days.slice(0, 7);
  const maxSets = Math.max(1, ...list.map((d) => d.workingSets));
  const step = 360 / Math.max(1, list.length);

  return (
    <svg
      className="bg"
      viewBox="0 0 180 240"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <EliteFrameSvg />
      <g fill="none" stroke={ELITE_GOLD}>
        <circle cx={cx} cy={cy} r="42" strokeWidth="0.3" />
        <circle cx={cx} cy={cy} r="12" strokeWidth="0.2" />
      </g>
      {Array.from({ length: 70 }, (_, i) => {
        const major = i % 10 === 0;
        const deg = (i / 70) * 360;
        const [x1, y1] = polar(cx, cy, 42.6, deg);
        const [x2, y2] = polar(cx, cy, major ? 45.0 : 43.8, deg);
        return (
          <line
            key={i}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={ELITE_GOLD}
            strokeWidth={major ? 0.3 : 0.15}
          />
        );
      })}
      {list.map((day, idx) => {
        const deg = idx * step;
        const [ix, iy] = polar(cx, cy, 12.6, deg);
        if (day.kind === 'rest' || day.workingSets <= 0) {
          const [ox, oy] = polar(cx, cy, 16.5, deg);
          return (
            <line
              key={day.dayNumber}
              x1={ix}
              y1={iy}
              x2={ox}
              y2={oy}
              stroke={ELITE_GOLD}
              strokeWidth="0.9"
              strokeLinecap="round"
            />
          );
        }
        const len = 16 + (day.workingSets / maxSets) * 21;
        const [ox, oy] = polar(cx, cy, len, deg);
        return (
          <g key={day.dayNumber}>
            <line
              x1={ix}
              y1={iy}
              x2={ox}
              y2={oy}
              stroke={ELITE_INK}
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <circle cx={ox} cy={oy} r="1.4" fill={ELITE_GOLD} />
          </g>
        );
      })}
    </svg>
  );
}
