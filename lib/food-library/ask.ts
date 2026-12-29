/**
 * What somebody asked the food library, and what each food answers. Pure.
 *
 * Search, servings and matching are the Nutrition Lab's own (`lib/nutrition-lab`): the same words find the same foods
 * in the same order, and the same portion gives the same numbers. Nothing here estimates: no cooking yield, no grams
 * from millilitres, no calories from macros.
 */
import {
  divExact100,
  mulExact,
  parseExactDecimal,
  serializeExactDecimal,
} from '../plans/nutrition/macros';
import { matchFood, type MatchBy } from '../nutrition-lab/equivalents';
import { isReference, macrosAt, unitSize } from '../nutrition-lab/foods';
import { parseLine, type ParsedLine } from '../nutrition-lab/parse';
import {
  resolveAmount,
  searchFoods,
  type Hit,
  type SearchIndex,
} from '../nutrition-lab/search';
import { normalizeName, plainNumbers } from '../nutrition-lab/text';
import type { FoodState, LabFood } from '../nutrition-lab/types';
import type { NutritionQuantity } from '../plans/nutrition/types';

/** A food in the library: the Lab's food, and what only the library says about it. */
export type LibraryFood = LabFood & {
  /** Typed in by a team and never checked. Names are only there for the platform owner. */
  team?: {
    at: string;
    mine: boolean;
    by: string | null;
    workspace: string | null;
  };
  /** Kept out of every choice. Only the platform owner ever receives one. */
  hidden?: true;
  /** This person may change it. */
  mine?: true;
  /** Put into the library by the gym that is open. */
  ours?: true;
};

/** What a row answers when no amount was written. */
export type Measure =
  | { kind: 'usual' }
  | { kind: 'hundred' }
  | { kind: 'reach'; by: MatchBy; value: number };

export type Ask = {
  /** The words to look for, without the amount. */
  query: string;
  amount: number | null;
  unit: ParsedLine['unit'];
  /** "200 سعر", "30 جم بروتين": how much of each food gives that. */
  reach: { by: Exclude<MatchBy, 'mix'>; value: number } | null;
};

const REACH: [RegExp, Exclude<MatchBy, 'mix'>][] = [
  [
    /(?:^|\s)(\d+(?:\.\d+)?)\s*(?:سعر(?:ه|ات)?|كالوري|kcals?|cals?|calories?)(?=\s|$)/,
    'kcal',
  ],
  [
    /(?:^|\s)(\d+(?:\.\d+)?)\s*(?:(?:جم|جرام|جرامات|g|gm|gram|grams)\s*(?:من\s+)?)?(?:بروتين|protein)$/,
    'protein',
  ],
  [
    /(?:^|\s)(\d+(?:\.\d+)?)\s*(?:(?:جم|جرام|جرامات|g|gm|gram|grams)\s*(?:من\s+)?)?(?:كارب|carbs?)$/,
    'carbs',
  ],
  [
    /(?:^|\s)(\d+(?:\.\d+)?)\s*(?:(?:جم|جرام|جرامات|g|gm|gram|grams)\s*(?:من\s+)?)?(?:دهون|دهن|fats?)$/,
    'fat',
  ],
];

/** Reads "رز مطبوخ 180 جم", "2 بيض", "200 سعر", "عيش 150 سعر". A food whose own name was written stays a name. */
export function readAsk(text: string, index?: SearchIndex): Ask {
  const plain = normalizeName(plainNumbers(text));
  const bare: Ask = {
    query: text.trim(),
    amount: null,
    unit: null,
    reach: null,
  };
  if (!plain) return { ...bare, query: '' };
  if (/\d/.test(plain) && index?.some((entry) => entry.names.includes(plain)))
    return bare;
  for (const [pattern, by] of REACH) {
    const hit = pattern.exec(plain);
    if (!hit) continue;
    const value = Number(hit[1]);
    if (!(value > 0)) continue;
    return {
      query:
        `${plain.slice(0, hit.index)} ${plain.slice(hit.index + hit[0].length)}`
          .replace(/\s+/g, ' ')
          .trim(),
      amount: null,
      unit: null,
      reach: { by, value: Math.min(value, 9999) },
    };
  }
  if (!/\d/.test(plain)) {
    const words = parseLine(text);
    // "رغيف عيش" and "نص كوب لبن" carry an amount without a digit; a word alone never does.
    return words.amount !== null && words.unit !== null && words.query
      ? { ...words, reach: null }
      : bare;
  }
  const line = parseLine(text);
  return line.amount === null || line.amount <= 0
    ? bare
    : { ...line, amount: Math.min(line.amount, 99999), reach: null };
}

