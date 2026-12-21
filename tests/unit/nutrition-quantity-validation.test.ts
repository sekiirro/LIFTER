import { describe, expect, it } from 'vitest';
import { normalizeQuantityInput } from '../../components/plans/nutrition/display';
import {
  addAlternative,
  appendNutritionFood,
  replaceItemFood,
  setAlternativeQuantity,
  setItemQuantity,
} from '../../components/plans/nutrition/model';
import {
  computeDocumentValues,
  snapshotMapKey,
  type NutritionSnapshotEntry,
  type NutritionSnapshotMap,
} from '../../lib/plans/nutrition/macros';
import {
  NutritionDocumentError,
  validateNutritionDocument,
  type NutritionDocumentV1,
  type NutritionUnitContext,
} from '../../lib/plans/nutrition/schema';

const FOOD_ID = '11111111-1111-4111-8111-111111111111';
const ALT_FOOD_ID = '22222222-2222-4222-8222-222222222222';
const ITEM_ID = '33333333-3333-4333-8333-333333333331';
const ADDED_ITEM_ID = '33333333-3333-4333-8333-333333333332';
const ALT_ID = '44444444-4444-4444-8444-444444444441';

const CONTEXT: NutritionUnitContext = {
  [`${FOOD_ID}@1`]: { basis: 'g', servingUnitKeys: ['cup'] },
  [`${ALT_FOOD_ID}@1`]: { basis: 'g', servingUnitKeys: [] },
};

const ENTRIES: NutritionSnapshotEntry[] = [
  {
    kind: 'basis',
    foodId: FOOD_ID,
    version: 1,
    names: { en: 'Oats', ar: 'شوفان' },
    basis: 'g',
    productIdentity: 'oats',
    preparationIdentity: 'dry',
    weighingState: 'raw',
    per100: {
      kcal: '389',
      protein: '16.9',
      carbs: '66.3',
      fat: '6.9',
      fiber: '10.6',
    },
  },
  {
    kind: 'basis',
    foodId: ALT_FOOD_ID,
    version: 1,
    names: { en: 'Rice', ar: 'أرز' },
    basis: 'g',
    productIdentity: 'rice',
    preparationIdentity: 'cooked',
    weighingState: 'cooked',
    per100: {
      kcal: '130',
      protein: '2.7',
      carbs: '28.2',
      fat: '0.3',
      fiber: '0.4',
    },
  },
];

const SNAPSHOT_MAP: NutritionSnapshotMap = Object.fromEntries(
  ENTRIES.map((entry) => [
    snapshotMapKey(
      entry.kind === 'basis' ? entry.foodId : entry.snapshot.foodId,
      entry.kind === 'basis' ? entry.version : entry.snapshot.version,
      entry.kind === 'basis'
        ? { kind: 'basis', value: entry.basis }
        : { kind: 'serving', unitKey: entry.unitKey },
    ),
    entry,
  ]),
);

function persistedDocWithoutOptionalNulls(): NutritionDocumentV1 {
  return {
    schemaVersion: 1,
    structure: 'single_day',
    implicitDayTypeId: 'dt-1',
    dayTypes: [
      {
        id: 'dt-1',
        name: { ar: 'يوم متوازن', en: 'Balanced day' },
        trainingDay: false,
      } as NutritionDocumentV1['dayTypes'][number],
    ],
    meals: [
      {
        id: 'meal-1',
        name: { ar: 'إفطار', en: 'Breakfast' },
        items: [
          {
            id: ITEM_ID,
            foodId: FOOD_ID,
            foodVersion: 1,
            quantity: { value: '50', unit: { kind: 'basis', value: 'g' } },
            alternatives: [],
          } as unknown as NonNullable<
            NutritionDocumentV1['meals']
          >[number]['items'][number],
        ],
      } as unknown as NonNullable<NutritionDocumentV1['meals']>[number],
    ],
    title: { ar: 'خطة', en: 'Plan' },
    notes: null,
  };
}

