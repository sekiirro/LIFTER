/**
 * Synthetic plans for tests: real plan documents, totals from the product's own engine,
 * invented people. Deterministic, so every visit and every capture shows the same library.
 */
import { buildFoodIndex, macrosAt } from '../../../lib/nutrition-lab/foods';
import type { LabFood } from '../../../lib/nutrition-lab/types';
import type {
  NutritionDocumentV1,
  NutritionItem,
} from '../../../lib/plans/nutrition/types';
import {
  versionFacts,
  type MealWithMark,
} from '../../../lib/plan-discovery/facts';
import type {
  Goal,
  PlanEntry,
  VersionFacts,
} from '../../../lib/plan-discovery/types';
import { FOOD_BY_SLUG, SAMPLE_FOODS } from './sample-foods';

export const FOODS = buildFoodIndex(SAMPLE_FOODS);
export const foodName = (id: string, version: number) => {
  const food = FOODS.byKey.get(`${id}@${version}`);
  return food
    ? {
        ar: food.names.ar,
        en: food.names.en,
        short: SHORT[food.slug!] ?? {
          ar: food.names.ar.split(' ')[0]!,
          en: food.names.en.split(' ').at(-1)!,
        },
        words: food.aliases,
      }
    : undefined;
};
/** The names a coach would say. In the product they come from the catalogue's food family. */
const SHORT: Record<string, { ar: string; en: string }> = {
  'chicken-breast': { ar: 'فراخ', en: 'Chicken' },
  'chicken-thigh': { ar: 'فراخ', en: 'Chicken' },
  whey: { ar: 'واي بروتين', en: 'Whey' },
  'rice-cakes': { ar: 'رايس كيك', en: 'Rice cakes' },
  'peanut-butter': { ar: 'زبدة فول', en: 'Peanut butter' },
  'beef-mince': { ar: 'لحمة', en: 'Beef' },
  steak: { ar: 'لحمة', en: 'Steak' },
  'egg-white': { ar: 'بيض', en: 'Egg' },
  egg: { ar: 'بيض', en: 'Egg' },
  foul: { ar: 'فول', en: 'Foul' },
  'greek-yogurt': { ar: 'زبادي', en: 'Yogurt' },
  yogurt: { ar: 'زبادي', en: 'Yogurt' },
  'sweet-potato': { ar: 'بطاطا', en: 'Sweet potato' },
  baladi: { ar: 'عيش', en: 'Baladi bread' },
  quraish: { ar: 'جبنة قريش', en: 'Quraish cheese' },
  feta: { ar: 'جبنة بيضاء', en: 'White cheese' },
};
/** "Today" for the samples, so relative dates never drift between captures. */
export const NOW = Date.parse('2026-12-24T09:00:00.000Z');
const DAY = 86_400_000;
export const ago = (days: number) => new Date(NOW - days * DAY).toISOString();

type Random = () => number;
const random = (seed: number): Random => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const uuid = (r: Random) => {
  const h = Array.from({ length: 32 }, () => Math.floor(r() * 16).toString(16));
  h[12] = '4';
  h[16] = '89ab'[Math.floor(r() * 4)]!;
  const s = h.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
};
const pick = <T>(r: Random, list: readonly T[]): T =>
  list[Math.floor(r() * list.length)]!;

