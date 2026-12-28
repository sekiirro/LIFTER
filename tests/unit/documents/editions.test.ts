import { describe, expect, it } from 'vitest';
import { adaptNutritionProjection } from '../../../lib/documents/nutrition-adapter';
import type { NutritionExportProjection } from '../../../lib/plans/nutrition/export';
import {
  DEFAULT_DOCUMENT_CONFIG,
  onCurrentEdition,
  validateDocumentConfig,
} from '../../../lib/documents/validation';
import { resolveTemplateForKind } from '../../../lib/documents/registry';
import { servingUnit } from '../../../lib/documents/units';

const slot = {
  templateId: 'spectrum',
  colorMode: 'workspace',
  accentColor: null,
} as const;
const v1 = {
  schemaVersion: 1,
  nutrition: slot,
  workout: { ...slot, templateId: 'elite' },
  useWorkspaceLogo: true,
  showCover: true,
  localeMode: 'client',
} as const;

describe('editions', () => {
  it('leaves a book published before editions in its first artwork', () => {
    const c = validateDocumentConfig(v1)!;
    expect(c.schemaVersion).toBe(1);
    expect(resolveTemplateForKind(c, 'nutrition').edition).toBe(1);
  });
  it('moves both books to the second artwork only when the studio saves', () => {
    const c = onCurrentEdition(validateDocumentConfig(v1)!);
    expect(c.schemaVersion).toBe(2);
    expect(resolveTemplateForKind(c, 'nutrition').edition).toBe(2);
    expect(resolveTemplateForKind(c, 'workout').edition).toBe(2);
    expect(validateDocumentConfig(c)).toEqual(c);
  });
  it('refuses an edition it does not know', () => {
    expect(
      validateDocumentConfig({
        ...v1,
        schemaVersion: 2,
        nutrition: { ...slot, edition: 3 },
        workout: { ...slot, edition: 2 },
      }),
    ).toBeNull();
    expect(validateDocumentConfig({ ...v1, schemaVersion: 3 })).toBeNull();
  });
  it('starts a workspace that never published in the second artwork', () => {
    expect(validateDocumentConfig(DEFAULT_DOCUMENT_CONFIG)).toEqual(
      DEFAULT_DOCUMENT_CONFIG,
    );
    expect(
      resolveTemplateForKind(DEFAULT_DOCUMENT_CONFIG, 'workout').edition,
    ).toBe(2);
  });
  it('takes an own design only as pictures of the second edition', () => {
    const own = {
      edition: 2,
      templateId: 'own',
      colorMode: 'workspace',
      accentColor: null,
      artwork: '22222222-2222-4222-8222-222222222222',
    };
    const c = (nutrition: object, schemaVersion = 2) =>
      validateDocumentConfig({
        ...v1,
        schemaVersion,
        nutrition,
        workout: { ...slot, edition: 2 },
      });
    expect(c(own)?.nutrition).toEqual(own);
    for (const wrong of [
      { ...own, edition: 1 },
      { ...own, artwork: null },
      { ...own, artwork: '../secret' },
      { ...own, colorMode: 'custom', accentColor: '#AABBCC' },
      { ...own, extra: 1 },
      { ...slot, edition: 2, artwork: own.artwork },
    ])
      expect(c(wrong)).toBeNull();
    expect(c(own, 1)).toBeNull();
  });
});

/** A week of one day type, where the third day has another amount and the coach left the first alone. */
const quantity = (value: string) => ({
  value,
  unit: { kind: 'basis', value: 'g' },
});
const meals = (day: number, grams: string) => [
  {
    id: `m${day}`,
    name: { en: 'Breakfast', ar: 'فطار' },
    note: null,
    recipeUrl: null,
    items: [
      {
        id: `i${day}`,
        foodId: 'f1',
        foodVersion: 1,
        quantity: quantity(grams),
        note: null,
        alternatives: [],
      },
    ],
  },
];
const values = { kcal: '300', protein: '10', carbs: '50', fat: '5' };
const week = {
  plan: { id: 'p', workspaceId: 'w', clientId: 'c', title: 'Week' },
  revision: { id: 'r', revisionNumber: 1, publishedAt: '2026-12-18T10:00:00Z' },
  content: {
    document: {
      schemaVersion: 1,
      structure: 'week',
      dayTypes: [
        {
          id: 'dt',
          name: { en: 'Training', ar: 'تمرين' },
          trainingDay: true,
          targets: null,
        },
      ],
      days: [80, 80, 120].map((g, i) => ({
        dayIndex: i,
        dayTypeId: 'dt',
        note: null,
        meals: meals(i, String(g)),
      })),
      title: { en: 'Week', ar: 'أسبوع' },
      notes: '',
    },
    computedValues: {
      items: { i0: values, i1: values, i2: values },
      alternatives: {},
      meals: { m0: values, m1: values, m2: values },
      days: { 0: values, 1: values, 2: values },
      totals: values,
    },
    snapshotMap: {
      'food:f1@1#basis:g': {
        kind: 'basis',
        names: { en: 'Oats', ar: 'شوفان' },
        per100: values,
        basis: 'g',
      },
    },
  },
  selection: [],
  selectedAlternativeIds: {},
  selectedValues: null,
} as unknown as NutritionExportProjection;