describe('nutrition quantity normalization & validation regression', () => {
  it('normalizes valid English, Arabic-Indic, Persian digits, Arabic decimal separator and whitespace', () => {
    expect(normalizeQuantityInput('200')).toBe('200');
    expect(normalizeQuantityInput(' 200 ')).toBe('200');
    expect(normalizeQuantityInput('12.5')).toBe('12.5');
    expect(normalizeQuantityInput('0.125')).toBe('0.125');
    expect(normalizeQuantityInput('٢٠٠')).toBe('200');
    expect(normalizeQuantityInput(' ٢٠٢٫٥ ')).toBe('202.5');
    expect(normalizeQuantityInput('۱۲٫۳۴۵')).toBe('12.345');
  });

  it('accepts adding, replacing, editing quantity and adding alternatives on persisted docs with omitted optional fields', () => {
    const base = persistedDocWithoutOptionalNulls();

    // Add food with 200 g
    const added = appendNutritionFood(base, 'meal-1', {
      id: ADDED_ITEM_ID,
      foodId: ALT_FOOD_ID,
      foodVersion: 1,
      quantity: {
        value: normalizeQuantityInput(' 200 '),
        unit: { kind: 'basis', value: 'g' },
      },
      note: null,
      alternatives: [],
    });
    const validatedAdded = validateNutritionDocument(added, CONTEXT);
    expect(validatedAdded.meals?.[0]?.items).toHaveLength(2);
    expect(
      computeDocumentValues(validatedAdded, SNAPSHOT_MAP).totals.kcal,
    ).toBe('454.50');

    // Edit quantity with Arabic numerals
    const edited = setItemQuantity(
      validatedAdded,
      ITEM_ID,
      normalizeQuantityInput('١٠٠٫٥'),
    );
    const validatedEdited = validateNutritionDocument(edited, CONTEXT);
    expect(validatedEdited.meals?.[0]?.items[0]?.quantity.value).toBe('100.5');

    // Replace food with 150 g
    const replaced = replaceItemFood(validatedEdited, ADDED_ITEM_ID, {
      foodId: FOOD_ID,
      foodVersion: 1,
      quantity: {
        value: normalizeQuantityInput('150'),
        unit: { kind: 'basis', value: 'g' },
      },
    });
    const validatedReplaced = validateNutritionDocument(replaced, CONTEXT);
    expect(validatedReplaced.meals?.[0]?.items[1]?.quantity.value).toBe('150');

    // Add and update alternative with Arabic decimal
    const withAlt = addAlternative(validatedReplaced, ITEM_ID, {
      id: ALT_ID,
      foodId: ALT_FOOD_ID,
      foodVersion: 1,
      quantity: {
        value: normalizeQuantityInput('٢٠٠'),
        unit: { kind: 'basis', value: 'g' },
      },
    });
    const updatedAlt = setAlternativeQuantity(
      withAlt,
      ITEM_ID,
      ALT_ID,
      normalizeQuantityInput('١٧٥٫٢٥'),
    );
    const validatedAlt = validateNutritionDocument(updatedAlt, CONTEXT);
    expect(
      validatedAlt.meals?.[0]?.items[0]?.alternatives[0]?.quantity.value,
    ).toBe('175.25');
  });

  it('still rejects zero, negative, malformed and >3-decimal quantities strictly', () => {
    const base = validateNutritionDocument(
      persistedDocWithoutOptionalNulls(),
      CONTEXT,
    );
    for (const bad of ['0', '0.000', '-10', '1.2345', 'abc', '٢٠٠٫١٢٣٤']) {
      const next = setItemQuantity(base, ITEM_ID, normalizeQuantityInput(bad));
      let caught: unknown;
      try {
        validateNutritionDocument(next, CONTEXT);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(NutritionDocumentError);
      expect((caught as NutritionDocumentError).code).toBe('quantity');
    }
  });
});
