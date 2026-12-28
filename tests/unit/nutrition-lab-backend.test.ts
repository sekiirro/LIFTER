import { describe, expect, it } from 'vitest';
import { blankNutritionDocument } from '../../lib/plans/nutrition/blank';
import {
  computeDayVariantTotals,
  computeDocumentValues,
  type NutritionSnapshotMap,
} from '../../lib/plans/nutrition/macros';
import {
  buildNutritionWorkbook,
  renderNutritionPrintHtml,
  type NutritionExportProjection,
} from '../../lib/plans/nutrition/export';
import { buildNutritionPrompt } from '../../lib/plans/nutrition/prompt';
import {
  NutritionDocumentError,
  validateNutritionDocument,
  type NutritionUnitContext,
} from '../../lib/plans/nutrition/schema';
import type {
  NutritionDocumentV1,
  NutritionMeal,
} from '../../lib/plans/nutrition/types';
import { adaptNutritionProjection } from '../../lib/documents/nutrition-adapter';
import { nutritionView } from '../../lib/client-portal/nutrition';

const FOOD_ID = 'f418c9f1-673c-446f-b6f1-e1a8c4459d05';
const ITEM_1 = '11111111-3333-4444-8555-000000000001';
const ITEM_2 = '11111111-3333-4444-8555-000000000002';

const UNIT_CTX: NutritionUnitContext = {
  [`${FOOD_ID}@1`]: { basis: 'g', servingUnitKeys: ['reference'] },
};

const SNAPSHOT_MAP: NutritionSnapshotMap = {
  [`food:${FOOD_ID}@1#basis:g`]: {
    kind: 'basis',
    foodId: FOOD_ID,
    version: 1,
    names: { ar: 'صدور فراخ نية', en: 'Chicken breast, raw' },
    basis: 'g',
    productIdentity: 'chicken-breast-raw',
    preparationIdentity: 'raw',
    weighingState: 'raw',
    per100: {
      kcal: '120',
      protein: '22.5',
      carbs: '0',
      fat: '2.62',
      fiber: '0',
    },
  },
};

function makeDoc(trainingOnly?: unknown): NutritionDocumentV1 {
  const m2: Record<string, unknown> = {
    id: 'm2',
    name: { ar: 'بعد التمرين', en: 'Post-workout' },
    note: null,
    recipeUrl: null,
    items: [
      {
        id: ITEM_2,
        foodId: FOOD_ID,
        foodVersion: 1,
        quantity: { value: '100', unit: { kind: 'basis', value: 'g' } },
        note: null,
        alternatives: [],
      },
    ],
  };
  if (trainingOnly !== undefined) m2.trainingOnly = trainingOnly;

  return {
    schemaVersion: 1,
    structure: 'single_day',
    implicitDayTypeId: 'dt1',
    dayTypes: [
      {
        id: 'dt1',
        name: { ar: 'يوم راحة', en: 'Rest day' },
        trainingDay: false,
        targets: null,
      },
    ],
    meals: [
      {
        id: 'm1',
        name: { ar: 'غدا', en: 'Lunch' },
        note: null,
        recipeUrl: null,
        items: [
          {
            id: ITEM_1,
            foodId: FOOD_ID,
            foodVersion: 1,
            quantity: { value: '200', unit: { kind: 'basis', value: 'g' } },
            note: null,
            alternatives: [],
          },
        ],
      },
      m2 as NutritionMeal,
    ],
    title: { ar: 'خطة تجريبية', en: 'Test Plan' },
    notes: null,
  };
}

function makeProjection(doc: NutritionDocumentV1): NutritionExportProjection {
  return {
    plan: {
      id: '11111111-1111-4111-8111-111111111111',
      workspaceId: '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14',
      clientId: 'a6219d6a-c28d-492f-8419-498ff80ceddb',
      title: 'Test Plan',
    },
    revision: {
      id: '22222222-2222-4222-8222-222222222222',
      revisionNumber: 1,
      publishedAt: '2026-12-24T10:00:00.000Z',
    },
    content: {
      document: doc,
      computedValues: computeDocumentValues(doc, SNAPSHOT_MAP),
      snapshotMap: SNAPSHOT_MAP,
    },
    selection: [],
    selectedAlternativeIds: {},
    selectedValues: null,
  };
}