/** P grows with protein, C with the rest of the calories, the others stay as written. */
type Part = [slug: string, grams: number, role?: 'P' | 'C'];
type Recipe = Part[];
const BREAKFAST: Recipe[] = [
  [
    ['foul', 200, 'C'],
    ['baladi', 90, 'C'],
    ['egg', 100, 'P'],
    ['cucumber', 100],
    ['olive-oil', 5],
  ],
  [
    ['oats', 60, 'C'],
    ['milk', 250],
    ['banana', 118],
    ['whey', 30, 'P'],
  ],
  [
    ['quraish', 150, 'P'],
    ['baladi', 90, 'C'],
    ['tomato', 100],
    ['olive-oil', 5],
  ],
  [
    ['egg', 150, 'P'],
    ['toast', 56, 'C'],
    ['feta', 30],
    ['cucumber', 100],
  ],
  [
    ['greek-yogurt', 250, 'P'],
    ['oats', 40, 'C'],
    ['honey', 15],
    ['almonds', 15],
  ],
  [
    ['egg-white', 165, 'P'],
    ['egg', 50],
    ['toast', 56, 'C'],
    ['tomato', 100],
  ],
];
const LUNCH: Recipe[] = [
  [
    ['chicken-breast', 150, 'P'],
    ['rice', 200, 'C'],
    ['salad', 150],
    ['olive-oil', 5],
  ],
  [
    ['kofta', 150, 'P'],
    ['baladi', 90, 'C'],
    ['salad', 150],
  ],
  [
    ['tilapia', 200, 'P'],
    ['brown-rice', 200, 'C'],
    ['salad', 150],
    ['olive-oil', 10],
  ],
  [
    ['pasta', 250, 'C'],
    ['beef-mince', 120, 'P'],
    ['tomato', 100],
  ],
  [
    ['steak', 150, 'P'],
    ['potato', 250, 'C'],
    ['green-beans', 150],
    ['olive-oil', 5],
  ],
  [
    ['chicken-thigh', 150, 'P'],
    ['molokhia', 200],
    ['rice', 180, 'C'],
  ],
  [
    ['liver', 150, 'P'],
    ['baladi', 90, 'C'],
    ['salad', 150],
    ['olive-oil', 5],
  ],
  [
    ['shrimp', 180, 'P'],
    ['rice', 200, 'C'],
    ['vegetables', 150],
  ],
  [
    ['koshari', 300, 'C'],
    ['chicken-breast', 100, 'P'],
    ['salad', 100],
  ],
  [
    ['lentils', 250, 'C'],
    ['chicken-breast', 130, 'P'],
    ['baladi', 45],
    ['salad', 100],
  ],
  [
    ['lentils', 250, 'C'],
    ['egg', 100, 'P'],
    ['baladi', 45],
    ['salad', 100],
  ],
];
const DINNER: Recipe[] = [
  [
    ['tuna', 120, 'P'],
    ['baladi', 45, 'C'],
    ['salad', 150],
    ['olive-oil', 10],
  ],
  [
    ['quraish', 200, 'P'],
    ['toast', 56, 'C'],
    ['cucumber', 100],
    ['olive-oil', 5],
  ],
  [
    ['chicken-breast', 120, 'P'],
    ['sweet-potato', 200, 'C'],
    ['vegetables', 150],
  ],
  [
    ['egg', 100, 'P'],
    ['foul', 150, 'C'],
    ['baladi', 45, 'C'],
    ['tomato', 100],
  ],
  [
    ['greek-yogurt', 250, 'P'],
    ['banana', 118],
    ['peanut-butter', 16],
  ],
  [
    ['turkey', 100, 'P'],
    ['toast', 56, 'C'],
    ['feta', 30],
    ['cucumber', 100],
  ],
];
const SNACK: Recipe[] = [
  [
    ['whey', 30, 'P'],
    ['banana', 118],
  ],
  [
    ['apple', 180],
    ['almonds', 20],
  ],
  [
    ['yogurt', 170],
    ['dates', 24],
  ],
  [
    ['rice-cakes', 27, 'C'],
    ['peanut-butter', 16],
  ],
  [
    ['greek-yogurt', 170, 'P'],
    ['strawberry', 150],
  ],
  [
    ['orange', 130],
    ['peanuts', 20],
  ],
];
const TRAINING: Recipe[] = [
  [
    ['rice-cakes', 27, 'C'],
    ['honey', 20],
    ['banana', 118],
  ],
  [
    ['whey', 30, 'P'],
    ['dates', 40],
  ],
];
const NAMES: Record<string, { ar: string; en: string }> = {
  breakfast: { ar: 'الفطار', en: 'Breakfast' },
  lunch: { ar: 'الغدا', en: 'Lunch' },
  dinner: { ar: 'العشا', en: 'Dinner' },
  snack: { ar: 'سناك', en: 'Snack' },
  snack2: { ar: 'سناك بالليل', en: 'Evening snack' },
  training: { ar: 'بعد التمرين', en: 'After training' },
};
const SWAPS: Record<string, string[]> = {
  'chicken-breast': ['tilapia', 'tuna', 'steak'],
  rice: ['pasta', 'potato', 'sweet-potato'],
  baladi: ['toast', 'rice'],
  egg: ['quraish', 'egg-white'],
  almonds: ['peanuts'],
  banana: ['apple', 'orange'],
};

type DaySpec = {
  kcal: number;
  protein: number;
  meals: 3 | 4 | 5 | 6;
  training?: boolean;
  name?: { ar: string; en: string };
};
export type PlanSpec = {
  seed: number;
  days: DaySpec[];
  avoid?: string[];
  use?: Partial<Record<'breakfast' | 'lunch' | 'dinner', number>>;
  swaps?: boolean;
  notes?: boolean;
  person?: string;
  missing?: boolean;
};

