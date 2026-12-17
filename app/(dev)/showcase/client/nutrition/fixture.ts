/* Showcase only — a synthetic coach-authored F18 revision, run through the real client projection. */
import { projectClientNutritionPlan } from '../../../../../lib/client-access/nutrition-projection';
import {
  computeDocumentValues,
  snapshotMapKey,
  type NutritionSnapshotMap,
} from '../../../../../lib/plans/nutrition/macros';
import type {
  NutritionDocumentV1,
  NutritionMeal,
} from '../../../../../lib/plans/nutrition/types';
import type { FoodReplacementRequest } from '../../../../../lib/progress-coaching/food-replacement/validation';

export const PLAN_ID = '5d0c1f2e-7a6b-4c3d-9e8f-0a1b2c3d4e5f';
const REVISION_ID = '6e1d2a3f-8b7c-4d5e-8f9a-1b2c3d4e5f60';
const g = { kind: 'basis', value: 'g' } as const;
const ml = { kind: 'basis', value: 'ml' } as const;

type Food = [
  en: string,
  ar: string,
  kcal: string,
  protein: string,
  carbs: string,
  fat: string,
  basis?: 'ml',
];
const FOODS: Record<string, Food> = {
  oats: ['Rolled oats', 'شوفان', '379', '13.2', '67.7', '6.5'],
  granola: ['Granola', 'جرانولا', '471', '10', '64', '20'],
  bread: ['Baladi bread', 'عيش بلدي', '247', '8.9', '50', '1.3'],
  eggs: ['Whole eggs', 'بيض', '143', '12.6', '0.7', '9.5'],
  whites: ['Egg whites', 'بياض بيض', '52', '10.9', '0.7', '0.2'],
  yogurt: ['Greek yogurt', 'زبادي يوناني', '97', '9', '3.9', '5'],
  milk: ['Skimmed milk', 'لبن خالي الدسم', '34', '3.4', '5', '0.1', 'ml'],
  banana: ['Banana', 'موز', '89', '1.1', '22.8', '0.3'],
  chicken: [
    'Chicken breast (grilled)',
    'صدور فراخ مشوية',
    '165',
    '31',
    '0',
    '3.6',
  ],
  beef: [
    'Lean beef (grilled)',
    'لحمة حمرا قليلة الدهن',
    '217',
    '26',
    '0',
    '12',
  ],
  fish: ['Tilapia (grilled)', 'بلطي مشوي', '128', '26', '0', '2.7'],
  rice: ['White rice (cooked)', 'رز أبيض مطبوخ', '130', '2.7', '28', '0.3'],
  potato: ['Sweet potato (baked)', 'بطاطا مشوية', '90', '2', '20.7', '0.2'],
  pasta: ['Pasta (cooked)', 'مكرونة مسلوقة', '158', '5.8', '30.9', '0.9'],
  salad: ['Green salad', 'سلطة خضرا', '20', '1.2', '3.6', '0.2'],
  ful: ['Ful medames', 'فول مدمس', '110', '7.6', '19.7', '0.4'],
  tuna: ['Tuna in water', 'تونة في مياه', '116', '25.5', '0', '0.8'],
  cottage: ['Cottage cheese', 'جبنة قريش', '98', '11.1', '3.4', '4.3'],
  oil: ['Olive oil', 'زيت زيتون', '884', '0', '0', '100', 'ml'],
};
const ids = Object.keys(FOODS);
const foodId = (k: string) =>
  `00000000-0000-4000-8000-${String(ids.indexOf(k) + 1).padStart(12, '0')}`;

const snapshotMap = Object.fromEntries(
  ids.map((k) => {
    const [en, ar, kcal, protein, carbs, fat, basis] = FOODS[k]!;
    const unit = basis === 'ml' ? ml : g;
    return [
      snapshotMapKey(foodId(k), 1, unit),
      {
        kind: 'basis',
        foodId: foodId(k),
        version: 1,
        names: { ar, en },
        basis: basis ?? 'g',
        productIdentity: k,
        preparationIdentity: 'default',
        weighingState: 'not_applicable',
        per100: { kcal, protein, carbs, fat, fiber: null },
      },
    ];
  }),
) as unknown as NutritionSnapshotMap;