describe('Package 3: trainingOnly validation and totals', () => {
  it('accepts trainingOnly: true, normalises false/null away, and rejects non-booleans', () => {
    const withTrue = validateNutritionDocument(makeDoc(true), UNIT_CTX);
    expect(withTrue.meals?.[1]?.trainingOnly).toBe(true);

    const withFalse = validateNutritionDocument(makeDoc(false), UNIT_CTX);
    expect('trainingOnly' in withFalse.meals![1]!).toBe(false);

    const withNull = validateNutritionDocument(makeDoc(null), UNIT_CTX);
    expect('trainingOnly' in withNull.meals![1]!).toBe(false);

    const absent = validateNutritionDocument(makeDoc(undefined), UNIT_CTX);
    expect('trainingOnly' in absent.meals![1]!).toBe(false);

    expect(() => validateNutritionDocument(makeDoc('yes'), UNIT_CTX)).toThrow(
      NutritionDocumentError,
    );
  });

  it('keeps days total unchanged and derives exact rest-day totals from meal totals', () => {
    const doc = validateNutritionDocument(makeDoc(true), UNIT_CTX);
    const values = computeDocumentValues(doc, SNAPSHOT_MAP);
    expect(values.algorithmVersion).toBe(1);
    expect(values.days['0']?.kcal).toBe('360.00'); // 200g + 100g chicken = 360

    const variants = computeDayVariantTotals(doc.meals ?? [], values.meals);
    expect(variants.hasTrainingOnly).toBe(true);
    expect(variants.full.kcal).toBe('360.00');
    expect(variants.rest.kcal).toBe('240.00');
    expect(variants.trainingOnly.kcal).toBe('120.00');

    const plainDoc = validateNutritionDocument(makeDoc(undefined), UNIT_CTX);
    const plainValues = computeDocumentValues(plainDoc, SNAPSHOT_MAP);
    const plainVariants = computeDayVariantTotals(
      plainDoc.meals ?? [],
      plainValues.meals,
    );
    expect(plainVariants.hasTrainingOnly).toBe(false);
    expect(plainVariants.rest.kcal).toBe('360.00');
  });

  it('preserves trainingOnly across prompt, Excel, print HTML, adapter, and client portal view', async () => {
    const markedDoc = validateNutritionDocument(makeDoc(true), UNIT_CTX);
    const markedProj = makeProjection(markedDoc);

    // AI Prompt EN & AR
    const promptEn = buildNutritionPrompt(
      {
        document: markedDoc,
        computedValues: markedProj.content.computedValues,
        selectedValues: null,
        selectedAlternativeIds: {},
        snapshotMap: SNAPSHOT_MAP,
      },
      'en',
    );
    expect(promptEn).toContain('training days only');
    expect(promptEn).toContain('rest day totals 240');

    const promptAr = buildNutritionPrompt(
      {
        document: markedDoc,
        computedValues: markedProj.content.computedValues,
        selectedValues: null,
        selectedAlternativeIds: {},
        snapshotMap: SNAPSHOT_MAP,
      },
      'ar',
    );
    expect(promptAr).toContain('لأيام التمرين بس');
    expect(promptAr).toContain('إجمالي يوم الراحة 240');

    // Excel workbook
    const wb = await buildNutritionWorkbook(markedProj, 'en');
    const sheetRows: string[] = [];
    wb.getWorksheet(1)?.eachRow((row) => {
      sheetRows.push((row.values as unknown[]).slice(1).join('|'));
    });
    const joined = sheetRows.join('\n');
    expect(joined).toContain('Post-workout (training days only)');
    expect(joined).toContain('rest day totals');
    expect(joined).toContain('|240|');

    // Print HTML
    const html = renderNutritionPrintHtml(markedProj, 'ar');
    expect(html).toContain('لأيام التمرين بس');
    expect(html).toContain('إجمالي يوم الراحة');
    expect(html).toContain('240');

    // Document adapter
    const adapted = adaptNutritionProjection(markedProj);
    expect(adapted.dayTypes[0]?.meals[1]?.trainingOnly).toBe(true);
    expect(adapted.dayTypes[0]?.meals[0]?.trainingOnly).toBeUndefined();

    // Client portal view
    const view = nutritionView(markedProj);
    expect(view.days[0]?.meals[1]?.trainingOnly).toBe(true);
    expect(view.days[0]?.meals[0]?.trainingOnly).toBe(false);
    expect(view.days[0]?.restMacros?.kcal).toBe('240');
    expect(view.days[0]?.macros?.kcal).toBe('360');

    // Plain document without trainingOnly omits rest-day totals everywhere
    const plainDoc = validateNutritionDocument(makeDoc(undefined), UNIT_CTX);
    const plainProj = makeProjection(plainDoc);
    const plainPrompt = buildNutritionPrompt(
      {
        document: plainDoc,
        computedValues: plainProj.content.computedValues,
        selectedValues: null,
        selectedAlternativeIds: {},
        snapshotMap: SNAPSHOT_MAP,
      },
      'en',
    );
    expect(plainPrompt).not.toContain('training days only');
    expect(plainPrompt).not.toContain('rest day totals');
    expect(nutritionView(plainProj).days[0]?.restMacros).toBeNull();
  });
});

describe('Package 4: neutral single-day default and suppression of rest-day label', () => {
  it('creates new plans with neutral Every day / كل يوم day type', () => {
    const blank = blankNutritionDocument('dt-default');
    expect(blank.dayTypes[0]?.name.en).toBe('Every day');
    expect(blank.dayTypes[0]?.name.ar).toBe('كل يوم');
  });

  it('suppresses legacy single-day Rest day label in print HTML, Excel, and document adapter', async () => {
    const legacyDoc = validateNutritionDocument(makeDoc(undefined), UNIT_CTX);
    const proj = makeProjection(legacyDoc);

    const html = renderNutritionPrintHtml(proj, 'en');
    expect(html).not.toContain('(Rest day)');

    const wb = await buildNutritionWorkbook(proj, 'en');
    const col3Values: string[] = [];
    wb.getWorksheet(1)?.eachRow((row, idx) => {
      if (idx > 1) col3Values.push(String(row.getCell(3).value ?? ''));
    });
    expect(col3Values.every((v) => v === '')).toBe(true);

    const adapted = adaptNutritionProjection(proj);
    expect(adapted.dayTypes[0]?.kind).toBe('custom');
    expect(adapted.dayTypes[0]?.name.en).toBe('Every day');
    expect(adapted.weekSchedule[0]?.kind).toBe('custom');
  });
});
