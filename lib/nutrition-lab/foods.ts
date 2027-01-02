/** The lab's food index: catalogue foods plus exact older versions a plan still points at. Pure. */
import {
  snapshotMapKey,
  type NutritionSnapshotEntry,
  type NutritionSnapshotMap,
} from '../plans/nutrition/macros';
import type {
  NutritionQuantity,
  NutritionQuantityUnit,
} from '../plans/nutrition/types';
import { normalizeName } from './text';
import { atOnce, type Work } from './turns';
import type { LabFood, Macros } from './types';

export type FoodKey = `${string}@${number}`;
export const foodKey = (id: string, version: number): FoodKey =>
  `${id}@${version}`;

const text = (value: number) => {
  const plain = String(value);
  return plain.includes('e') ? value.toFixed(6) : plain;
};

/** Snapshot entries the canonical totals engine understands: one for the basis, one per serving. */
export function snapshotEntries(food: LabFood): NutritionSnapshotEntry[] {
  const core = {
    foodId: food.id,
    version: food.version,
    names: food.names,
    basis: food.basis,
    productIdentity: food.slug ?? food.names.en,
    preparationIdentity: food.state,
    weighingState:
      food.state === 'raw' || food.state === 'dry'
        ? ('raw' as const)
        : food.state === 'cooked'
          ? ('cooked' as const)
          : ('not_applicable' as const),
  };
  const values = {
    kcal: text(food.per100.kcal),
    protein: text(food.per100.protein),
    carbs: text(food.per100.carbs),
    fat: text(food.per100.fat),
    fiber: food.per100.fiber === null ? null : text(food.per100.fiber),
  };
  return [
    { kind: 'basis', ...core, per100: values },
    ...food.servings.map((serving): NutritionSnapshotEntry => ({
      kind: 'serving',
      unitKey: serving.unitKey,
      snapshot: {
        ...core,
        ...values,
        serving: {
          servingId: serving.unitKey,
          labels: { ar: serving.ar, en: serving.en },
          basisQuantity: text(serving.quantity),
        },
      },
    })),
  ];
}

/** Rebuild a lab food from saved snapshot entries: an exact version the catalogue no longer lists. */
export function foodsFromEntries(
  entries: readonly NutritionSnapshotEntry[],
): LabFood[] {
  const out = new Map<FoodKey, LabFood>();
  for (const entry of entries) {
    const source = entry.kind === 'basis' ? entry : entry.snapshot;
    const values = entry.kind === 'basis' ? entry.per100 : entry.snapshot;
    const known = entry.kind === 'basis' ? entry.known : undefined;
    const key = foodKey(source.foodId, source.version);
    let food = out.get(key);
    if (!food) {
      food = {
        id: source.foodId,
        version: source.version,
        slug: null,
        names: {
          ar: source.names.ar ?? source.names.en ?? '',
          en: source.names.en ?? source.names.ar ?? '',
        },
        aliases: [],
        brand: null,
        group: null,
        family: null,
        state:
          source.weighingState === 'not_applicable'
            ? 'ready'
            : source.weighingState,
        basis: source.basis,
        per100: {
          kcal: Number(values.kcal),
          protein: Number(values.protein),
          carbs: Number(values.carbs),
          fat: Number(values.fat),
          fiber: values.fiber === null ? null : Number(values.fiber),
        },
        servings: [],
        practical: null,
        contains: (known?.contains ?? null) as LabFood['contains'],
        diet: (known?.diet ?? null) as LabFood['diet'],
        popularity: null,
        trust: 'verified',
        note: null,
        weight: 0,
        exact: false,
        line: null,
        origin: null,
      };
      out.set(key, food);
    }
    if (entry.kind === 'serving') {
      const labels = entry.snapshot.serving.labels;
      food.servings.push({
        unitKey: entry.unitKey,
        ar: labels.ar ?? labels.en ?? entry.unitKey,
        en: labels.en ?? labels.ar ?? entry.unitKey,
        quantity: Number(entry.snapshot.serving.basisQuantity),
      });
    }
  }
  return [...out.values()];
}

const FOLDED = new WeakMap<LabFood, [string, string]>();
/** A food's names as they are compared, folded once. */
export function foldedNames(food: LabFood): [string, string] {
  let names = FOLDED.get(food);
  if (!names) {
    names = [normalizeName(food.names.ar), normalizeName(food.names.en)];
    FOLDED.set(food, names);
  }
  return names;
}
export function* foldingNames(foods: readonly LabFood[]): Work<true> {
  for (const food of foods) {
    yield;
    foldedNames(food);
  }
  return true;
}

export type FoodIndex = {
  /** Current catalogue foods, the only ones offered for adding. */
  list: LabFood[];
  byKey: Map<string, LabFood>;
  byId: Map<string, LabFood>;
  snapshots: NutritionSnapshotMap;
};

export const buildFoodIndex = (
  catalogue: readonly LabFood[],
  documentFoods: readonly LabFood[] = [],
): FoodIndex => atOnce(foodIndexing(catalogue, documentFoods));