let seq = 0;
const uuid = () => `7f000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;
const q = (k: string, value: string) => ({
  value,
  unit: FOODS[k]![6] === 'ml' ? ml : g,
});
function item(
  k: string,
  value: string,
  alts: Array<[string, string]> = [],
  note: string | null = null,
) {
  return {
    id: uuid(),
    foodId: foodId(k),
    foodVersion: 1,
    quantity: q(k, value),
    note,
    alternatives: alts.map(([a, v]) => ({
      id: uuid(),
      foodId: foodId(a),
      foodVersion: 1,
      quantity: q(a, v),
    })),
  };
}

function meals(day: number, training: boolean): NutritionMeal[] {
  const list: NutritionMeal[] = [
    {
      id: `meal-${day}-1`,
      name: { ar: 'الفطار', en: 'Breakfast' },
      note: day === 0 ? 'Eat within an hour of waking up.' : null,
      recipeUrl: null,
      items: [
        item('oats', '60', [
          ['granola', '50'],
          ['bread', '80'],
        ]),
        item('eggs', '100', [['whites', '200']]),
        item('milk', '200'),
      ],
    },
    {
      id: `meal-${day}-2`,
      name: { ar: 'الغدا', en: 'Lunch' },
      note: null,
      recipeUrl:
        day === 0 ? 'https://example.com/recipes/grilled-chicken-rice' : null,
      items: [
        item(
          'chicken',
          '180',
          [
            ['beef', '160'],
            ['fish', '220'],
          ],
          'Weigh after grilling.',
        ),
        item('rice', training ? '200' : '150', [
          ['potato', '250'],
          ['pasta', '180'],
        ]),
        item('salad', '150'),
        item('oil', '10'),
      ],
    },
    {
      id: `meal-${day}-3`,
      name: { ar: 'سناك', en: 'Snack' },
      note: null,
      recipeUrl: null,
      items: [
        item('yogurt', '170', [['cottage', '150']]),
        item('banana', '120'),
      ],
    },
    {
      id: `meal-${day}-4`,
      name: { ar: 'العشا', en: 'Dinner' },
      note: null,
      recipeUrl: null,
      items: [item('ful', '150', [['tuna', '120']]), item('bread', '60')],
    },
  ];
  return training ? list : list.filter((m) => !m.id.endsWith('-3'));
}

const TRAINING = [true, false, true, false, true, false, false];
const document = {
  schemaVersion: 1,
  structure: 'seven_day',
  dayTypes: [
    {
      id: 'dt-train',
      name: { ar: 'يوم تمرين', en: 'Training day' },
      trainingDay: true,
      targets: { kcal: '1750', protein: '130', carbs: '200', fat: '45' },
    },
    {
      id: 'dt-rest',
      name: { ar: 'يوم راحة', en: 'Rest day' },
      trainingDay: false,
      targets: { kcal: '1450', protein: '115', carbs: '150', fat: '40' },
    },
  ],
  days: TRAINING.map((t, i) => ({
    dayIndex: i,
    dayTypeId: t ? 'dt-train' : 'dt-rest',
    meals: meals(i, t),
  })),
  title: { ar: 'خطة أكل — تنشيف هادي', en: 'Nutrition — steady cut' },
  notes:
    'Drink at least 3 litres of water a day. Swap foods only from the options below.',
} as unknown as NutritionDocumentV1;

const day0 = document.days![0]!;
export const SWAPPED_ITEM = day0.meals[1]!.items[1]!; // lunch rice → sweet potato
export const REQUEST_ITEM = day0.meals[0]!.items[1]!; // breakfast eggs

export function showcaseProjection(
  revisionNumber: number,
  withSelection: boolean,
) {
  const r = projectClientNutritionPlan(
    {
      status: 'ok',
      subscription: {
        status: 'active',
        effective_end_exclusive: '2027-01-12',
        overdue: false,
      },
      plan: {
        plan_id: PLAN_ID,
        workspace_id: '8a9b0c1d-2e3f-4a5b-8c6d-7e8f9a0b1c2d',
        client_id: '9b0c1d2e-3f4a-4b5c-9d6e-8f9a0b1c2d3e',
        revision_id: REVISION_ID,
        revision_number: revisionNumber,
        published_at: '2026-12-06T09:00:00Z',
      },
      content: {
        document,
        snapshot_map: snapshotMap,
        computed_values: computeDocumentValues(document, snapshotMap),
      },
      selections: withSelection
        ? [
            {
              item_id: SWAPPED_ITEM.id,
              alternative_id: SWAPPED_ITEM.alternatives[0]!.id,
            },
          ]
        : [],
    },
    { planId: PLAN_ID, revisionNumber },
  );
  if (r.status !== 'ok') throw new Error(`showcase projection: ${r.status}`);
  return r.projection;
}

export function showcaseRequests(
  kind: 'open' | 'rejected' | 'none',
): FoodReplacementRequest[] {
  if (kind === 'none') return [];
  return [
    {
      id: 'demo-request',
      clientId: '',
      planId: PLAN_ID,
      planVersionId: REVISION_ID,
      itemId: REQUEST_ITEM.id,
      requestText:
        kind === 'open'
          ? 'Can I have labneh instead of eggs some mornings?'
          : 'Can I swap eggs for halawa?',
      status: kind,
      draftPrepared: false,
      createdAt: '2026-12-10T08:00:00Z',
      resolvedAt: kind === 'open' ? null : '2026-12-11T10:00:00Z',
    },
  ];
}