/* ---- Values ---------------------------------------------------------------------------------- */

const decimal = (value: number) => {
  const text = String(value);
  return text.includes('e') ? value.toFixed(6) : text;
};
/** One recorded value at an amount, in exact decimals, exactly as a plan counts it. */
export const at = (per100: number, amount: number) =>
  serializeExactDecimal(
    divExact100(
      mulExact(
        parseExactDecimal(decimal(per100)),
        parseExactDecimal(decimal(amount)),
      ),
    ),
  );
export type Values = {
  kcal: string;
  protein: string;
  carbs: string;
  fat: string;
  /** null: nobody recorded it. Never a zero. */
  fiber: string | null;
};
export const valuesAt = (food: LabFood, amount: number): Values => ({
  kcal: at(food.per100.kcal, amount),
  protein: at(food.per100.protein, amount),
  carbs: at(food.per100.carbs, amount),
  fat: at(food.per100.fat, amount),
  fiber: food.per100.fiber === null ? null : at(food.per100.fiber, amount),
});

/* ---- Portions -------------------------------------------------------------------------------- */

export type Portion = { quantity: NutritionQuantity; basis: number };
export type Answer =
  | ({ ok: true } & Portion)
  /** `unit`: this food has no such unit. `none`: it gives none of what was asked. `far`: only an absurd amount would. */
  | { ok: false; why: 'unit' | 'none' | 'far' };

const inBasis = (food: LabFood, value: number): Portion => ({
  quantity: {
    value: String(Number(value.toFixed(3))),
    unit: { kind: 'basis', value: food.basis },
  },
  basis: Number(value.toFixed(3)),
});

/** What a person can weigh: the food's own step, as the Lab rounds its suggestions. */
export const stepOf = (food: LabFood) =>
  food.practical?.step ?? (food.per100.fat > 80 ? 1 : 5);

export const FAR = 3000;
export function reachOf(
  food: LabFood,
  by: Exclude<MatchBy, 'mix'>,
  value: number,
): Answer {
  const per = food.per100[by];
  if (!(per > 0)) return { ok: false, why: 'none' };
  const exact = (value / per) * 100;
  const step = stepOf(food);
  const amount = Math.max(step, Math.round(exact / step) * step);
  return amount > FAR
    ? { ok: false, why: 'far' }
    : { ok: true, ...inBasis(food, amount) };
}

export function answerOf(
  food: LabFood,
  ask: Pick<Ask, 'amount' | 'unit' | 'reach'>,
  measure: Measure,
): Answer {
  if (ask.reach) return reachOf(food, ask.reach.by, ask.reach.value);
  if (ask.amount === null) {
    if (measure.kind === 'hundred') return { ok: true, ...inBasis(food, 100) };
    if (measure.kind === 'reach' && measure.by !== 'mix')
      return reachOf(food, measure.by, measure.value);
  }
  const found = resolveAmount(food, ask);
  return found.ok
    ? { ok: true, quantity: found.quantity, basis: found.basis }
    : { ok: false, why: 'unit' };
}

export const portionOf = (
  food: LabFood,
  quantity: NutritionQuantity,
): Portion | null => {
  const size = unitSize(food, quantity.unit);
  const value = Number(quantity.value);
  return size === null || !(value > 0)
    ? null
    : { quantity, basis: Number((size * value).toFixed(3)) };
};

/** Servings a person would say, with what each weighs. */
export const servingsOf = (food: LabFood) =>
  food.servings.filter((serving) => !isReference(serving));

/** How much to add or take with one press: half a loaf, ten grams of rice, one of oil. */
export const pressStep = (food: LabFood, quantity: NutritionQuantity) =>
  quantity.unit.kind === 'serving' ? 0.5 : stepOf(food);

export function nudge(
  food: LabFood,
  quantity: NutritionQuantity,
  by: number,
): NutritionQuantity {
  const step = pressStep(food, quantity);
  const now = Number(quantity.value);
  // From 187 the next one is 190, not 197.
  const next =
    by > 0
      ? (Math.floor(now / step + 1e-6) + by) * step
      : (Math.ceil(now / step - 1e-6) + by) * step;
  return {
    ...quantity,
    value: String(Number(Math.max(step, Math.min(next, 99999)).toFixed(3))),
  };
}