const amount = (food: LabFood, grams: number) => {
  const step = food.practical!.step;
  return Math.max(step, Math.round(grams / step) * step);
};
function buildDay(r: Random, spec: DaySpec, plan: PlanSpec): MealWithMark[] {
  const ok = (recipe: Recipe) =>
    !plan.avoid?.some((slug) => recipe.some(([s]) => s === slug));
  const from = (list: Recipe[], fixed?: number) =>
    fixed !== undefined
      ? list[fixed]!
      : pick(r, list.filter(ok).length ? list.filter(ok) : list);
  const layout: [string, Recipe][] = [
    ['breakfast', from(BREAKFAST, plan.use?.breakfast)],
  ];
  if (spec.meals >= 4) layout.push(['snack', from(SNACK)]);
  layout.push(['lunch', from(LUNCH, plan.use?.lunch)]);
  if (spec.training) layout.push(['training', from(TRAINING)]);
  if (spec.meals >= 6 && !spec.training)
    layout.push(['training', from(TRAINING)]);
  layout.push(['dinner', from(DINNER, plan.use?.dinner)]);
  if (spec.meals >= 5) layout.push(['snack2', from(SNACK)]);
  // Two unknowns, two targets: how much the protein foods and the energy foods must grow.
  const sum = {
    P: { kcal: 0, protein: 0 },
    C: { kcal: 0, protein: 0 },
    fixed: { kcal: 0, protein: 0 },
  };
  for (const [, recipe] of layout)
    for (const [slug, grams, role] of recipe) {
      const m = macrosAt(FOOD_BY_SLUG.get(slug)!, grams);
      const bucket = sum[role ?? 'fixed'];
      bucket.kcal += m.kcal;
      bucket.protein += m.protein;
    }
  const det = sum.P.kcal * sum.C.protein - sum.C.kcal * sum.P.protein;
  const needK = spec.kcal - sum.fixed.kcal;
  const needP = spec.protein - sum.fixed.protein;
  const clamp = (x: number) => Math.min(2.8, Math.max(0.35, x));
  const p = clamp((needK * sum.C.protein - sum.C.kcal * needP) / det);
  const c = clamp((needK - p * sum.P.kcal) / sum.C.kcal);
  const meals = layout.map(([slot, recipe]): MealWithMark => ({
    id: uuid(r),
    name: { ...NAMES[slot]! },
    note: null,
    recipeUrl: null,
    ...(slot === 'training' && spec.training
      ? { trainingOnly: true as const }
      : {}),
    items: recipe.map(([slug, grams, role]): NutritionItem => {
      const food = FOOD_BY_SLUG.get(slug)!;
      const g = amount(food, grams * (role === 'P' ? p : role === 'C' ? c : 1));
      const serving = food.servings[0];
      const pieces = serving ? g / serving.quantity : 0;
      const counted =
        serving && Math.abs(pieces * 2 - Math.round(pieces * 2)) < 0.02;
      return {
        id: uuid(r),
        foodId: food.id,
        foodVersion: 1,
        quantity: counted
          ? {
              value: String(Math.round(pieces * 2) / 2),
              unit: { kind: 'serving', unitKey: serving.unitKey },
            }
          : { value: String(g), unit: { kind: 'basis', value: food.basis } },
        note: null,
        alternatives: (plan.swaps ? (SWAPS[slug] ?? []) : [])
          .filter((swap) => !plan.avoid?.includes(swap))
          .map((swap) => {
            const other = FOOD_BY_SLUG.get(swap)!;
            return {
              id: uuid(r),
              foodId: other.id,
              foodVersion: 1,
              quantity: {
                value: String(
                  amount(other, (g * food.per100.kcal) / other.per100.kcal),
                ),
                unit: { kind: 'basis' as const, value: other.basis },
              },
            };
          }),
      };
    }),
  }));
  // One last nudge on the biggest energy food, the way a coach finishes a day.
  const total = () =>
    meals
      .flatMap((m) => m.items)
      .reduce((k, item) => {
        const food = FOODS.byId.get(item.foodId)!;
        const size =
          item.quantity.unit.kind === 'basis' ? 1 : food.servings[0]!.quantity;
        return (
          k + (food.per100.kcal * Number(item.quantity.value) * size) / 100
        );
      }, 0);
  for (const slug of [
    'rice',
    'potato',
    'pasta',
    'brown-rice',
    'sweet-potato',
    'foul',
    'koshari',
    'lentils',
  ]) {
    const item = meals
      .flatMap((m) => m.items)
      .find(
        (i) =>
          i.foodId === FOOD_BY_SLUG.get(slug)!.id &&
          i.quantity.unit.kind === 'basis',
      );
    if (!item) continue;
    const per = FOOD_BY_SLUG.get(slug)!.per100.kcal / 100;
    const next =
      Math.round(
        (Number(item.quantity.value) + (spec.kcal - total()) / per) / 5,
      ) * 5;
    if (next >= 50 && next <= 520)
      item.quantity = { ...item.quantity, value: String(next) };
    break;
  }
  return meals;
}

