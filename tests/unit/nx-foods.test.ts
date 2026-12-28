import { describe, expect, it } from 'vitest';
import { balanceDay } from '../../lib/nutrition-lab/balance';
import { defaultQuantity } from '../../lib/nutrition-lab/foods';
import {
  mainCriterion,
  matchFood,
  suggestFoods,
} from '../../lib/nutrition-lab/equivalents';
import {
  buildSearchIndex,
  classify,
  readPaste,
  resolveAmount,
  searchByNumbers,
  searchFoods,
} from '../../lib/nutrition-lab/search';
import { isMealHeading, parseLine } from '../../lib/nutrition-lab/parse';
import { ALL, F } from './nx-fixture';

const index = buildSearchIndex(ALL);
const top = (q: string, ctx = {}) => searchFoods(index, q, ctx)[0]?.food.slug;

describe('reading a line', () => {
  it.each([
    ['150g chicken breast', 150, 'g', 'chicken breast'],
    ['200 رز مطبوخ', 200, null, 'رز مطبوخ'],
    ['٢٠٠ جم صدور فراخ مطبوخة', 200, 'g', 'صدور فراخ مطبوخه'],
    ['3 بيضات', 3, 'piece', 'بيض'],
    ['بيضتين', 2, 'piece', 'بيضه'],
    ['نص كوب لبن كامل الدسم', 0.5, 'cup', 'لبن كامل الدسم'],
    ['2 معلقة زيت زيتون', 2, 'spoon', 'زيت زيتون'],
    ['معلقتين كبار عسل', 2, 'tbsp', 'عسل'],
    ['كباية لبن', 1, 'cup', 'لبن'],
    ['حفنة لوز', null, null, 'لوز'],
    ['علبتين تونة', 2, 'can', 'تونه'],
    ['معلقة صغيرة عسل', 1, 'tsp', 'عسل'],
    ['رغيف عيش بلدي', 1, 'loaf', 'عيش بلدي'],
    ['0.5 كيلو صدور فراخ نية', 500, 'g', 'صدور فراخ نيه'],
    ['شوفان 80 جم', 80, 'g', 'شوفان'],
    ['Skimmed milk 200 ml', 200, 'ml', 'skimmed milk'],
    ['- 120g tuna', 120, 'g', 'tuna'],
    ['1 scoop whey', 1, 'scoop', 'whey'],
    ['موزة', null, null, 'موز'],
    ['كيلو رز', null, null, 'رز'],
    ['لبن نص دسم', null, null, 'لبن نص دسم'],
    ['2 ظرف محلي', 2, 'pack', 'محلي'],
    ['نص لتر لبن نص دسم', 500, 'ml', 'لبن نص دسم'],
    ['120 لحمة مفرومة ٥ ٪', 120, null, 'لحمه مفرومه 5%'],
  ])('%s', (text, amount, unit, query) => {
    const line = parseLine(text);
    expect([line.amount, line.query]).toEqual([amount, query]);
    if (unit !== null) expect(line.unit).toBe(unit);
  });
  it('knows meal headings', () => {
    for (const h of [
      'الفطار',
      'الغداء:',
      'Lunch',
      'وجبة 3',
      'قبل التمرين',
      '*العشا*',
    ])
      expect(isMealHeading(h)).toBe(true);
    for (const h of ['فطار بيض', 'رز', 'لبن جهينة'])
      expect(isMealHeading(h)).toBe(false);
  });
});

describe('search', () => {
  it.each([
    ['رز', 'rice-white-cooked'],
    ['ارز', 'rice-white-cooked'],
    ['رز ني', 'rice-white-dry'],
    ['فراخ نية', 'chicken-breast-raw'],
    ['الفراخ', 'chicken-breast-grilled'],
    ['دجاج', 'chicken-breast-grilled'],
    ['شوفا', 'oats'],
    ['firakh', 'chicken-breast-grilled'],
    ['chiken', 'chicken-breast-grilled'],
    ['تونه', 'tuna-water'],
    ['olive', 'olive-oil'],
    ['بطاطس', 'potato-boiled'],
  ])('%s finds %s first', (q, slug) => expect(top(q)).toBe(slug));
  it('puts what the client weighs first', () => {
    expect(top('رز', { weighing: 'before' })).toBe('rice-white-dry');
    expect(top('رز', { weighing: 'after' })).toBe('rice-white-cooked');
  });
  it('returns nothing for a food that is not there', () =>
    expect(searchFoods(index, 'كينوا')).toEqual([]));
  it('is fast enough to run on every key', () => {
    const many = buildSearchIndex(Array.from({ length: 60 }, () => ALL).flat());
    const start = performance.now();
    for (let i = 0; i < 20; i++) searchFoods(many, 'صدور فراخ');
    expect((performance.now() - start) / 20).toBeLessThan(25);
  });
});

