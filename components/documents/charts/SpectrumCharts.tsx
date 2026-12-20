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

export const SPECTRUM_P = 'var(--doc-color-e8365f)';
export const SPECTRUM_C = 'var(--doc-color-f29a0c)';
export const SPECTRUM_F = 'var(--doc-color-0fa89a)';
export const SPECTRUM_REST = 'var(--doc-color-2e9be6)';

export const SPECTRUM_MUSCLE_COLORS: Record<string, string> = {
  chest: 'var(--doc-color-e8365f)',
  back: 'var(--doc-color-3d6dff)',
  shoulders: 'var(--doc-color-ff7a1a)',
  quads: 'var(--doc-color-0fa89a)',
  hamstrings: 'var(--doc-color-0b7f5a)',
  glutes: 'var(--doc-color-ff5fa2)',
  biceps: 'var(--doc-color-9b5cff)',
  triceps: 'var(--doc-color-d04bc4)',
  calves: 'var(--doc-color-e0a800)',
  abs: 'var(--doc-color-5e6b85)',
  core: 'var(--doc-color-5e6b85)',
};

export function spectrumMuscleColor(
  code: MuscleCode | null | undefined,
): string {
  if (!code) return 'var(--doc-color-5e6b85)';
  return (
    SPECTRUM_MUSCLE_COLORS[code.toLowerCase()] ?? 'var(--doc-color-5e6b85)'
  );
}

export function SpectrumStripe({ tokens }: { tokens: DocumentBrandTokens }) {
  const stops = [
    SPECTRUM_P,
    'var(--doc-color-ff7a1a)',
    'var(--doc-color-f2b705)',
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
      <rect width="180" height="240" fill="var(--doc-color-ffffff)" />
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
  while (tiles.length < 100) tiles.push('var(--doc-color-eef0f5)');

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
      <rect width="180" height="240" fill="var(--doc-color-ffffff)" />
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
      <rect width="180" height="240" fill="var(--doc-color-ffffff)" />
      <SpectrumStripe tokens={tokens} />
      <line
        x1={startX - 4}
        x2={startX + totalW + 4}
        y1={baseY + 2}
        y2={baseY + 2}
        stroke="var(--doc-color-dfe2ea)"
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