export function buildDocument(spec: PlanSpec): NutritionDocumentV1 {
  const r = random(spec.seed);
  const types = spec.days.map((day, i) => ({
    id: uuid(r),
    name: day.name ?? {
      ar: spec.days.length > 1 ? `يوم ${i + 1}` : 'كل يوم',
      en: spec.days.length > 1 ? `Day ${i + 1}` : 'Every day',
    },
    trainingDay: Boolean(day.training),
    targets: {
      kcal: String(Math.round(day.kcal / 50) * 50),
      protein: String(day.protein),
      carbs: '200',
      fat: '60',
    },
  }));
  const shell = {
    schemaVersion: 1 as const,
    dayTypes: types,
    title: null,
    notes:
      spec.notes && spec.person
        ? `${spec.person}: قولون عصبي وعلاج ضغط. نراجع التحاليل بعد أسبوعين.`
        : null,
  };
  const days = spec.days.map((day) => buildDay(r, day, spec));
  if (spec.notes) {
    const lunch = days[0]!.find((m) => m.name.en === 'Lunch')!;
    lunch.note = `${spec.person?.split(' ')[0] ?? 'العميل'} بيرجع من الشغل 5، يستنى لحد ما يهدى وياكل.`;
    lunch.items[0]!.note = 'يتشوي من غير زيت.';
  }
  if (spec.missing) days[0]![1]!.items[0]!.foodVersion = 9;
  return spec.days.length === 1
    ? {
        ...shell,
        structure: 'single_day',
        implicitDayTypeId: types[0]!.id,
        meals: days[0]!,
      }
    : {
        ...shell,
        structure: 'cycle',
        days: days.map((meals, i) => ({
          dayIndex: i,
          dayTypeId: types[i]!.id,
          meals,
          note: null,
        })),
      };
}

export type SampleVersion = { version: number; at: string; spec: PlanSpec };
export type SamplePlan = Omit<PlanEntry, 'versions'> & {
  specs: SampleVersion[];
};
export type SampleLibrary = {
  entries: PlanEntry[];
  document: (entryId: string, version: number) => NutritionDocumentV1 | null;
};

const documents = new Map<string, NutritionDocumentV1>();
export function toLibrary(plans: SamplePlan[]): SampleLibrary {
  const byId = new Map(plans.map((plan) => [plan.id, plan]));
  const document = (entryId: string, version: number) => {
    const key = `${entryId}@${version}`;
    const known = documents.get(key);
    if (known) return known;
    const spec = byId
      .get(entryId)
      ?.specs.find((s) => s.version === version)?.spec;
    if (!spec) return null;
    const built = buildDocument(spec);
    documents.set(key, built);
    return built;
  };
  const entries = plans.map(({ specs, ...entry }): PlanEntry => ({
    ...entry,
    versions: specs.map((s): VersionFacts =>
      versionFacts(document(entry.id, s.version)!, FOODS.snapshots, foodName, {
        version: s.version,
        at: s.at,
      }),
    ),
  }));
  return { entries, document };
}

type T = [
  name: string,
  goal: Goal | null,
  kcal: number,
  protein: number,
  meals: 3 | 4 | 5 | 6,
  extra?: Partial<Omit<SamplePlan, 'specs'>> &
    Partial<PlanSpec> & {
      cycle?: DaySpec[];
      training?: boolean;
      edited?: number;
      v?: number;
    },
];
const TRAIN = { ar: 'يوم تمرين', en: 'Training day' };
const REST = { ar: 'يوم راحة', en: 'Rest day' };
const HIGH = { ar: 'يوم كارب عالي', en: 'High carb day' };