describe('amounts', () => {
  const amount = (f: (typeof ALL)[number], text: string) =>
    resolveAmount(f, parseLine(text));
  it('a bare number is pieces for counted foods and grams otherwise', () => {
    expect(amount(F.egg, '3 بيض')).toMatchObject({ ok: true, basis: 150 });
    expect(amount(F.rice, '200 رز')).toMatchObject({ ok: true, basis: 200 });
    expect(amount(F.egg, '150 بيض')).toMatchObject({
      ok: true,
      basis: 150,
      quantity: { unit: { kind: 'basis' } },
    });
  });
  it('uses the units the food really has', () => {
    expect(amount(F.milk, 'نص كوب لبن')).toMatchObject({
      ok: true,
      basis: 120,
    });
    expect(amount(F.whey, '1 scoop whey')).toMatchObject({
      ok: true,
      basis: 30,
    });
    expect(amount(F.oil, '2 معلقة زيت')).toMatchObject({ ok: true, basis: 27 });
  });
  const made = (
    ar: string,
    quantity: number,
    practical = F.rice.practical,
  ) => ({
    ...F.rice,
    group: 'snack' as const,
    practical,
    servings: ar ? [{ unitKey: 'u', ar, en: '', quantity }] : [],
  });
  const day = { step: 5, min: 20, typical: 60, max: 150 };
  it('counts what people count, and never reads a count as grams', () => {
    const toast = made('شريحة', 29, day);
    expect(amount(toast, '2 توست')).toMatchObject({ ok: true, basis: 58 });
    expect(amount(toast, '20 توست')).toMatchObject({ ok: true, basis: 20 });
    expect(amount(toast, '60 توست')).toMatchObject({ ok: true, basis: 60 });
    const taamia = made('', 0, day);
    expect(amount(taamia, '2 طعمية').ok).toBe(false);
    expect(amount(taamia, 'ربع طعمية').ok).toBe(false);
    expect(amount(taamia, '30 طعمية')).toMatchObject({ ok: true, basis: 30 });
    // "About 23 almonds" weighs a handful. It is not one piece.
    const almonds = made('حوالي 23 حباية', 28.35, day);
    expect(amount(almonds, '20 لوز')).toMatchObject({ ok: true, basis: 20 });
  });
  it('takes the medium one when a food comes in sizes', () => {
    const banana = {
      ...F.banana,
      servings: [
        { unitKey: 's', ar: 'موزة صغيرة', en: 'small', quantity: 101 },
        { unitKey: 'm', ar: 'موزة وسط', en: 'medium', quantity: 118 },
      ],
    };
    expect(amount(banana, 'موزتين')).toMatchObject({ ok: true, basis: 236 });
    expect(defaultQuantity(banana)).toEqual({
      value: 1,
      unit: { kind: 'serving', unitKey: 'm' },
    });
  });
  it('knows the spoon a food is measured with', () => {
    const sugar = made('معلقة صغيرة', 4.2, day);
    const honey = made('معلقة كبيرة', 21, day);
    expect(amount(sugar, 'معلقة سكر')).toMatchObject({ basis: 4.2 });
    expect(amount(sugar, 'معلقة كبيرة سكر')).toMatchObject({ basis: 12.6 });
    expect(amount(honey, 'معلقة عسل')).toMatchObject({ basis: 21 });
    expect(amount(honey, 'معلقة صغيرة عسل')).toMatchObject({ basis: 7 });
  });
  it('reports a unit it cannot convert', () => {
    expect(amount(F.chicken, '100 ml chicken')).toEqual({
      ok: false,
      reason: 'unsupported-unit',
    });
    expect(amount(F.rice, '1 طبق رز')).toEqual({
      ok: false,
      reason: 'unsupported-unit',
    });
  });
  it('without a number it offers the last amount, then a normal portion', () => {
    const memory = new Map([
      [
        F.rice.id,
        {
          quantity: {
            value: '180',
            unit: { kind: 'basis' as const, value: 'g' as const },
          },
          uses: 4,
        },
      ],
    ]);
    expect(
      resolveAmount(F.rice, { amount: null, unit: null }, { memory }),
    ).toMatchObject({ basis: 180, from: 'memory' });
    expect(resolveAmount(F.rice, { amount: null, unit: null })).toMatchObject({
      basis: 150,
      from: 'default',
    });
    expect(resolveAmount(F.egg, { amount: null, unit: null })).toMatchObject({
      basis: 150,
      quantity: { value: '3' },
    });
  });
});