/** The same index, made in steps. `from` is one to go on from: its foods stay as they are. */
export function* foodIndexing(
  catalogue: readonly LabFood[],
  documentFoods: readonly LabFood[] = [],
  from?: FoodIndex,
): Work<FoodIndex> {
  const byKey = new Map<string, LabFood>(from?.byKey);
  const byId = new Map<string, LabFood>(from?.byId);
  const snapshots: NutritionSnapshotMap = Object.assign(
    Object.create(null),
    from?.snapshots,
  );
  const add = (food: LabFood) => {
    const key = foodKey(food.id, food.version);
    if (byKey.has(key)) return;
    byKey.set(key, food);
    for (const entry of snapshotEntries(food)) {
      const unit: NutritionQuantityUnit =
        entry.kind === 'basis'
          ? { kind: 'basis', value: entry.basis }
          : { kind: 'serving', unitKey: entry.unitKey };
      snapshots[snapshotMapKey(food.id, food.version, unit)] = entry;
    }
  };
  for (const food of catalogue) {
    yield;
    add(food);
    byId.set(food.id, food);
  }
  for (const food of documentFoods) {
    add(food);
    if (!byId.has(food.id)) byId.set(food.id, food);
  }
  return { list: from?.list ?? [...catalogue], byKey, byId, snapshots };
}

/** How many grams or millilitres one unit is. null when the unit does not belong to the food. */
export function unitSize(
  food: LabFood,
  unit: NutritionQuantityUnit,
): number | null {
  if (unit.kind === 'basis') return unit.value === food.basis ? 1 : null;
  return (
    food.servings.find((serving) => serving.unitKey === unit.unitKey)
      ?.quantity ?? null
  );
}

export function basisAmount(
  food: LabFood,
  quantity: NutritionQuantity,
): number | null {
  const size = unitSize(food, quantity.unit);
  const value = Number(quantity.value);
  return size === null || !(value > 0) ? null : size * value;
}

export function macrosAt(food: LabFood, amount: number): Macros {
  return {
    kcal: (food.per100.kcal * amount) / 100,
    protein: (food.per100.protein * amount) / 100,
    carbs: (food.per100.carbs * amount) / 100,
    fat: (food.per100.fat * amount) / 100,
  };
}

export const ZERO: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
export const addMacros = (a: Macros, b: Macros): Macros => ({
  kcal: a.kcal + b.kcal,
  protein: a.protein + b.protein,
  carbs: a.carbs + b.carbs,
  fat: a.fat + b.fat,
});

/** The catalogue gives every food a plain "100 g" row. It is a reference, never a piece someone counts. */
export const isReference = (serving: LabFood['servings'][number]) =>
  serving.unitKey === 'reference' ||
  /^\s*100\s*(g|ml|جم|مل)\s*$/i.test(serving.en);

/** One whole thing a person counts. A cup, a spoon, "about 23 pieces" or a printed serving is not one. */
const WHOLE =
  /^(بيض|بياض|صفار|برتقال|تفاح|تمر|موز|خيار|بصل|جزر|جمبري|حباي|زيتون|سردين|شريح|رغيف|بار|بسكوت|تورتيلا|فيليه|دبوس|فص|قطع|كبد|كوز|لوح|واحد|ورك|عود|ورق|سندوتش|علب|عبو|زجاج|ازاز|كيس|ظرف)/;
const WHOLE_EN =
  /\b(piece|egg|slice|loaf|bar|fruit|medium|whole|each|date|can|pot|bottle|packet|bag)\b/;

/** The countable serving of a food: a medium one when several sizes are listed. */
export function pieceOf(food: LabFood) {
  const whole = food.servings.filter(
    (serving) =>
      !isReference(serving) &&
      (WHOLE.test(normalizeName(serving.ar)) ||
        (!/[\u0600-\u06ff]/.test(serving.ar) &&
          WHOLE_EN.test(serving.en.toLowerCase()))),
  );
  return whole.find((serving) => /وسط/.test(serving.ar)) ?? whole[0];
}

/** Said in pieces, not in grams: "a banana", "a loaf", "two eggs". */
const BY_PIECE = new Set(['egg', 'fruit', 'bread', 'yogurt']);

/** The unit a person would reach for first: a whole piece when the food is counted, else g or ml. */
export function defaultQuantity(food: LabFood): {
  value: number;
  unit: NutritionQuantityUnit;
} {
  const { practical } = food;
  const step = practical?.step ?? 0;
  const whole =
    food.group !== null && BY_PIECE.has(food.group) ? pieceOf(food) : undefined;
  const piece =
    (step >= 15
      ? food.servings.find(
          (serving) =>
            !isReference(serving) && Math.abs(serving.quantity - step) < 0.5,
        )
      : undefined) ??
    (whole && practical && whole.quantity <= practical.max ? whole : undefined);
  if (piece && practical)
    return {
      value: Math.max(1, Math.round(practical.typical / piece.quantity)),
      unit: { kind: 'serving', unitKey: piece.unitKey },
    };
  return {
    value: food.practical?.typical ?? 100,
    unit: { kind: 'basis', value: food.basis },
  };
}