const TEMPLATES: T[] = [
  [
    'تنشيف كلاسيك',
    'cut',
    1798,
    150,
    4,
    {
      seed: 1002,
      favourite: true,
      uses: 14,
      usedAt: ago(1),
      tags: ['egyptian'],
      swaps: true,
      use: { breakfast: 0, lunch: 0, dinner: 0 },
    },
  ],
  [
    'تنشيف من غير لبن',
    'cut',
    1825,
    145,
    4,
    {
      uses: 9,
      usedAt: ago(3),
      tags: ['dairy-free'],
      avoid: ['milk', 'greek-yogurt', 'yogurt', 'quraish', 'feta', 'whey'],
      use: { lunch: 2, dinner: 2 },
    },
  ],
  [
    'تنشيف الموظفين، غدا في الشغل',
    'cut',
    1780,
    140,
    3,
    { uses: 7, usedAt: ago(6), tags: ['quick'], use: { lunch: 3 } },
  ],
  [
    'Lean cut 1900',
    'cut',
    1900,
    165,
    4,
    {
      uses: 5,
      usedAt: ago(12),
      tags: [],
      swaps: true,
      use: { breakfast: 1, lunch: 4 },
    },
  ],
  [
    'تنشيف بنات 1500',
    'cut',
    1500,
    115,
    4,
    {
      favourite: true,
      uses: 11,
      usedAt: ago(2),
      tags: [],
      use: { breakfast: 4, lunch: 0, dinner: 1 },
    },
  ],
  [
    'تنشيف بنات خفيف',
    'cut',
    1400,
    105,
    3,
    {
      uses: 4,
      usedAt: ago(20),
      tags: ['quick'],
      use: { breakfast: 2, lunch: 2 },
    },
  ],
  [
    'تنشيف 1800',
    'cut',
    1960,
    150,
    4,
    {
      uses: 3,
      usedAt: ago(41),
      tags: [],
      v: 3,
      use: { breakfast: 3, lunch: 1 },
    },
  ],
  [
    'تنشيف اقتصادي فول وعدس',
    'cut',
    1700,
    110,
    4,
    {
      uses: 8,
      usedAt: ago(9),
      tags: ['budget', 'egyptian'],
      use: { breakfast: 0, lunch: 9, dinner: 3 },
    },
  ],
  [
    'تنشيف مع تمرين بالليل',
    'cut',
    2020,
    160,
    5,
    { uses: 6, usedAt: ago(5), tags: [], training: true, use: { lunch: 0 } },
  ],
  [
    'تنشيف سمك وجمبري',
    'cut',
    1850,
    155,
    4,
    {
      uses: 2,
      usedAt: ago(33),
      tags: [],
      use: { breakfast: 5, lunch: 7, dinner: 0 },
    },
  ],
  [
    'مرحلة أولى لعميل بيتمرن الصبح بدري وشغله مكتبي من 9 لـ 5 ومش بيحب يطبخ كتير',
    'cut',
    2100,
    160,
    4,
    { uses: 1, usedAt: ago(60), tags: ['quick'], use: { dinner: 5 } },
  ],
  [
    'تنشيف تدوير كارب',
    'cut',
    1850,
    155,
    4,
    {
      uses: 4,
      usedAt: ago(15),
      tags: [],
      cycle: [
        { kcal: 1700, protein: 155, meals: 4, name: REST },
        { kcal: 1900, protein: 155, meals: 4, training: true, name: TRAIN },
        { kcal: 2300, protein: 150, meals: 5, training: true, name: HIGH },
      ],
    },
  ],
  [
    'أسبوع تنشيف كامل',
    'cut',
    1800,
    145,
    4,
    {
      uses: 3,
      usedAt: ago(28),
      tags: ['egyptian'],
      cycle: [1790, 1810, 1780, 1820, 1800, 1950, 1790].map((kcal) => ({
        kcal,
        protein: 145,
        meals: 4 as const,
      })),
    },
  ],
  [
    'تنشيف رمضان',
    'cut',
    1750,
    135,
    3,
    {
      uses: 6,
      usedAt: ago(280),
      tags: ['ramadan', 'egyptian'],
      use: { breakfast: 2, lunch: 5 },
    },
  ],
  [
    'Cut, high protein',
    'cut',
    2000,
    195,
    5,
    {
      uses: 5,
      usedAt: ago(18),
      tags: [],
      use: { breakfast: 5, lunch: 0, dinner: 2 },
    },
  ],
  [
    'تنشيف 2200 للطوال',
    'cut',
    2200,
    180,
    5,
    { uses: 4, usedAt: ago(24), tags: [], swaps: true },
  ],
  [
    'ضخامة نضيفة 3000',
    'bulk',
    3000,
    180,
    5,
    {
      favourite: true,
      uses: 12,
      usedAt: ago(4),
      tags: ['egyptian'],
      swaps: true,
      use: { breakfast: 1, lunch: 0 },
    },
  ],
  [
    'ضخامة 3200 مكرونة',
    'bulk',
    3200,
    185,
    5,
    { uses: 5, usedAt: ago(19), tags: [], use: { lunch: 3 } },
  ],
  [
    'ضخامة اقتصادية للطلبة',
    'bulk',
    2800,
    140,
    4,
    {
      uses: 9,
      usedAt: ago(8),
      tags: ['budget', 'student'],
      use: { breakfast: 0, lunch: 8, dinner: 3 },
    },
  ],
  [
    'ضخامة 6 وجبات',
    'bulk',
    3400,
    200,
    6,
    { uses: 3, usedAt: ago(37), tags: [] },
  ],
  [
    'Off-season bulk',
    'bulk',
    3600,
    210,
    6,
    { uses: 1, usedAt: ago(90), tags: [] },
  ],
  [
    'ضخامة بنات',
    'bulk',
    2100,
    120,
    4,
    { uses: 2, usedAt: ago(45), tags: [], use: { breakfast: 4 } },
  ],
  [
    'ضخامة بأيام تمرين',
    'bulk',
    3050,
    185,
    5,
    { uses: 4, usedAt: ago(13), tags: [], training: true },
  ],
  [
    'تثبيت 2200',
    'maintain',
    2200,
    150,
    4,
    {
      uses: 8,
      usedAt: ago(7),
      tags: ['egyptian'],
      swaps: true,
      use: { lunch: 0 },
    },
  ],
  [
    'تثبيت بعد التنشيف',
    'maintain',
    2400,
    160,
    4,
    { uses: 6, usedAt: ago(16), tags: [] },
  ],
  [
    'تثبيت 3 وجبات',
    'maintain',
    2250,
    145,
    3,
    { uses: 3, usedAt: ago(31), tags: ['quick'] },
  ],
  [
    'Maintenance, no dairy',
    'maintain',
    2300,
    150,
    4,
    {
      uses: 2,
      usedAt: ago(52),
      tags: ['dairy-free'],
      avoid: ['milk', 'greek-yogurt', 'yogurt', 'quraish', 'feta', 'whey'],
    },
  ],
  [
    'تثبيت بنات',
    'maintain',
    1800,
    110,
    4,
    { uses: 5, usedAt: ago(11), tags: [] },
  ],
  [
    'إعادة تشكيل مبتدئ',
    'recomp',
    2150,
    165,
    4,
    { uses: 7, usedAt: ago(10), tags: [], swaps: true },
  ],
  [
    'إعادة تشكيل 2400',
    'recomp',
    2400,
    180,
    5,
    { uses: 3, usedAt: ago(29), tags: [] },
  ],
  [
    'Recomp, training days',
    'recomp',
    2350,
    175,
    5,
    { uses: 2, usedAt: ago(48), tags: [], training: true },
  ],
  [
    'نظام كريم القديم',
    null,
    1810,
    130,
    4,
    { uses: 2, usedAt: ago(70), tags: [], use: { lunch: 6 } },
  ],
  [
    'دايت البحر',
    null,
    1790,
    150,
    4,
    { uses: 0, usedAt: null, tags: [], use: { lunch: 7, dinner: 0 } },
  ],
  ['Template 12', null, 2600, 160, 4, { uses: 0, usedAt: null, tags: [] }],
  [
    'نظام المكتب',
    null,
    2050,
    140,
    3,
    { uses: 1, usedAt: ago(120), tags: ['quick'] },
  ],
  [
    'أكل بيتي عادي',
    null,
    2300,
    125,
    4,
    {
      uses: 3,
      usedAt: ago(26),
      tags: ['egyptian'],
      use: { breakfast: 0, lunch: 5, dinner: 3 },
    },
  ],
  [
    'نباتي مؤقت',
    null,
    1900,
    95,
    4,
    {
      uses: 0,
      usedAt: null,
      tags: ['vegetarian'],
      use: { breakfast: 2, lunch: 10, dinner: 1 },
    },
  ],
  [
    'قالب ناقص أكلة',
    'cut',
    1750,
    140,
    4,
    { uses: 1, usedAt: ago(200), tags: [], missing: true },
  ],
  [
    'تنشيف 2024 القديم',
    'cut',
    1650,
    130,
    4,
    { archived: true, uses: 6, usedAt: ago(320), tags: [] },
  ],
  [
    'ضخامة الشتا اللي فات',
    'bulk',
    3100,
    175,
    5,
    { archived: true, uses: 4, usedAt: ago(300), tags: [] },
  ],
  [
    'تجربة',
    null,
    2000,
    120,
    3,
    { archived: true, uses: 0, usedAt: null, tags: [] },
  ],
];