describe('days of one type that differ', () => {
  const amounts = (all: ReturnType<typeof adaptNutritionProjection>) =>
    all.dayTypes.map((d) => [
      d.dayNumbers,
      d.meals[0]?.items[0]?.quantityValue,
    ]);
  it('are pages of their own in the second edition', () => {
    expect(amounts(adaptNutritionProjection(week, { everyDay: true }))).toEqual(
      [
        [[1, 2], '80'],
        [[3], '120'],
      ],
    );
  });
  it('stay as they were in books published before it', () => {
    expect(amounts(adaptNutritionProjection(week))).toEqual([
      [[1, 2, 3], '80'],
    ]);
  });
});

describe('meals for training days only', () => {
  const plan = structuredClone(week);
  const doc = plan.content.document;
  doc.days = [
    {
      ...doc.days![0]!,
      meals: [...meals(0, '80'), { ...meals(1, '80')[0]!, trainingOnly: true }],
    },
  ] as typeof doc.days;
  plan.content.computedValues.days = {
    0: { kcal: '600', protein: '20', carbs: '100', fat: '10' },
  };
  it('are marked, counted, and followed by the total of a rest day', () => {
    const [day] = adaptNutritionProjection(plan, { everyDay: true }).dayTypes;
    expect(day!.meals.map((m) => m.trainingOnly ?? false)).toEqual([
      false,
      true,
    ]);
    expect(day!.meals[1]!.name.en).toBe('Breakfast');
    expect(day!.planned.kcal).toBe(600);
    expect(day!.restPlanned?.kcal).toBe(300);
  });
  it('are said beside the name in books published before', () => {
    const [day] = adaptNutritionProjection(plan).dayTypes;
    expect(day!.meals[1]!.name.en).toBe('Breakfast (Training days only)');
    expect(day!.restPlanned).toBeUndefined();
  });
  it('do not make a rest total where there are none', () =>
    expect(
      adaptNutritionProjection(week, { everyDay: true }).dayTypes[0]!
        .restPlanned,
    ).toBeUndefined());
});

describe('servings that carry an amount of their own', () => {
  const said = (en: string, amount: string, ar = 'كوباية') => {
    const u = servingUnit({ en, ar }, amount);
    return [`${amount} ${u.en}`, `${amount} ${u.ar}`];
  };
  it.each([
    ['1 large egg', '3', '3 large eggs'],
    ['1 large egg', '1', '1 large egg'],
    ['1 cup chopped', '2', '2 cups chopped'],
    ['1 tbsp chopped', '2', '2 tbsp chopped'],
    ['1 drumstick, meat only', '2', '2 drumsticks, meat only'],
    ['serving (3/4 cup)', '2', '2 servings (3/4 cup)'],
    ['1 medium potato', '1.5', '1.5 medium potatoes'],
    ['1 medium', '2', '2 medium'],
    ['1/4 cup', '2', '2 × 1/4 cup'],
    ['85 g pot', '2', '2 × 85 g pot'],
    ['100 g', '2', '2 × 100 g'],
    ['about 49 pistachios', '1', '1 × about 49 pistachios'],
  ])('%s, taken %s times', (label, amount, all) =>
    expect(said(label, amount)[0]).toBe(all),
  );
  it('in Arabic too', () => {
    expect(said('x', '3', '1 بيضة كبيرة')[1]).toBe('3 بيضة كبيرة');
    expect(said('x', '2', '100 جم')[1]).toBe('2 × 100 جم');
    expect(said('x', '2', 'علبة 85 جم')[1]).toBe('2 علبة 85 جم');
  });
});
