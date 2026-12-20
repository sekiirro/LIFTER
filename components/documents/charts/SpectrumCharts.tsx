/**
 * Bespoke dynamic SVG artwork & visualizations for Concept B — SPECTRUM.
 * Uses literal derived brand color + semantic macro & muscle palette so
 * Chromium Print / Save as PDF matches the live preview 100%.
 */
import { energySplit449 } from '../../../lib/documents/localization';
import type {
  DocumentBrandTokens,
  MacroTargets,
  MuscleCode,
  WorkoutDayData,
} from '../../../lib/documents/types';

export const SPECTRUM_P = '#E8365F';
export const SPECTRUM_C = '#F29A0C';
export const SPECTRUM_F = '#0FA89A';
export const SPECTRUM_REST = '#2E9BE6';

export const SPECTRUM_MUSCLE_COLORS: Record<string, string> = {
  chest: '#E8365F',
  back: '#3D6DFF',
  shoulders: '#FF7A1A',
  quads: '#0FA89A',
  hamstrings: '#0B7F5A',
  glutes: '#FF5FA2',
  biceps: '#9B5CFF',
  triceps: '#D04BC4',
  calves: '#E0A800',
  abs: '#5E6B85',
  core: '#5E6B85',
};

export function spectrumMuscleColor(
  code: MuscleCode | null | undefined,
): string {
  if (!code) return '#5E6B85';
  return SPECTRUM_MUSCLE_COLORS[code.toLowerCase()] ?? '#5E6B85';
}

export function SpectrumStripe({ tokens }: { tokens: DocumentBrandTokens }) {
  const stops = [
    SPECTRUM_P,
    '#FF7A1A',
    '#F2B705',
    SPECTRUM_F,
    SPECTRUM_REST,
    tokens.brand,
  ];
  return (
    <>
      {stops.map((color, i) => (
        <rect key={i} x={i * 30} y={0} width={30.2} height={3} fill={color} />
      ))}
    </>
  );
}

export function SpectrumPageBg({ tokens }: { tokens: DocumentBrandTokens }) {
  return (
    <svg
      className="bg"
      viewBox="0 0 180 240"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect width="180" height="240" fill="#FFFFFF" />
      <SpectrumStripe tokens={tokens} />
    </svg>
  );
}

function WaffleCells({
  macros,
  originX,
  originY,
  tile,
  gap,
  rx,
}: {
  macros: MacroTargets;
  originX: number;
  originY: number;
  tile: number;
  gap: number;
  rx: number;
}) {
  const split = energySplit449(macros);
  const tiles: string[] = [];
  for (let i = 0; i < split.p; i++) tiles.push(SPECTRUM_P);
  for (let i = 0; i < split.c; i++) tiles.push(SPECTRUM_C);
  for (let i = 0; i < split.f; i++) tiles.push(SPECTRUM_F);
  while (tiles.length < 100) tiles.push('#EEF0F5');

  return (
    <>
      {tiles.slice(0, 100).map((fill, idx) => {
        const col = idx % 10;
        const row = Math.floor(idx / 10);
        return (
          <rect
            key={idx}
            x={Math.round((originX + col * (tile + gap)) * 100) / 100}
            y={Math.round((originY + row * (tile + gap)) * 100) / 100}
            width={tile}
            height={tile}
            rx={rx}
            fill={fill}
          />
        );
      })}
    </>
  );
}

export function SpectrumNutritionCoverBg({
  tokens,
  first,
  second,
}: {
  tokens: DocumentBrandTokens;
  first: MacroTargets;
  second?: MacroTargets | null;
}) {
  return (
    <svg
      className="bg"
      viewBox="0 0 180 240"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect width="180" height="240" fill="#FFFFFF" />
      <SpectrumStripe tokens={tokens} />
      <WaffleCells
        macros={first}
        originX={second ? 16 : 54}
        originY={96}
        tile={6}
        gap={1.3}
        rx={1.68}
      />
      {second && (
        <WaffleCells
          macros={second}
          originX={92}
          originY={96}
          tile={6}
          gap={1.3}
          rx={1.68}
        />
      )}
    </svg>
  );
}

export function SpectrumMiniWaffle({
  macros,
  kcalLabel,
  subLabel,
}: {
  macros: MacroTargets;
  kcalLabel: string;
  subLabel: string;
}) {
  return (
    <figure className="wf" style={{ width: '30mm' }}>
      <svg
        viewBox="0 0 99.2 99.2"
        style={{ width: '30mm', height: '30mm' }}
        aria-hidden="true"
      >
        <WaffleCells
          macros={macros}
          originX={0}
          originY={0}
          tile={8.6}
          gap={1.47}
          rx={2.4}
        />
      </svg>
      <figcaption>
        <b>
          <bdi dir="ltr" className="num">
            {kcalLabel}
          </bdi>
        </b>{' '}
        {subLabel}
      </figcaption>
    </figure>
  );
}

export function SpectrumWorkoutCoverBg({
  tokens,
  sessions,
  isRtl,
}: {
  tokens: DocumentBrandTokens;
  sessions: readonly WorkoutDayData[];
  isRtl: boolean;
}) {
  const list = sessions.slice(0, 5);
  const tile = 5.0;
  const tileGap = 1.1;
  const colW = tile * 2 + tileGap; // 11.1mm
  const gap = 11.9; // step = 23mm
  const totalW = list.length * colW + Math.max(0, list.length - 1) * gap;
  const startX = isRtl ? 16 : 164 - totalW;
  const baseY = 169;

  return (
    <svg
      className="bg"
      viewBox="0 0 180 240"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect width="180" height="240" fill="#FFFFFF" />
      <SpectrumStripe tokens={tokens} />
      <line
        x1={startX - 4}
        x2={startX + totalW + 4}
        y1={baseY + 2}
        y2={baseY + 2}
        stroke="#DFE2EA"
        strokeWidth={0.45}
      />
      {list.map((day, dIdx) => {
        const colors: string[] = [];
        for (const ex of day.exercises) {
          const c = spectrumMuscleColor(ex.primaryMuscle);
          for (let s = 0; s < ex.workingSetsCount; s++) colors.push(c);
        }
        const x0 = startX + dIdx * (colW + gap);
        return (
          <g key={day.dayNumber}>
            {colors.slice(0, 24).map((fill, idx) => {
              const row = Math.floor(idx / 2);
              const col = idx % 2;
              return (
                <rect
                  key={idx}
                  x={Math.round((x0 + col * (tile + tileGap)) * 100) / 100}
                  y={
                    Math.round((baseY - (row + 1) * (tile + tileGap)) * 100) /
                    100
                  }
                  width={tile}
                  height={tile}
                  rx={1.68}
                  fill={fill}
                />
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}
