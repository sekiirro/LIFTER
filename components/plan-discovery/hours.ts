/** Where a meal stands in the day, and the light that belongs there. */
import type { CSSProperties } from 'react';
import type { Plate } from '../../lib/plan-discovery/types';
import type { Hour } from './art';

type Slots = readonly Pick<Plate, 'slot'>[];
/** The hours of the page, plus the afternoon: a snack after lunch is not the one before it. */
export type Stage = Hour | 'late';
export const ORDER: readonly Stage[] = [
  'dawn',
  'light',
  'noon',
  'late',
  'train',
  'dusk',
  'night',
];
export function stageOf(plates: Slots, i: number): Stage {
  const { slot } = plates[i]!;
  if (slot === 'breakfast') return 'dawn';
  if (slot === 'lunch') return 'noon';
  if (slot === 'training') return 'train';
  if (slot === 'dinner') return 'dusk';
  if (slot === 'suhoor') return 'night';
  const before = plates.slice(0, i);
  return before.some((p) => p.slot === 'dinner')
    ? 'night'
    : before.some((p) => p.slot === 'lunch')
      ? 'late'
      : 'light';
}
const FIXED: Partial<Record<Plate['slot'], number>> = {
  breakfast: 1,
  lunch: 3,
  dinner: 5,
  suhoor: 6,
};
/**
 * Each meal's place on the scale from dawn (1) to night (6). Breakfast, lunch and dinner have theirs; snacks and training
 * stand evenly between the meals around them. It never goes back, whatever the plan leaves out or puts first.
 */
export function tonesOf(plates: Slots): number[] {
  const out: number[] = [];
  while (out.length < plates.length) {
    const i = out.length;
    const last = out[i - 1] ?? 0;
    const own = FIXED[plates[i]!.slot];
    // A meal before the dawn opens the day, so it belongs to its first light.
    if (own !== undefined) {
      out.push(i === 0 && own === 6 ? 1 : Math.max(own, last));
      continue;
    }
    let end = i;
    while (end < plates.length && FIXED[plates[end]!.slot] === undefined)
      end += 1;
    const next = Math.max(
      last,
      end < plates.length ? FIXED[plates[end]!.slot]! : 7,
    );
    // Before dinner the light stops at 4, where dark words can still be read on it.
    const most = next === 5 ? 4 : 6;
    for (let k = 1; k <= end - i; k++)
      out.push(
        Math.max(
          last,
          1,
          Math.min(most, last + ((next - last) * k) / (end - i + 1)),
        ),
      );
  }
  return out;
}
const at = (tone: number) => {
  const low = Math.floor(tone);
  const rest = tone - low;
  return rest < 0.01
    ? `var(--day-${low})`
    : `color-mix(in oklab, var(--day-${low}) ${Math.round((1 - rest) * 100)}%, var(--day-${low + 1}))`;
};
/** What a meal is painted with: its own light, and that of the meals beside it, so each one starts where the last one ended. */
export function lightOf(
  plates: Slots,
  i: number,
): { 'data-hour': Stage; light: CSSProperties } {
  const tones = tonesOf(plates);
  const own = tones[i]!;
  return {
    'data-hour': stageOf(plates, i),
    light: {
      '--hr': at(own),
      '--before': at(tones[i - 1] ?? Math.max(0, own - 1)),
      '--after': at(tones[i + 1] ?? Math.min(7, own + 1)),
      '--hr-on': own > 4.5 ? 'var(--day-paper)' : 'var(--day-ink)',
    } as CSSProperties,
  };
}