it('never puts forward a food that waits to be called by name', () => {
  const pool = ALL.map((food) => ({ ...food, exact: food !== F.chicken }));
  expect(suggestFoods(F.chicken, 150, pool, 'protein')).toEqual([]);
  expect(
    searchByNumbers(pool, { protein: 40 }).map((hit) => hit.food.slug),
  ).toEqual([F.chicken.slug]);
});

describe('paste', () => {
  it('reads the example from the owner brief', () => {
    const meals = readPaste(
      index,
      'الفطار\n80 جرام شوفان\n250 مل لبن\nموزة\n30 جرام واي بروتين\n\nالغداء\n200 جرام فراخ\n250 جرام رز مطبوخ',
    );
    expect(meals.map((m) => m.name)).toEqual(['الفطار', 'الغداء']);
    expect(meals[0]!.rows.map((r) => r.reason)).toEqual([
      'exact',
      'ambiguous',
      'missing-quantity',
      'exact',
    ]);
    expect(meals[1]!.rows.map((r) => r.reason)).toEqual([
      'ambiguous',
      expect.stringMatching(/exact|probable/),
    ]);
  });
  it('names every other reason', () => {
    expect(classify(index, '150 جرام كينوا').reason).toBe('missing-food');
    expect(classify(index, '1 طبق رز أبيض مطبوخ').reason).toBe(
      'unsupported-unit',
    );
    expect(classify(index, '80g oats').reason).toBe('exact');
    expect(classify(index, '100 جرام رز').reason).toBe('ambiguous');
  });
  it('splits a line with plus signs', () =>
    expect(
      readPaste(index, '80g oats + 250ml milk + 1 banana')[0]!.rows,
    ).toHaveLength(3));
});

describe('equivalents, hand-worked', () => {
  it.each([
    [
      'tuna by protein, 46.53 / 19.44',
      F.chicken,
      150,
      F.tuna,
      'protein',
      'ok',
      239.35,
      240,
      -41.1,
    ],
    [
      'beef by protein',
      F.chicken,
      150,
      F.beef,
      'protein',
      'ok',
      179.44,
      180,
      202.5,
    ],
    [
      'whole eggs by protein',
      F.chicken,
      150,
      F.egg,
      'protein',
      'ok',
      369.87,
      350,
      295,
    ],
    [
      'potato by carbs',
      F.rice,
      200,
      F.potato,
      'carbs',
      'ok',
      281.56,
      280,
      -19.2,
    ],
    [
      'half loaves by carbs',
      F.rice,
      200,
      F.pita,
      'carbs',
      'ok',
      101.15,
      90,
      -12.5,
    ],
    [
      'tuna by closest mix',
      F.chicken,
      150,
      F.tuna,
      'mix',
      'ok',
      243.24,
      240,
      -41.1,
    ],
    [
      'oil is not close to chicken',
      F.chicken,
      150,
      F.oil,
      'mix',
      'not-close',
      5.36,
      5,
      -203.3,
    ],
  ] as const)('%s', (_, a, q, b, by, status, exact, amount, kcal) => {
    const m = matchFood(a, q, b, by);
    expect(m.status).toBe(status);
    expect(m.exact).toBeCloseTo(exact, 1);
    expect(m.amount).toBe(amount);
    expect(m.delta!.kcal).toBeCloseTo(kcal, 1);
  });
  it.each([
    ['rice for chicken', F.chicken, 150, F.rice, 'protein', 'too-large'],
    ['oil has no protein', F.chicken, 150, F.oil, 'protein', 'zero-in-target'],
    ['chicken has no carbs', F.chicken, 150, F.rice, 'carbs', 'zero-in-source'],
    [
      'raw against cooked',
      F.chicken,
      150,
      F.chickenRaw,
      'protein',
      'state-mismatch',
    ],
    [
      'a trace becomes nothing, not one step',
      F.potato,
      1,
      F.oil,
      'fat',
      'too-small',
    ],
  ] as const)('refuses: %s', (_, a, q, b, by, status) =>
    expect(matchFood(a, q, b, by).status).toBe(status),
  );
  it('starts from what the food mostly gives', () => {
    expect(mainCriterion(F.chicken)).toBe('protein');
    expect(mainCriterion(F.rice)).toBe('carbs');
    expect(mainCriterion(F.oil)).toBe('fat');
    expect(mainCriterion(F.milk)).toBe('kcal');
  });
  it('says eggs in eggs', () =>
    expect(matchFood(F.chicken, 150, F.egg, 'protein').quantity).toEqual({
      value: '7',
      unit: { kind: 'serving', unitKey: 'large' },
    }));
  it('suggests sensibly: no pork, no raw, one per family, nothing unclassified', () => {
    const slugs = suggestFoods(F.chicken, 150, ALL, 'protein').map(
      (s) => s.food.slug,
    );
    expect(slugs).toContain('tuna-water');
    for (const bad of ['pork-spleen', 'chicken-breast-raw', 'x', 'olive-oil'])
      expect(slugs).not.toContain(bad);
  });
  it('puts the coach saved swaps first and hides disliked foods', () => {
    const s = suggestFoods(F.chicken, 150, ALL, 'protein', {
      saved: [F.egg.id],
      exclude: new Set([F.tuna.id]),
    });
    expect(s[0]).toMatchObject({ from: 'saved', food: { slug: 'egg-boiled' } });
    expect(s.map((x) => x.food.slug)).not.toContain('tuna-water');
  });
});

