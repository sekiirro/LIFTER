import type { Doc } from '../../lib/nutrition-lab/ops';
import type { LabFood } from '../../lib/nutrition-lab/types';

let n = 0;
/** Deterministic lowercase v4 ids. */
export const id = () =>
  `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

type Extra = Partial<
  Pick<
    LabFood,
    | 'aliases'
    | 'group'
    | 'family'
    | 'state'
    | 'basis'
    | 'servings'
    | 'practical'
    | 'diet'
    | 'popularity'
    | 'brand'
    | 'trust'
    | 'note'
    | 'weight'
    | 'exact'
    | 'line'
  >
>;
export function food(
  slug: string,
  ar: string,
  en: string,
  [kcal, protein, carbs, fat]: [number, number, number, number],
  extra: Extra = {},
): LabFood {
  return {
    id: id(),
    version: 1,
    slug,
    names: { ar, en },
    aliases: [],
    brand: null,
    group: null,
    family: slug,
    state: 'ready',
    basis: 'g',
    per100: { kcal, protein, carbs, fat, fiber: null },
    servings: [],
    practical: { step: 10, min: 30, typical: 150, max: 400 },
    contains: null,
    diet: { pork: false, alcohol: false, vegetarian: false, vegan: false },
    popularity: 2,
    trust: 'verified',
    note: null,
    weight: 20 + 25 * ((extra.popularity ?? 2) - 1),
    exact: false,
    line: null,
    origin: null,
    ...extra,
  };
}
const piece = (unitKey: string, ar: string, en: string, quantity: number) => ({
  unitKey,
  ar,
  en,
  quantity,
});

/** USDA SR Legacy values per 100 g, rounded as published. */
export const F = {
  chicken: food(
    'chicken-breast-grilled',
    'صدور فراخ مشوية',
    'Grilled chicken breast',
    [165, 31.02, 0, 3.57],
    {
      group: 'poultry',
      state: 'cooked',
      aliases: ['فراخ', 'صدور دجاج', 'firakh'],
      popularity: 3,
      family: 'chicken-breast',
    },
  ),
  chickenRaw: food(
    'chicken-breast-raw',
    'صدور فراخ نية',
    'Raw chicken breast',
    [120, 22.5, 0, 2.62],
    {
      group: 'poultry',
      state: 'raw',
      aliases: ['فراخ'],
      popularity: 3,
      family: 'chicken-breast',
    },
  ),
  tuna: food(
    'tuna-water',
    'تونة بالمية',
    'Tuna in water',
    [86, 19.44, 0, 0.96],
    { group: 'fish', state: 'drained' },
  ),
  beef: food(
    'beef-lean',
    'لحمة بتلو مشوية',
    'Beef patty',
    [250, 25.93, 0, 15.41],
    { group: 'red-meat', state: 'cooked' },
  ),
  egg: food(
    'egg-boiled',
    'بيض مسلوق',
    'Boiled egg',
    [155, 12.58, 1.12, 10.61],
    {
      group: 'egg',
      state: 'cooked',
      aliases: ['بيضة', 'eggs'],
      servings: [piece('large', 'بيضة', 'Egg', 50)],
      practical: { step: 50, min: 50, typical: 150, max: 300 },
    },
  ),
  rice: food(
    'rice-white-cooked',
    'رز أبيض مطبوخ',
    'White rice, cooked',
    [130, 2.69, 28.17, 0.28],
    {
      group: 'rice-grain',
      state: 'cooked',
      aliases: ['رز', 'أرز', 'roz'],
      popularity: 3,
      family: 'rice',
    },
  ),
  riceRaw: food(
    'rice-white-dry',
    'رز أبيض ني',
    'White rice, dry',
    [365, 7.13, 79.95, 0.66],
    {
      group: 'rice-grain',
      state: 'dry',
      aliases: ['رز', 'أرز'],
      family: 'rice',
      practical: { step: 5, min: 20, typical: 70, max: 200 },
    },
  ),
  potato: food(
    'potato-boiled',
    'بطاطس مسلوقة',
    'Boiled potato',
    [86, 1.71, 20.01, 0.1],
    { group: 'starchy-veg', state: 'cooked' },
  ),
  pita: food('bread-pita', 'عيش شامي', 'Pita bread', [275, 9.1, 55.7, 1.2], {
    group: 'bread',
    servings: [piece('loaf', 'رغيف', 'Loaf', 60)],
    practical: { step: 30, min: 30, typical: 60, max: 180 },
    aliases: ['عيش'],
  }),
  oats: food('oats', 'شوفان', 'Oats', [379, 13.15, 67.7, 6.52], {
    group: 'cereal',
    state: 'dry',
    aliases: ['oatmeal'],
    practical: { step: 5, min: 20, typical: 60, max: 150 },
    popularity: 3,
  }),
  milk: food(
    'milk-whole',
    'لبن كامل الدسم',
    'Whole milk',
    [61, 3.15, 4.8, 3.25],
    {
      group: 'milk',
      basis: 'ml',
      aliases: ['لبن', 'حليب'],
      servings: [piece('cup', 'كوب', 'Cup', 240)],
      practical: { step: 50, min: 100, typical: 250, max: 600 },
    },
  ),
  milkSkim: food(
    'milk-skim',
    'لبن خالي الدسم',
    'Skimmed milk',
    [34, 3.37, 4.96, 0.08],
    {
      group: 'milk',
      basis: 'ml',
      aliases: ['لبن', 'حليب'],
      servings: [piece('cup', 'كوب', 'Cup', 240)],
      practical: { step: 50, min: 100, typical: 250, max: 600 },
    },
  ),
  banana: food('banana', 'موز', 'Banana', [89, 1.09, 22.84, 0.33], {
    group: 'fruit',
    servings: [piece('medium', 'واحدة', 'Medium', 118)],
    practical: { step: 118, min: 59, typical: 118, max: 354 },
  }),
  oil: food('olive-oil', 'زيت زيتون', 'Olive oil', [884, 0, 0, 100], {
    group: 'oil-fat',
    servings: [piece('tbsp', 'معلقة كبيرة', 'Tablespoon', 13.5)],
    practical: { step: 1, min: 3, typical: 10, max: 40 },
  }),
  whey: food('whey', 'واي بروتين', 'Whey protein', [359, 58.14, 29.07, 1.16], {
    group: 'protein-supplement',
    servings: [piece('scoop', 'سكوب', 'Scoop', 30)],
    practical: { step: 5, min: 15, typical: 30, max: 60 },
  }),
  spleen: food(
    'pork-spleen',
    'طحال خنزير',
    'Pork spleen',
    [149, 28.2, 0, 3.2],
    {
      group: 'red-meat',
      state: 'cooked',
      diet: { pork: true, alcohol: false, vegetarian: false, vegan: false },
    },
  ),
  handmade: food('x', 'أكلة ضافها كوتش', 'Coach food', [100, 20, 0, 1], {
    practical: null,
    group: null,
    popularity: null,
  }),
};
export const ALL = Object.values(F);

const g = (value: number) => ({
  value: String(value),
  unit: { kind: 'basis' as const, value: 'g' as const },
});
export const item = (
  f: LabFood,
  value: number,
  note: string | null = null,
) => ({
  id: id(),
  foodId: f.id,
  foodVersion: f.version,
  quantity: { ...g(value), unit: { kind: 'basis' as const, value: f.basis } },
  note,
  alternatives: [] as Doc['meals'] extends undefined
    ? never
    : NonNullable<Doc['meals']>[number]['items'][number]['alternatives'],
});
export const meal = (
  name: string,
  items: ReturnType<typeof item>[],
): NonNullable<Doc['meals']>[number] => ({
  id: id(),
  name: { ar: name, en: name },
  note: null,
  recipeUrl: null,
  items,
});
export function plan(meals: NonNullable<Doc['meals']>): Doc {
  const type = id();
  return {
    schemaVersion: 1,
    structure: 'single_day',
    title: { ar: 'خطة', en: 'Plan' },
    notes: null,
    implicitDayTypeId: type,
    dayTypes: [
      {
        id: type,
        name: { ar: 'كل يوم', en: 'Every day' },
        trainingDay: false,
        targets: null,
      },
    ],
    meals,
  };
}
