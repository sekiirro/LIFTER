/** One engine for Replace, Alternatives, Swap search and the standalone calculator. Pure. */
import type { NutritionQuantity } from '../plans/nutrition/types';
import { defaultQuantity, macrosAt, unitSize } from './foods';
import { toQuantityString } from './text';
import type { LabFood, Macros } from './types';

export type MatchBy = 'protein' | 'carbs' | 'fat' | 'kcal' | 'mix';
export type MatchStatus =
  | 'ok'
  | 'not-close'
  | 'zero-in-source'
  | 'zero-in-target'
  | 'too-small'
  | 'too-large'
  | 'state-mismatch';

export type Match = {
  status: MatchStatus;
  /** Exact amount in the target's basis, before rounding to something a person can weigh. */
  exact: number | null;
  /** Rounded amount in the target's basis and the unit it is best said in. */
  amount: number | null;
  quantity: NutritionQuantity | null;
  got: Macros | null;
  delta: Macros | null;
};

const ENERGY = { protein: 4, carbs: 4, fat: 9 } as const;
const MACROS = ['protein', 'carbs', 'fat'] as const;
export const LIMITS = { leftover: 0.25, mainMacro: 0.2 };

const macroEnergy = (m: Macros) => 4 * m.protein + 4 * m.carbs + 9 * m.fat;

/** The sensible default: whatever the original mostly gives. */
export function mainCriterion(food: LabFood): MatchBy {
  const total = macroEnergy(food.per100);
  if (total <= 0) return 'kcal';
  const [macro, share] = MACROS.map(
    (key) => [key, (food.per100[key] * ENERGY[key]) / total] as const,
  ).sort((a, b) => b[1] - a[1])[0]!;
  return share >= 0.5 ? macro : 'kcal';
}

/** Raw or dry against cooked or drained is a different food by weight. */
export function statesDiffer(a: LabFood, b: LabFood): boolean {
  const raw = (food: LabFood) => food.state === 'raw' || food.state === 'dry';
  const heated = (food: LabFood) =>
    food.state === 'cooked' || food.state === 'drained';
  return (raw(a) && heated(b)) || (heated(a) && raw(b));
}

function step(food: LabFood): number {
  if (food.practical) return food.practical.step;
  return food.per100.fat > 80 ? 1 : 5;
}

/** Says an amount the way a person measures it: whole pieces when the food is counted. */
export function sayAmount(food: LabFood, amount: number): NutritionQuantity {
  const preferred = defaultQuantity(food).unit;
  const size = unitSize(food, preferred) ?? 1;
  if (preferred.kind === 'serving') {
    const count = amount / size;
    if (Math.abs(count * 2 - Math.round(count * 2)) < 1e-6)
      return { value: toQuantityString(count), unit: preferred };
  }
  return {
    value: toQuantityString(amount),
    unit: { kind: 'basis', value: food.basis },
  };
}

export function matchFood(
  source: LabFood,
  sourceAmount: number,
  target: LabFood,
  by: MatchBy,
  options: { allowStateChange?: boolean } = {},
): Match {
  const none = (status: MatchStatus, exact: number | null = null): Match => ({
    status,
    exact,
    amount: null,
    quantity: null,
    got: null,
    delta: null,
  });
  if (!options.allowStateChange && statesDiffer(source, target))
    return none('state-mismatch');
  const want = macrosAt(source, sourceAmount);
  const unit = target.per100;
  let exact: number;
  if (by === 'mix') {
    if (!(macroEnergy(want) > 0)) return none('zero-in-source');
    let numerator = 0;
    let denominator = 0;
    for (const key of MACROS) {
      const a = (unit[key] / 100) * ENERGY[key];
      numerator += a * want[key] * ENERGY[key];
      denominator += a * a;
    }
    if (!(denominator > 0) || !(numerator > 0)) return none('zero-in-target');
    exact = numerator / denominator;
  } else {
    if (!(want[by] > 0)) return none('zero-in-source');
    if (!(unit[by] > 0)) return none('zero-in-target');
    exact = (want[by] / unit[by]) * 100;
  }
  const by1 = step(target);
  const amount = Number((Math.round(exact / by1) * by1).toFixed(3));
  const max = Math.max((target.practical?.max ?? 0) * 1.5, 600);
  if (amount <= 0) return none('too-small', exact);
  if (amount > max) return none('too-large', exact);
  const got = macrosAt(target, amount);
  const delta: Macros = {
    kcal: got.kcal - want.kcal,
    protein: got.protein - want.protein,
    carbs: got.carbs - want.carbs,
    fat: got.fat - want.fat,
  };
  let status: MatchStatus = 'ok';
  if (by === 'mix') {
    const left = MACROS.reduce(
      (sum, key) => sum + Math.abs(delta[key]) * ENERGY[key],
      0,
    );
    const main = [...MACROS].sort(
      (a, b) => want[b] * ENERGY[b] - want[a] * ENERGY[a],
    )[0]!;
    if (
      left / macroEnergy(want) > LIMITS.leftover ||
      Math.abs(delta[main]) / want[main] > LIMITS.mainMacro
    )
      status = 'not-close';
  }
  return {
    status,
    exact,
    amount,
    quantity: sayAmount(target, amount),
    got,
    delta,
  };
}

