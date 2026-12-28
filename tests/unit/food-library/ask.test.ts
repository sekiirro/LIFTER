import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  answerOf,
  at,
  besideOf,
  formNames,
  formsOf,
  inUnit,
  kcalGap,
  nudge,
  per100Of,
  readAsk,
  twoWayFamilies,
  valuesAt,
  weighedOf,
  WEIGHED,
} from '../../../lib/food-library/ask';
import type { FoodState, LabFood } from '../../../lib/nutrition-lab/types';
import { buildSearchIndex } from '../../../lib/nutrition-lab/search';

const food = (
  over: Partial<LabFood> & { names: LabFood['names'] },
): LabFood => ({
  id: over.names.en,
  version: 1,
  slug: null,
  aliases: [],
  brand: null,
  group: 'rice-grain',
  family: 'rice',
  state: 'cooked',
  basis: 'g',
  per100: { kcal: 130, protein: 2.38, carbs: 28.59, fat: 0.21, fiber: null },
  servings: [{ unitKey: '1_cup', ar: 'كوباية', en: '1 cup', quantity: 186 }],
  practical: { step: 10, min: 50, typical: 150, max: 350 },
  contains: null,
  diet: null,
  popularity: 3,
  trust: 'verified',
  note: null,
  weight: 90,
  exact: false,
  line: null,
  origin: 'usda',
  ...over,
});
const boiled = food({
  names: { ar: 'رز أبيض مسلوق', en: 'Boiled white rice' },
});
const raw = food({
  names: { ar: 'رز مصري ني', en: 'Egyptian rice, raw' },
  state: 'dry',
  per100: { kcal: 351, protein: 6.61, carbs: 79.34, fat: 0.58, fiber: 0 },
});
const milk = food({
  names: { ar: 'لبن', en: 'Milk' },
  group: 'milk',
  family: 'milk',
  state: 'ready',
  basis: 'ml',
  per100: { kcal: 60, protein: 3.2, carbs: 4.7, fat: 3.2, fiber: null },
  servings: [{ unitKey: 'cup', ar: 'كوباية', en: '1 cup', quantity: 240 }],
});
const oil = food({
  names: { ar: 'زيت زيتون', en: 'Olive oil' },
  group: 'oil-fat',
  family: 'olive-oil',
  state: 'ready',
  per100: { kcal: 884, protein: 0, carbs: 0, fat: 100, fiber: 0 },
  servings: [
    { unitKey: 'tbsp', ar: 'معلقة كبيرة', en: '1 tablespoon', quantity: 13.5 },
  ],
  practical: { step: 1, min: 2, typical: 10, max: 30 },
});
const water = food({
  names: { ar: 'شاي', en: 'Tea' },
  group: 'beverage',
  family: 'tea',
  state: 'ready',
  basis: 'ml',
  per100: { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: null },
});

describe('what was asked', () => {
  it.each([
    ['رز مطبوخ 180 جم', { query: 'رز مطبوخ', amount: 180, unit: 'g' }],
    ['180 جم رز مطبوخ', { query: 'رز مطبوخ', amount: 180, unit: 'g' }],
    ['رز 180', { query: 'رز', amount: 180, unit: null }],
    ['٢٠٠ مل لبن', { query: 'لبن', amount: 200, unit: 'ml' }],
    ['رغيف عيش', { query: 'عيش', amount: 1, unit: 'loaf' }],
    ['0,5 كوب لبن', { query: 'لبن', amount: 0.5, unit: 'cup' }],
    ['رز مطبوخ', { query: 'رز مطبوخ', amount: null, unit: null }],
    ['بيض', { query: 'بيض', amount: null, unit: null }],
    ['', { query: '', amount: null, unit: null }],
  ])('%s', (text, want) => {
    expect(readAsk(text)).toMatchObject({ ...want, reach: null });
  });
  it.each([
    ['200 سعر', '', 'kcal', 200],
    ['عيش 150 سعرة', 'عيش', 'kcal', 150],
    ['150 kcal rice', 'rice', 'kcal', 150],
    ['فراخ 30 جم بروتين', 'فراخ', 'protein', 30],
  ])('%s asks how much gives that', (text, query, by, value) => {
    expect(readAsk(text)).toMatchObject({
      query,
      reach: { by, value },
      amount: null,
    });
  });
  it('never takes two protein bars for two grams of protein', () => {
    expect(readAsk('2 بروتين بار')).toMatchObject({ amount: 2, reach: null });
  });
  it('leaves a number that belongs to a name alone', () => {
    const named = food({ names: { ar: 'شوفان 5 حبوب', en: '5 grain oats' } });
    const index = buildSearchIndex([named, boiled]);
    expect(readAsk('شوفان 5 حبوب', index)).toMatchObject({
      amount: null,
      query: 'شوفان 5 حبوب',
    });
  });
});