const COACHES = ['كريم عادل', 'سلمى حاتم', 'يوسف نبيل'];
const templatePlans = (): SamplePlan[] =>
  TEMPLATES.map(([name, goal, kcal, protein, meals, extra = {}], i) => {
    const {
      cycle,
      training,
      edited,
      v = 1,
      avoid,
      use,
      swaps,
      missing,
      seed = 1000 + i * 17,
      ...entry
    } = extra;
    const spec: PlanSpec = {
      seed,
      days: cycle ?? [
        { kcal, protein, meals, ...(training ? { training } : {}) },
      ],
      avoid,
      use,
      swaps,
      missing,
    };
    return {
      id: `tpl-${i + 1}`,
      source: 'templates',
      name,
      coach: COACHES[i % 3]!,
      goal,
      tags: [],
      favourite: false,
      archived: false,
      uses: 0,
      usedAt: null,
      ...entry,
      specs: [{ version: v, at: ago(edited ?? 6 + i * 5), spec }],
    };
  });

type C = [
  name: string,
  goal: Goal | null,
  meals: 3 | 4 | 5 | 6,
  history: number[],
  protein: number,
  extra?: Partial<PlanSpec> & {
    cycle?: DaySpec[];
    training?: boolean;
    last?: number;
    plan?: string;
  },
];
const CLIENTS: C[] = [
  [
    'منى السيد',
    'cut',
    4,
    [1800, 1950, 2100],
    135,
    { notes: true, last: 5, use: { breakfast: 4, lunch: 0, dinner: 1 } },
  ],
  [
    'أحمد عبد الرحمن',
    'cut',
    4,
    [1805, 2000],
    160,
    { last: 9, swaps: true, use: { breakfast: 0, lunch: 1 } },
  ],
  ['ياسمين فؤاد', 'cut', 4, [1620, 1790], 120, { last: 14, notes: true }],
  ['مصطفى جمال', 'bulk', 5, [3050, 2850, 2700], 180, { last: 4, swaps: true }],
  ['عمر شريف حسن', 'bulk', 6, [3400, 3200], 200, { last: 21 }],
  ['نورهان عماد', 'cut', 3, [1500], 110, { last: 2, use: { lunch: 2 } }],
  ['محمود رأفت', 'maintain', 4, [2250, 2100, 1900], 155, { last: 11 }],
  [
    'هاجر سمير',
    'maintain',
    4,
    [1850],
    115,
    { last: 17, avoid: ['milk', 'greek-yogurt', 'yogurt', 'quraish', 'feta'] },
  ],
  [
    'كريم محمد الشاذلي',
    'maintain',
    5,
    [2350, 2350],
    175,
    { last: 6, training: true },
  ],
  [
    'سارة إبراهيم',
    'cut',
    4,
    [1700, 1820, 1900],
    130,
    { last: 3, notes: true, use: { breakfast: 1 } },
  ],
  ['Omar Khaled', 'cut', 4, [2050, 2200], 170, { last: 25 }],
  ['دينا وائل', 'cut', 5, [1600], 125, { last: 30 }],
  [
    'حسام الدين فتحي',
    'bulk',
    5,
    [2900, 2700],
    170,
    { last: 8, use: { breakfast: 0, lunch: 8 } },
  ],
  ['ريم أشرف', 'maintain', 4, [1950, 1800], 120, { last: 12 }],
  ['Mariam Adel', 'cut', 4, [1550, 1650, 1800], 115, { last: 1 }],
  [
    'طارق منصور',
    'cut',
    4,
    [2150],
    175,
    {
      last: 40,
      cycle: [
        { kcal: 1950, protein: 175, meals: 4, name: REST },
        { kcal: 2250, protein: 175, meals: 5, training: true, name: TRAIN },
      ],
    },
  ],
  ['لمى حسين', null, 4, [1750], 115, { last: 55 }],
  ['إسلام رمضان', 'cut', 3, [2000, 2150], 155, { last: 19 }],
  ['عبد الله مجدي', 'bulk', 5, [3150], 185, { last: 27 }],
  ['شيماء خالد', 'maintain', 4, [1900, 1900], 140, { last: 10 }],
  ['يوسف حاتم', 'maintain', 4, [2500], 160, { last: 33 }],
  ['فاطمة الزهراء محمود عبد العزيز', 'cut', 4, [1450, 1500], 110, { last: 7 }],
  ['زياد طلعت', 'bulk', 4, [2750, 2600], 165, { last: 15 }],
  [
    'آية صلاح',
    'cut',
    4,
    [1780],
    130,
    { last: 22, avoid: ['egg', 'egg-white'] },
  ],
  ['مروان هشام', null, 4, [2300], 150, { last: 80 }],
];
const clientPlans = (): SamplePlan[] =>
  CLIENTS.map(([name, goal, meals, history, protein, extra = {}], i) => {
    const { cycle, training, last = 10, ...spec } = extra;
    return {
      id: `cli-${i + 1}`,
      source: 'clients',
      name,
      client: { id: `client-${i + 1}`, name },
      coach: COACHES[(i + 1) % 3]!,
      goal,
      tags: [],
      favourite: false,
      archived: false,
      uses: 0,
      usedAt: ago(last),
      specs: history.map((kcal, k) => ({
        version: history.length - k,
        at: ago(last + k * 35),
        spec: {
          ...spec,
          person: name,
          seed: 5000 + i * 31 + k * 7,
          days:
            k === 0 && cycle
              ? cycle
              : [{ kcal, protein, meals, ...(training ? { training } : {}) }],
        },
      })),
    };
  });

