/** Figures as they are shown. Every sum and every difference is worked out from what is on screen, so no two of them can disagree. */
import type { Plate, VersionFacts } from '../../lib/plan-discovery/types';
import { platesOf } from './kit';

/** Whole numbers that add up to the whole: the largest remainders are rounded up first. */
export function split(total: number, parts: readonly number[]): number[] {
  const goal = Math.round(total);
  const sum = parts.reduce((a, b) => a + b, 0);
  if (!sum) return parts.map(() => 0);
  const exact = parts.map((p) => (p / sum) * goal);
  const out = exact.map(Math.floor);
  const left = goal - out.reduce((a, b) => a + b, 0);
  exact
    .map((v, i) => [v - Math.floor(v), i] as const)
    .sort((a, b) => b[0] - a[0] || a[1] - b[1])
    .slice(0, left)
    .forEach(([, i]) => {
      out[i]! += 1;
    });
  return out;
}
export type ShownPlate = Plate & { kcal: number };
/** The meals of a day with calories that add up to the day's own figure. */
export function shownPlates(version: VersionFacts, day = 0): ShownPlate[] {
  const plates = platesOf(version, day);
  const facts = version.days[day] ?? version.days[0]!;
  const kcal = split(
    facts.all.kcal,
    plates.map((p) => p.all.kcal),
  );
  return plates.map((p, i) => ({ ...p, kcal: kcal[i]! }));
}
/** Where the common scale ends. A plan far beyond nearly all the others runs to the end instead of flattening them. */
export function longestShown(kcals: readonly number[]) {
  const sorted = [...kcals].sort((a, b) => a - b);
  const usual = sorted[Math.ceil(sorted.length * 0.9) - 1] ?? 0;
  return Math.max(0, ...sorted.filter((kcal) => kcal <= usual * 2));
}
/** Second minus first, both as shown. */
export const apart = (first: number, second: number) =>
  Math.round(second) - Math.round(first);