/** The amount that gives these calories, to the gram. `null` when the food has none. */
export const amountForKcal = (food: LabFood, kcal: number): number | null =>
  food.per100.kcal > 0
    ? Math.max(1, Math.round((kcal / food.per100.kcal) * 100))
    : null;

/** The same amount said in another unit. Weight never changes when only its name does. */
export function inUnit(
  food: LabFood,
  basis: number,
  unit: NutritionQuantity['unit'],
): NutritionQuantity | null {
  const size = unitSize(food, unit);
  return size === null
    ? null
    : { unit, value: String(Number((basis / size).toFixed(3))) };
}

/* ---- Weighing -------------------------------------------------------------------------------- */

/** The Nutrition Lab's words (`STATE` in nx/foods-ui.tsx); a test keeps them the same. */
export const WEIGHED: Record<FoodState, [string, string] | null> = {
  raw: ['وزن ني', 'raw weight'],
  dry: ['وزن ناشف', 'dry weight'],
  cooked: ['وزن مطبوخ', 'cooked weight'],
  drained: ['وزن مصفّى', 'drained weight'],
  ready: null,
};
const CHANGES = new Set([
  'poultry',
  'red-meat',
  'processed-meat',
  'fish',
  'seafood',
  'egg',
  'rice-grain',
  'pasta',
  'cereal',
  'legume',
  'starchy-veg',
]);
export const isRaw = (state: FoodState) => state === 'raw' || state === 'dry';
export const isCooked = (state: FoodState) =>
  state === 'cooked' || state === 'drained';

/** Families offered both before and after cooking. There the way it was weighed is always said. */
export function twoWayFamilies(foods: readonly LabFood[]): Set<string> {
  const sides = new Map<string, number>();
  for (const { family, state } of foods)
    if (family)
      sides.set(
        family,
        (sides.get(family) ?? 0) | (isRaw(state) ? 1 : isCooked(state) ? 2 : 0),
      );
  return new Set([...sides].filter(([, side]) => side === 3).map(([id]) => id));
}
/** How this food was weighed, or null where cooking changes nothing (a banana, a yogurt). */
export const weighedOf = (food: LabFood, twoWay: ReadonlySet<string>) =>
  (food.group !== null && CHANGES.has(food.group)) ||
  (food.family !== null && twoWay.has(food.family)) ||
  food.group === null
    ? WEIGHED[food.state]
    : null;

/** The same food prepared in other ways: before cooking first, then by how often it is used. */
export function formsOf(
  food: LabFood,
  foods: readonly LabFood[],
  twoWay: ReadonlySet<string>,
): LabFood[] {
  if (!food.family || food.brand || !twoWay.has(food.family)) return [];
  const forms = foods.filter(
    (one) =>
      one.family === food.family &&
      !one.brand &&
      one.basis === food.basis &&
      (!one.exact || one.id === food.id) &&
      (isRaw(one.state) || isCooked(one.state)),
  );
  return forms.length > 1
    ? forms.sort(
        (a, b) =>
          Number(isRaw(b.state)) - Number(isRaw(a.state)) ||
          b.weight - a.weight,
      )
    : [];
}

/** What sets each form apart, once the words they all share are said above them: "نية", "مشوية", "في الفرن". */
export function formNames(forms: readonly LabFood[], locale: 'ar' | 'en') {
  const names = forms.map((food) =>
    food.names[locale]
      .replace(/[(),،]/g, ' ')
      .split(/\s+/)
      .filter(Boolean),
  );
  const shared = names.length
    ? new Set(
        names[0]!
          .filter((word) =>
            names.every((name) =>
              name.some(
                (other) => normalizeName(other) === normalizeName(word),
              ),
            ),
          )
          .map(normalizeName),
      )
    : new Set<string>();
  return names.map((name, i) => {
    const own = name.filter((word) => !shared.has(normalizeName(word)));
    const text = own.join(' ');
    return text
      ? text[0]!.toUpperCase() + text.slice(1)
      : (WEIGHED[forms[i]!.state]?.[locale === 'ar' ? 0 : 1] ??
          forms[i]!.names[locale]);
  });
}

/* ---- The list -------------------------------------------------------------------------------- */

export type Filters = {
  /** Kinds, any of them. */
  groups: string[];
  weighed: 'raw' | 'cooked' | null;
  basis: 'g' | 'ml' | null;
  trust: 'verified' | 'estimated' | null;
  made: 'plain' | 'brand' | null;
  /** Recorded as free of these. A food nobody recorded is left out, never assumed. */
  without: string[];
  diet: 'vegetarian' | 'vegan' | null;
};
export const NO_FILTERS: Filters = {
  groups: [],
  weighed: null,
  basis: null,
  trust: null,
  made: null,
  without: [],
  diet: null,
};
export const countFilters = (f: Filters) =>
  f.groups.length +
  f.without.length +
  [f.weighed, f.basis, f.trust, f.made, f.diet].filter(Boolean).length;