/** Lower is closer. Recorded calories count on their own, so fibre and alcohol stay visible. */
export function distance(source: LabFood, amount: number, match: Match) {
  if (!match.delta) return Infinity;
  const base = Math.max(macrosAt(source, amount).kcal, 50);
  const macros = MACROS.reduce(
    (sum, key) => sum + Math.abs(match.delta![key]) * ENERGY[key],
    0,
  );
  return Math.max(macros, Math.abs(match.delta.kcal)) / base;
}

/** Groups a coach treats as the same job on the plate. Used for suggestions only. */
const JOBS: Record<string, string> = {
  poultry: 'protein',
  'red-meat': 'protein',
  fish: 'protein',
  seafood: 'protein',
  egg: 'protein',
  'processed-meat': 'cured',
  'protein-supplement': 'supplement',
  milk: 'milk',
  yogurt: 'dairy',
  cheese: 'dairy',
  legume: 'legume',
  'rice-grain': 'starch',
  pasta: 'starch',
  bread: 'starch',
  'starchy-veg': 'starch',
  cereal: 'cereal',
  vegetable: 'vegetable',
  fruit: 'fruit',
  'dried-fruit': 'dried-fruit',
  'nut-seed': 'nuts',
  'oil-fat': 'fat',
  snack: 'snack',
  sweet: 'sweet',
  sauce: 'sauce',
  beverage: 'drink',
  dish: 'dish',
};
export const sameJob = (a: LabFood, b: LabFood) =>
  a.group !== null && b.group !== null && JOBS[a.group] === JOBS[b.group];

export type Suggestion = {
  food: LabFood;
  match: Match;
  from: 'saved' | 'calculated';
};

/**
 * Suggestions in order of trust: swaps this coach saved, then calculated ones. Calculated ones need
 * the same job, the same state, no pork or alcohol, no recorded dislike, one per food family.
 */
export function suggestFoods(
  source: LabFood,
  amount: number,
  pool: readonly LabFood[],
  by: MatchBy,
  options: {
    saved?: readonly string[];
    exclude?: ReadonlySet<string>;
    take?: number;
  } = {},
): Suggestion[] {
  const take = options.take ?? 6;
  const out: Suggestion[] = [];
  const families = new Set<string>([source.family ?? source.id]);
  const saved = new Set(options.saved ?? []);
  for (const food of pool) {
    if (!saved.has(food.id) || food.id === source.id) continue;
    out.push({
      food,
      match: matchFood(source, amount, food, by),
      from: 'saved',
    });
    families.add(food.family ?? food.id);
  }
  const ranked = pool
    .filter(
      (food) =>
        food.id !== source.id &&
        !saved.has(food.id) &&
        !options.exclude?.has(food.id) &&
        sameJob(source, food) &&
        !statesDiffer(source, food) &&
        !food.diet?.pork &&
        !food.diet?.alcohol &&
        food.practical !== null &&
        // A food that waits to be called by name is not put forward either.
        !food.exact,
    )
    .map((food) => {
      const match = matchFood(source, amount, food, by);
      return { food, match, from: 'calculated' as const };
    })
    .filter(
      ({ food, match }) =>
        match.status === 'ok' &&
        match.amount! >= food.practical!.min &&
        match.amount! <= food.practical!.max,
    )
    .map((row) => ({
      ...row,
      score:
        distance(source, amount, row.match) -
        0.05 * ((row.food.popularity ?? 1) - 1),
    }))
    .sort((a, b) => a.score - b.score);
  for (const row of ranked) {
    if (out.length >= take) break;
    const family = row.food.family ?? row.food.id;
    if (families.has(family)) continue;
    families.add(family);
    out.push({ food: row.food, match: row.match, from: 'calculated' });
  }
  return out;
}