/** A very large library: the same shapes with other numbers, for speed and density checks. */
function many(count: number, source: 'templates' | 'clients'): SamplePlan[] {
  const base = source === 'templates' ? templatePlans() : clientPlans();
  const r = random(source === 'templates' ? 77 : 78);
  const first = [
    'محمد',
    'أحمد',
    'سارة',
    'منة',
    'خالد',
    'نور',
    'هدى',
    'علي',
    'رنا',
    'شادي',
    'مي',
    'باسم',
  ];
  const second = [
    'حسن',
    'فوزي',
    'البنا',
    'عزت',
    'زكي',
    'سليم',
    'كامل',
    'مرسي',
    'حافظ',
    'رشدي',
  ];
  return Array.from({ length: count }, (_, i) => {
    if (i < base.length) return base[i]!;
    const from = base[Math.floor(r() * base.length)]!;
    const kcal = Math.round((1300 + r() * r() * 2300 + r() * 300) / 25) * 25;
    const name =
      source === 'clients'
        ? `${pick(r, first)} ${pick(r, second)} ${i}`
        : `${from.name} ${i}`;
    return {
      ...from,
      id: `${source === 'clients' ? 'cli' : 'tpl'}-${i + 1}`,
      name,
      ...(source === 'clients'
        ? { client: { id: `client-${i + 1}`, name } }
        : {}),
      favourite: false,
      archived: false,
      uses: Math.floor(r() * 8),
      usedAt: ago(Math.floor(r() * 400)),
      specs: [
        {
          version: 1,
          at: ago(Math.floor(r() * 400)),
          spec: {
            seed: 90_000 + i,
            days: [
              {
                kcal,
                protein: Math.round(kcal * (0.055 + r() * 0.035)),
                meals: pick(r, [3, 4, 4, 4, 5, 5, 6] as const),
              },
            ],
          },
        },
      ],
    };
  });
}

export type Size = 'empty' | 'small' | 'full' | 'huge';
const libraries = new Map<string, SampleLibrary>();
export function sampleLibrary(
  source: 'templates' | 'clients',
  size: Size,
): SampleLibrary {
  const key = `${source}:${size}`;
  let known = libraries.get(key);
  if (!known) {
    const all =
      size === 'huge'
        ? many(source === 'templates' ? 600 : 1500, source)
        : source === 'templates'
          ? templatePlans()
          : clientPlans();
    const some =
      size === 'empty'
        ? []
        : size === 'small'
          ? all.filter((_, i) => [0, 4, 16, 23, 31].includes(i))
          : all;
    known = toLibrary(some);
    libraries.set(key, known);
  }
  return known;
}

/** The client open in the lab for the picker demonstration. */
export const ACTIVE_CLIENT = {
  id: 'client-active',
  name: 'ملك حازم',
  goal: 'cut' as Goal,
  target: { kcal: 1850, protein: 145, carbs: 200, fat: 52 },
  dislikes: ['لبن'],
  meals: 4,
};