export const passes = (food: LabFood, f: Filters) =>
  (!f.groups.length ||
    (food.group !== null && f.groups.includes(food.group))) &&
  (!f.weighed ||
    (f.weighed === 'raw' ? isRaw(food.state) : isCooked(food.state))) &&
  (!f.basis || food.basis === f.basis) &&
  (!f.trust || food.trust === f.trust) &&
  (!f.made || (f.made === 'brand') === (food.brand !== null)) &&
  f.without.every(
    (key) => food.contains?.[key as keyof typeof food.contains] === 'no',
  ) &&
  (!f.diet || food.diet?.[f.diet] === true);

export type Row = { food: LibraryFood; more?: number; near?: true };

/** Foods for some words, in the Lab's order. Filters leave foods out and never change the order. */
export function findFoods(
  index: SearchIndex,
  query: string,
  filters: Filters,
): Row[] {
  const busy = countFilters(filters) > 0;
  // Flavours of a product are folded into the first; a filter must look inside, so it asks for all of them.
  const hits: Hit[] = searchFoods(index, query, {}, busy ? 10000 : 400);
  return hits
    .filter((hit) => passes(hit.food, filters))
    .map(({ food, more, near }) => ({
      food,
      ...(more ? { more } : {}),
      ...(near ? { near } : {}),
    }));
}

/* ---- The same calories ----------------------------------------------------------------------- */

export type Beside = Portion & { delta: ReturnType<typeof matchFood>['delta'] };
/**
 * How much of `food` gives what the first one gives: the Lab's own matching and rounding. The Lab stops at what it would
 * suggest for a plate; a comparison goes on to `FAR`, because "a kilo and a half of cucumber" is the answer asked for.
 */
export function besideOf(
  first: LabFood,
  basis: number,
  food: LabFood,
  by: MatchBy,
): Beside | { why: 'none' | 'far' | 'small' } {
  if (food.id === first.id) return { ...inBasis(food, basis), delta: null };
  const match = matchFood(first, basis, food, by, { allowStateChange: true });
  if (match.quantity && match.amount !== null)
    return {
      quantity: match.quantity,
      basis: match.amount,
      delta: match.delta,
    };
  if (match.status === 'too-large' && match.exact !== null) {
    const step = stepOf(food);
    const amount = Number((Math.round(match.exact / step) * step).toFixed(3));
    if (amount <= FAR) {
      const [want, got] = [macrosAt(first, basis), macrosAt(food, amount)];
      return {
        ...inBasis(food, amount),
        delta: {
          kcal: got.kcal - want.kcal,
          protein: got.protein - want.protein,
          carbs: got.carbs - want.carbs,
          fat: got.fat - want.fat,
        },
      };
    }
  }
  return {
    why:
      match.status === 'too-large'
        ? 'far'
        : match.status === 'too-small'
          ? 'small'
          : 'none',
  };
}

/* ---- A label --------------------------------------------------------------------------------- */

export const NUTRIENTS = ['kcal', 'protein', 'carbs', 'fat', 'fiber'] as const;
export type Nutrient = (typeof NUTRIENTS)[number];
const PLACES: Record<Nutrient, number> = {
  kcal: 1,
  protein: 2,
  carbs: 2,
  fat: 2,
  fiber: 2,
};
/** A number as it is printed on a pack, for `per` grams or millilitres, per 100. Kept to what the database keeps. */
export function per100Of(
  key: Nutrient,
  printed: number | null,
  per: number,
): number | null {
  if (
    printed === null ||
    !Number.isFinite(printed) ||
    printed < 0 ||
    !(per > 0)
  )
    return null;
  return Number(((printed / per) * 100).toFixed(PLACES[key]));
}
/** 4/4/9 only ever warns, and only past this distance (F16-FR-007). */
export const kcalGap = (
  v: Record<'kcal' | 'protein' | 'carbs' | 'fat', number>,
) => {
  const macros = 4 * v.protein + 4 * v.carbs + 9 * v.fat;
  return Math.abs(v.kcal - macros) > Math.max(20, v.kcal * 0.1)
    ? Math.round(macros)
    : null;
};
