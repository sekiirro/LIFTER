// Maps drawn outlines to LIFTER's muscle groups. LIFTER-authored: the taxonomy is
// the catalog's (lib/catalog/schemas); nothing here feeds a training calculation.
//
// A path can light up for several groups but is clicked as one:
// - gluteal: the upper-outer pieces are glute medius, so they stand for abductors
//   (approximate) and also light with glutes.
// - upper-back: the two long outer pieces are lats, the rest upper back.
// - deltoids: only the female front view draws the side head apart. Elsewhere the
//   single shoulder outline is front/rear delt and also lights for side delts.
import type { MuscleGroupCode } from '../catalog/schemas';

export type Sex = 'male' | 'female';
export type View = 'front' | 'back';
export type Region = { muscle: MuscleGroupCode; also?: MuscleGroupCode };

const WHOLE: Record<string, MuscleGroupCode> = {
  chest: 'chest',
  abs: 'abs',
  biceps: 'biceps',
  triceps: 'triceps',
  forearm: 'forearms',
  calves: 'calves',
  quadriceps: 'quads',
  adductors: 'adductors',
  hamstring: 'hamstrings',
  trapezius: 'traps',
  'lower-back': 'spinal_erectors',
};

const LATS: Record<Sex, readonly number[]> = { male: [1, 5], female: [1, 3] };
const GLUTE_MEDIUS: Record<Sex, readonly number[]> = {
  male: [0, 2],
  female: [0, 3],
};
const FEMALE_SIDE_DELTS: readonly number[] = [0, 2];

/** null = silhouette only (head, hands, obliques …): never selectable or coloured. */
export function regionOf(
  sex: Sex,
  view: View,
  part: string,
  index: number,
): Region | null {
  const whole = WHOLE[part];
  if (whole) return { muscle: whole };
  if (part === 'upper-back')
    return { muscle: LATS[sex].includes(index) ? 'lats' : 'upper_back' };
  if (part === 'gluteal') {
    return GLUTE_MEDIUS[sex].includes(index)
      ? { muscle: 'abductors', also: 'glutes' }
      : { muscle: 'glutes' };
  }
  if (part === 'deltoids') {
    if (
      sex === 'female' &&
      view === 'front' &&
      FEMALE_SIDE_DELTS.includes(index)
    ) {
      return { muscle: 'side_delts' };
    }
    const muscle = view === 'front' ? 'front_delts' : 'rear_delts';
    return sex === 'female' && view === 'front'
      ? { muscle }
      : { muscle, also: 'side_delts' };
  }
  return null;
}

export type Tone = 'primary' | 'secondary' | 'selected' | null;

export type Highlights = {
  primary?: readonly string[];
  secondary?: readonly string[];
  selected?: readonly string[];
};

/** Strongest tone wins: selected, then primary, then secondary. */
export function toneOf(
  region: Region,
  { primary, secondary, selected }: Highlights,
): Tone {
  const has = (list?: readonly string[]) =>
    !!list &&
    (list.includes(region.muscle) ||
      (!!region.also && list.includes(region.also)));
  if (has(selected)) return 'selected';
  if (has(primary)) return 'primary';
  if (has(secondary)) return 'secondary';
  return null;
}