describe('what a food answers', () => {
  const none = { amount: null, unit: null, reach: null };
  it('says its usual serving, 100, or the amount asked for', () => {
    expect(answerOf(boiled, none, { kind: 'usual' })).toMatchObject({
      basis: 150,
    });
    expect(answerOf(boiled, none, { kind: 'hundred' })).toMatchObject({
      basis: 100,
    });
    expect(
      answerOf(boiled, { ...none, amount: 1, unit: 'cup' }, { kind: 'usual' }),
    ).toMatchObject({ basis: 186 });
  });
  it('refuses a unit it does not have and never turns ml into g', () => {
    expect(
      answerOf(boiled, { ...none, amount: 200, unit: 'ml' }, { kind: 'usual' }),
    ).toEqual({ ok: false, why: 'unit' });
    expect(
      answerOf(milk, { ...none, amount: 100, unit: 'g' }, { kind: 'usual' }),
    ).toEqual({ ok: false, why: 'unit' });
  });
  it('reaches calories in amounts a person can weigh, and says when it cannot', () => {
    const reach = { kind: 'reach', by: 'kcal', value: 200 } as const;
    expect(answerOf(boiled, none, reach)).toMatchObject({ basis: 150 });
    expect(answerOf(oil, none, reach)).toMatchObject({ basis: 23 });
    expect(answerOf(water, none, reach)).toEqual({ ok: false, why: 'none' });
  });
  it('counts exactly, and keeps "not recorded" apart from zero', () => {
    expect(at(28.59, 186)).toBe('53.1774');
    expect(valuesAt(boiled, 150)).toMatchObject({
      kcal: '195.00',
      fiber: null,
    });
    expect(valuesAt(raw, 150).fiber).toBe('0.00');
  });
  it('steps to round amounts and keeps the weight when only the unit changes', () => {
    const g = (value: string) => ({
      value,
      unit: { kind: 'basis', value: 'g' } as const,
    });
    expect(nudge(boiled, g('187'), 1).value).toBe('190');
    expect(nudge(boiled, g('187'), -1).value).toBe('180');
    expect(nudge(boiled, g('10'), -1).value).toBe('10');
    expect(
      inUnit(boiled, 93, { kind: 'serving', unitKey: '1_cup' })?.value,
    ).toBe('0.5');
    expect(inUnit(boiled, 93, { kind: 'serving', unitKey: 'nope' })).toBeNull();
  });
});

describe('raw and cooked', () => {
  it('says how it was weighed only where cooking changes the weight', () => {
    const two = twoWayFamilies([boiled, raw, milk, oil]);
    expect(two).toEqual(new Set(['rice']));
    expect(weighedOf(boiled, two)).toEqual(WEIGHED.cooked);
    expect(weighedOf(raw, two)).toEqual(WEIGHED.dry);
    expect(weighedOf(milk, two)).toBeNull();
  });
  it('uses the words of the Nutrition Lab', () => {
    const source = readFileSync(
      'components/plans/nutrition/nx/foods-ui.tsx',
      'utf8',
    );
    for (const state of Object.keys(WEIGHED) as FoodState[]) {
      const words = WEIGHED[state];
      if (words)
        expect(source).toContain(`${state}: ['${words[0]}', '${words[1]}']`);
    }
  });
  it('names forms by what sets them apart, raw first', () => {
    const forms = formsOf(boiled, [boiled, raw, milk], new Set(['rice']));
    expect(forms.map((one) => one.id)).toEqual([raw.id, boiled.id]);
    expect(formNames(forms, 'ar')).toEqual(['مصري ني', 'أبيض مسلوق']);
  });
});

describe('beside each other', () => {
  it('gives the amount the Lab gives', () => {
    expect(besideOf(boiled, 150, oil, 'kcal')).toMatchObject({ basis: 22 });
    expect(besideOf(boiled, 150, water, 'kcal')).toEqual({ why: 'none' });
    expect(besideOf(boiled, 150, boiled, 'kcal')).toMatchObject({
      basis: 150,
      delta: null,
    });
  });
  it('says the real amount past what the Lab would suggest, and stops only at an absurd one', () => {
    const cucumber = food({
      names: { ar: 'خيار', en: 'Cucumber' },
      group: 'vegetable',
      family: 'cucumber',
      state: 'raw',
      per100: { kcal: 15, protein: 0.65, carbs: 3.63, fat: 0.11, fiber: 0.5 },
      practical: { step: 10, min: 50, typical: 100, max: 300 },
    });
    // 195 kcal of rice: 1,300 g of cucumber, the same as the list answers for 195 kcal.
    expect(besideOf(boiled, 150, cucumber, 'kcal')).toMatchObject({
      basis: 1300,
      delta: { kcal: 0 },
    });
    expect(
      answerOf(
        cucumber,
        { amount: null, unit: null, reach: { by: 'kcal', value: 195 } },
        { kind: 'usual' },
      ),
    ).toMatchObject({ basis: 1300 });
    expect(besideOf(boiled, 400, cucumber, 'kcal')).toEqual({ why: 'far' });
  });
});

describe('a label', () => {
  it('turns what is printed per serving into per 100, and nothing into nothing', () => {
    expect(per100Of('kcal', 120, 30)).toBe(400);
    expect(per100Of('protein', 24, 30)).toBe(80);
    expect(per100Of('fiber', null, 30)).toBeNull();
    expect(per100Of('fat', 1, 0)).toBeNull();
  });
  it('mentions calories that disagree with the macros and stays quiet otherwise', () => {
    expect(
      kcalGap({ kcal: 130, protein: 2.38, carbs: 28.59, fat: 0.21 }),
    ).toBeNull();
    expect(kcalGap({ kcal: 400, protein: 80, carbs: 5, fat: 1 })).toBe(349);
  });
});
