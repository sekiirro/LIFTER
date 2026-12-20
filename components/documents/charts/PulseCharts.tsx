/**
 * Bespoke dynamic SVG artwork & visualizations for Concept A — PULSE.
 *
 * Uses literal brand color values (`tokens.brand`, `tokens.brandHi`, `tokens.brandLo`)
 * inside SVG attributes so Chromium Print / Save as PDF renders identically to
 * the live preview without relying on `var()` inside SVG `<stop>` tags.
 */
import type {
  DocumentBrandTokens,
  DocumentLocale,
  MuscleSetEntry,
} from '../../../lib/documents/types';
import {
  energySplit449,
  muscleLabel,
} from '../../../lib/documents/localization';
import type { MacroTargets } from '../../../lib/documents/types';

const P_COLOR = 'var(--doc-color-36e2c9)';
const C_COLOR = 'var(--doc-color-5b8cff)';
const F_COLOR = 'var(--doc-color-b48cff)';
const VIOLET_GLOW = 'var(--doc-color-7c5cff)';

function polarToCart(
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

function arcPath(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
): string {
  const span = Math.min(359.6, Math.max(0.5, endDeg - startDeg));
  const [sx, sy] = polarToCart(cx, cy, r, startDeg);
  const [ex, ey] = polarToCart(cx, cy, r, startDeg + span);
  const large = span > 180 ? 1 : 0;
  return `M${sx} ${sy}A${r} ${r} 0 ${large} 1 ${ex} ${ey}`;
}

function donutSlicePath(
  cx: number,
  cy: number,
  rOuter: number,
  rInner: number,
  startDeg: number,
  endDeg: number,
): string {
  const span = Math.min(359.4, Math.max(0.5, endDeg - startDeg));
  const [ox1, oy1] = polarToCart(cx, cy, rOuter, startDeg);
  const [ox2, oy2] = polarToCart(cx, cy, rOuter, startDeg + span);
  const [ix2, iy2] = polarToCart(cx, cy, rInner, startDeg + span);
  const [ix1, iy1] = polarToCart(cx, cy, rInner, startDeg);
  const large = span > 180 ? 1 : 0;
  return `M${ox1} ${oy1}A${rOuter} ${rOuter} 0 ${large} 1 ${ox2} ${oy2}L${ix2} ${iy2}A${rInner} ${rInner} 0 ${large} 0 ${ix1} ${iy1}Z`;
}

function waveLinePath(
  baseY: number,
  amp1: number,
  amp2: number,
  phase: number,
): string {
  const pts: string[] = [];
  for (let x = 0; x <= 180; x += 3) {
    const t = x / 180;
    const y =
      baseY +
      Math.sin(t * Math.PI * 2.4 + phase) * amp1 +
      Math.cos(t * Math.PI * 1.1 - phase * 0.6) * amp2;
    pts.push(`${x === 0 ? 'M' : 'L'}${x} ${Math.round(y * 100) / 100}`);
  }
  return pts.join('');
}

function PulseDefs({
  idPrefix,
  tokens,
}: {
  idPrefix: string;
  tokens: DocumentBrandTokens;
}) {
  return (
    <defs>
      <radialGradient id={`${idPrefix}g1`} cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor={tokens.brand} stopOpacity="0.75" />
        <stop offset="0.55" stopColor={tokens.brand} stopOpacity="0.18" />
        <stop offset="1" stopColor={tokens.brand} stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${idPrefix}g2`} cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor={VIOLET_GLOW} stopOpacity="0.45" />
        <stop offset="1" stopColor={VIOLET_GLOW} stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${idPrefix}g3`} cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor={P_COLOR} stopOpacity="0.30" />
        <stop offset="1" stopColor={P_COLOR} stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${idPrefix}w`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor={tokens.brandHi} stopOpacity="0" />
        <stop offset="0.25" stopColor={tokens.brandHi} />
        <stop offset="0.6" stopColor={P_COLOR} />
        <stop offset="1" stopColor={F_COLOR} stopOpacity="0.2" />
      </linearGradient>
      <pattern
        id={`${idPrefix}grid`}
        width="6"
        height="6"
        patternUnits="userSpaceOnUse"
      >
        <path
          d="M6 0H0V6"
          fill="none"
          stroke="var(--doc-color-ffffff)"
          strokeOpacity="0.045"
          strokeWidth="0.18"
        />
      </pattern>
    </defs>
  );
}

export function PulseNutritionCoverBg({
  idPrefix,
  tokens,
  macros,
  isRtl,
}: {
  idPrefix: string;
  tokens: DocumentBrandTokens;
  macros: MacroTargets;
  isRtl: boolean;
}) {
  const cx = isRtl ? 62 : 118;
  const cy = 122;
  const split = energySplit449(macros);
  const pDeg = (split.p / 100) * 360;
  const cDeg = (split.c / 100) * 360;
  const fDeg = (split.f / 100) * 360;
  const rings = Array.from({ length: 16 }, (_, i) => ({
    r: 88 - i * 5.5,
    op: i < 5 ? 0.04 : i < 10 ? 0.05 : i < 15 ? 0.06 : 0.07,
  }));
  const waves = Array.from({ length: 13 }, (_, i) => {
    const t = i / 12;
    const bell = Math.sin(t * Math.PI);
    return {
      d: waveLinePath(166 + i * 2.35, 8 + bell * 11, 3 + i * 0.2, i * 0.14),
      sw: Math.round((0.25 + bell * 0.9) * 100) / 100,
      op: Math.round((0.25 + bell * 0.7) * 100) / 100,
    };
  });

  return (
    <svg
      className="bg"
      viewBox="0 0 180 240"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <PulseDefs idPrefix={idPrefix} tokens={tokens} />
      <rect width="180" height="240" fill="var(--doc-color-04060b)" />
      <rect width="180" height="240" fill={`url(#${idPrefix}grid)`} />
      {rings.map((ring) => (
        <circle
          key={ring.r}
          cx={cx}
          cy={cy}
          r={ring.r}
          fill={tokens.brand}
          fillOpacity={ring.op}
        />
      ))}
      <circle
        cx={isRtl ? 162 : 18}
        cy="70"
        r="62"
        fill={`url(#${idPrefix}g2)`}
      />
      <circle
        cx={isRtl ? 20 : 160}
        cy="225"
        r="50"
        fill={`url(#${idPrefix}g3)`}
      />
      <g>
        <circle
          cx={cx}
          cy={cy}
          r="54"
          fill="none"
          stroke="var(--doc-color-fff)"
          strokeOpacity="0.06"
          strokeWidth="0.25"
        />
        <circle
          cx={cx}
          cy={cy}
          r="63"
          fill="none"
          stroke="var(--doc-color-fff)"
          strokeOpacity="0.06"
          strokeWidth="0.25"
        />
        <circle
          cx={cx}
          cy={cy}
          r="72"
          fill="none"
          stroke="var(--doc-color-fff)"
          strokeOpacity="0.06"
          strokeWidth="0.25"
        />
        <circle
          cx={cx}
          cy={cy}
          r="44"
          fill="none"
          stroke="var(--doc-color-fff)"
          strokeOpacity="0.05"
          strokeWidth="2.4"
        />
        {pDeg > 0 && (
          <path
            d={arcPath(cx, cy, 44, -30, -30 + Math.max(4, pDeg - 6))}
            fill="none"
            stroke={P_COLOR}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        )}
        {cDeg > 0 && (
          <path
            d={arcPath(
              cx,
              cy,
              37,
              -30 + pDeg,
              -30 + pDeg + Math.max(4, cDeg - 6),
            )}
            fill="none"
            stroke={C_COLOR}
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        )}
        {fDeg > 0 && (
          <path
            d={arcPath(
              cx,
              cy,
              30,
              -30 + pDeg + cDeg,
              -30 + pDeg + cDeg + Math.max(4, fDeg - 6),
            )}
            fill="none"
            stroke={F_COLOR}
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        )}
        <g opacity="0.85">
          {waves.map((wave, i) => (
            <path
              key={i}
              d={wave.d}
              fill="none"
              stroke={`url(#${idPrefix}w)`}
              strokeWidth={wave.sw}
              strokeOpacity={wave.op}
            />
          ))}
        </g>
      </g>
    </svg>
  );
}

export function PulseWorkoutCoverBg({
  idPrefix,
  tokens,
  workingSetsByDay,
  isRtl,
}: {
  idPrefix: string;
  tokens: DocumentBrandTokens;
  workingSetsByDay: number[];
  isRtl: boolean;
}) {
  const vals =
    workingSetsByDay.length > 0 ? workingSetsByDay.slice(0, 6) : [12, 16, 14];
  const maxSets = Math.max(1, ...vals);
  const barsCount = vals.length;
  const barW = 9;
  const gap = barsCount > 4 ? 7 : 10;
  const totalW = barsCount * barW + (barsCount - 1) * gap;
  const startX = isRtl ? 18 : 162 - totalW;
  const baseBottom = 178;
  const maxH = 92;

  const arcRadii = [51, 62, 73, 84, 95, 106, 117, 128, 139, 150];
  const originX = isRtl ? -12 : 192;
  const originY = 238;

  return (
    <svg
      className="bg"
      viewBox="0 0 180 240"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <PulseDefs idPrefix={idPrefix} tokens={tokens} />
      <rect width="180" height="240" fill="var(--doc-color-04060b)" />
      <rect width="180" height="240" fill={`url(#${idPrefix}grid)`} />
      <circle
        cx={isRtl ? 162 : 18}
        cy="70"
        r="62"
        fill={`url(#${idPrefix}g2)`}
      />
      <circle
        cx={isRtl ? 52 : 128}
        cy="138"
        r="88"
        fill={`url(#${idPrefix}g1)`}
        opacity="0.55"
      />
      <g>
        {arcRadii.map((r, i) => {
          const op = Math.round((0.26 + i * 0.06) * 100) / 100;
          const stroke = i % 3 === 1 ? P_COLOR : tokens.brandHi;
          const sw = i % 3 === 1 ? 1 : i % 3 === 0 ? 0.65 : 0.3;
          const start = isRtl ? -2 : 292;
          const end = isRtl ? 68 : 362;
          return (
            <path
              key={r}
              d={arcPath(originX, originY, r, start, end)}
              fill="none"
              stroke={stroke}
              strokeWidth={sw}
              strokeOpacity={op}
            />
          );
        })}
        {vals.map((sets, idx) => {
          const h = Math.max(14, (sets / maxSets) * maxH);
          const x = startX + idx * (barW + gap);
          const y = baseBottom - h;
          const fillOp = Math.min(0.92, 0.45 + idx * 0.15);
          return (
            <g key={idx}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={h}
                rx={barW / 2}
                fill={tokens.brand}
                opacity={fillOp}
              />
              <rect
                x={x}
                y={y}
                width={barW}
                height={h * 0.45}
                rx={barW / 2}
                fill={tokens.brandHi}
                opacity="0.55"
              />
              <circle
                cx={x + barW / 2}
                cy={y + 4.5}
                r="2.2"
                fill="var(--doc-color-ffffff)"
                opacity="0.9"
              />
            </g>
          );
        })}
        <path
          d={`M${startX - 6} ${baseBottom + 2}H${startX + totalW + 6}`}
          stroke="var(--doc-color-ffffff)"
          strokeOpacity="0.18"
          strokeWidth="0.3"
        />
      </g>
    </svg>
  );
}

export function PulseInnerPageBg({
  idPrefix,
  tokens,
  withHeaderWave = false,
}: {
  idPrefix: string;
  tokens: DocumentBrandTokens;
  withHeaderWave?: boolean;
}) {
  const waves = withHeaderWave
    ? Array.from({ length: 7 }, (_, i) => {
        const t = i / 6;
        const bell = Math.sin(t * Math.PI);
        return {
          d: waveLinePath(9 + i * 2.5, 5 + bell * 6, 2, i * 0.18),
          sw: Math.round((0.25 + bell * 0.8) * 100) / 100,
          op: Math.round((0.25 + bell * 0.65) * 100) / 100,
        };
      })
    : [];

  return (
    <svg
      className="bg"
      viewBox="0 0 180 240"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <PulseDefs idPrefix={idPrefix} tokens={tokens} />
      <rect width="180" height="240" fill="var(--doc-color-05070d)" />
      <rect width="180" height="240" fill={`url(#${idPrefix}grid)`} />
      <circle
        cx={withHeaderWave ? 150 : 170}
        cy={withHeaderWave ? 10 : -10}
        r="80"
        fill={`url(#${idPrefix}g1)`}
        opacity={withHeaderWave ? '1' : '0.55'}
      />
      <circle
        cx={withHeaderWave ? 10 : 0}
        cy={withHeaderWave ? 60 : 250}
        r={withHeaderWave ? 50 : 70}
        fill={`url(#${idPrefix}${withHeaderWave ? 'g3' : 'g2'})`}
        opacity="0.7"
      />
      {withHeaderWave && (
        <g opacity="0.55">
          {waves.map((w, i) => (
            <path
              key={i}
              d={w.d}
              fill="none"
              stroke={`url(#${idPrefix}w)`}
              strokeWidth={w.sw}
              strokeOpacity={w.op}
            />
          ))}
        </g>
      )}
    </svg>
  );
}

export function PulseEnergyDonut({
  macros,
  kcalLabel,
  subLabel,
  sizeMm = 34,
}: {
  macros: MacroTargets;
  kcalLabel: string;
  subLabel: string;
  sizeMm?: number;
}) {
  const split = energySplit449(macros);
  const gapDeg = 3;
  const segments = [
    { key: 'p', pct: split.p, color: P_COLOR },
    { key: 'c', pct: split.c, color: C_COLOR },
    { key: 'f', pct: split.f, color: F_COLOR },
  ].filter((s) => s.pct > 0);

  let cursor = 0;
  return (
    <figure
      className="dn"
      style={{ width: `${sizeMm}mm`, height: `${sizeMm}mm` }}
    >
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle
          cx="50"
          cy="50"
          r="41.5"
          fill="none"
          stroke="var(--doc-color-ffffff)"
          strokeOpacity="0.06"
          strokeWidth="9"
        />
        {segments.map((seg) => {
          const sweep = (seg.pct / 100) * 360;
          const start = cursor + gapDeg / 2;
          const end = cursor + sweep - gapDeg / 2;
          cursor += sweep;
          return (
            <path
              key={seg.key}
              d={donutSlicePath(50, 50, 46, 37, start, end)}
              fill={seg.color}
            />
          );
        })}
        <circle
          cx="50"
          cy="50"
          r="31"
          fill="none"
          stroke="var(--doc-color-ffffff)"
          strokeOpacity="0.08"
          strokeWidth="0.3"
        />
      </svg>
      <figcaption>
        <b>
          <bdi dir="ltr" className="num">
            {kcalLabel}
          </bdi>
        </b>
        <span>{subLabel}</span>
      </figcaption>
    </figure>
  );
}

export function PulseRoseChart({
  entries,
  totalSets,
  setsWord,
  tokens,
  locale,
}: {
  entries: readonly MuscleSetEntry[];
  totalSets: number;
  setsWord: string;
  tokens: DocumentBrandTokens;
  locale: DocumentLocale;
}) {
  if (entries.length === 0) return null;
  const maxSets = Math.max(1, ...entries.map((e) => e.sets));
  const step = 360 / entries.length;
  const innerR = 13;
  const maxOuterR = 42;

  return (
    <figure className="rs">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle
          cx="50"
          cy="50"
          r="42"
          fill="none"
          stroke="var(--doc-color-fff)"
          strokeOpacity="0.07"
          strokeWidth="0.25"
        />
        <circle
          cx="50"
          cy="50"
          r="28.5"
          fill="none"
          stroke="var(--doc-color-fff)"
          strokeOpacity="0.07"
          strokeWidth="0.25"
        />
        <circle
          cx="50"
          cy="50"
          r="15"
          fill="none"
          stroke="var(--doc-color-fff)"
          strokeOpacity="0.07"
          strokeWidth="0.25"
        />
        {entries.map((entry, idx) => {
          const start = idx * step + 1.4;
          const end = (idx + 1) * step - 1.4;
          const outerR = innerR + (entry.sets / maxSets) * (maxOuterR - innerR);
          const opacity = Math.max(0.38, 1 - (idx / entries.length) * 0.56);
          return (
            <path
              key={entry.code}
              d={donutSlicePath(50, 50, outerR, innerR, start, end)}
              fill={tokens.brand}
              fillOpacity={Math.round(opacity * 100) / 100}
            />
          );
        })}
      </svg>
      {entries.map((entry, idx) => {
        const midDeg = (idx + 0.5) * step;
        const [lx, ly] = polarToCart(50, 50, 49.5, midDeg);
        return (
          <span
            key={entry.code}
            className="rs-l"
            style={{ left: `${lx}%`, top: `${ly}%` }}
          >
            <b>
              <bdi dir="ltr" className="num">
                {entry.sets}
              </bdi>
            </b>
            {muscleLabel(entry.code, locale)}
          </span>
        );
      })}
      <figcaption>
        <bdi dir="ltr" className="num">
          {totalSets}
        </bdi>
        <small>{setsWord}</small>
      </figcaption>
    </figure>
  );
}

export function PulseRestWave() {
  return (
    <svg viewBox="0 0 180 12" preserveAspectRatio="none" aria-hidden="true">
      <path
        d="M0 6Q22 1 45 6T90 6T135 6T180 6"
        fill="none"
        stroke={F_COLOR}
        strokeWidth="0.6"
      />
      <path
        d="M0 9Q22 4 45 9T90 9T135 9T180 9"
        fill="none"
        stroke={F_COLOR}
        strokeWidth="0.4"
        opacity="0.6"
      />
    </svg>
  );
}