it('search by numbers gives edible amounts inside the calories', () => {
  const hits = searchByNumbers(ALL, { protein: 30, maxKcal: 250 });
  expect(hits.map((h) => h.food.slug)).toEqual(
    expect.arrayContaining(['chicken-breast-grilled', 'tuna-water']),
  );
  for (const h of hits) expect(h.got.kcal).toBeLessThanOrEqual(258);
  expect(hits.map((h) => h.food.slug)).not.toContain('pork-spleen');
});

describe('auto-balance', () => {
  const items = [
    { id: 'oats', food: F.oats, amount: 60, locked: false },
    { id: 'milk', food: F.milk, amount: 250, locked: false },
    { id: 'banana', food: F.banana, amount: 118, locked: true },
    { id: 'chicken', food: F.chicken, amount: 150, locked: false },
    { id: 'rice', food: F.rice, amount: 200, locked: false },
    { id: 'oil', food: F.oil, amount: 10, locked: false },
    { id: 'egg', food: F.egg, amount: 100, locked: false },
  ];
  const target = { kcal: 1750, protein: 115, carbs: 200, fat: 55 };
  const r = balanceDay(items, target);
  it('moves every value closer, keeps locks and practical steps', () => {
    for (const key of ['kcal', 'protein', 'carbs', 'fat'] as const)
      expect(Math.abs(r.after[key] - target[key])).toBeLessThanOrEqual(
        Math.abs(r.before[key] - target[key]) + 1e-6,
      );
    expect(r.amounts.banana).toBe(118);
    expect(r.amounts.egg! % 50).toBe(0);
    expect(r.amounts.rice! % 10).toBe(0);
  });
  it('gives the same answer twice', () =>
    expect(balanceDay(items, target)).toEqual(r));
  it('explains an impossible target instead of pretending', () => {
    const x = balanceDay(
      [{ id: 'c', food: F.chicken, amount: 150, locked: false }],
      { kcal: 2000, protein: 60, carbs: 300, fat: 60 },
    );
    expect(x.reached).toBe(false);
    expect(x.gap.carbs).toBeCloseTo(300);
  });
  it('accepts missing and zero targets', () => {
    expect(
      Number.isFinite(
        balanceDay(items, { kcal: 1500, protein: null, carbs: 0, fat: null })
          .after.kcal,
      ),
    ).toBe(true);
  });
  it('is quick on a long day', () => {
    const long = Array.from({ length: 40 }, (_, i) => ({
      id: `i${i}`,
      food: ALL[i % 10]!,
      amount: 100,
      locked: false,
    }));
    const start = performance.now();
    balanceDay(long, target);
    expect(performance.now() - start).toBeLessThan(1500);
  });
});

describe('the catalogue reference row', () => {
  it('is never read as a piece: 300 g of a fruit is not "3 of 100 g"', () => {
    const melon = {
      ...F.rice,
      servings: [
        { unitKey: 'reference', ar: '100 جم', en: '100 g', quantity: 100 },
      ],
      practical: { step: 100, min: 100, typical: 300, max: 600 },
    };
    expect(defaultQuantity(melon)).toEqual({
      value: 300,
      unit: { kind: 'basis', value: 'g' },
    });
  });
});
