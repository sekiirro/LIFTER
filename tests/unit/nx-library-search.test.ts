/*
 * The real library, asked the way a coach in Egypt asks. Each line is what was typed and what has to come first,
 * so a new food or a new weight cannot quietly push the usual one down.
 */
import { describe, expect, it } from 'vitest';
import { parseLine } from '../../lib/nutrition-lab/parse';
import {
  buildSearchIndex,
  classify,
  searchFoods,
} from '../../lib/nutrition-lab/search';
import type {
  FoodGroup,
  FoodState,
  LabFood,
} from '../../lib/nutrition-lab/types';
import names from './fixtures/nutrition-library-names.json';

type Row = [
  string,
  string,
  string,
  string[],
  [string, string] | 0,
  FoodGroup,
  FoodState,
  number,
  0 | 1,
  string | 0,
  string,
];
const foods = (names as unknown as Row[]).map(
  ([slug, ar, en, aliases, brand, group, state, weight, exact, line, family]) =>
    ({
      id: slug,
      slug,
      names: { ar, en },
      aliases,
      brand: brand ? { ar: brand[0], en: brand[1] } : null,
      group,
      family,
      state,
      weight,
      exact: exact === 1,
      line: line || null,
      popularity: 2,
      basis: 'g',
      servings: [],
      practical: null,
    }) as unknown as LabFood,
);
const index = buildSearchIndex(foods);
const ask = (typed: string, limit = 8) =>
  searchFoods(index, parseLine(typed).query, {}, limit);
const found = (typed: string, limit = 8) =>
  ask(typed, limit).map((hit) => hit.food.slug);

describe('what a coach types first finds', () => {
  it.each([
    ['150 فراخ', 'chicken-breast-grilled'],
    ['فراخ ١٥٠', 'chicken-breast-grilled'],
    ['دجاج', 'chicken-breast-grilled'],
    ['chicken', 'chicken-breast-grilled'],
    ['فراخ نيه', 'chicken-breast-raw'],
    ['رز', 'rice-white-cooked'],
    ['أرز', 'rice-white-cooked'],
    ['rice', 'rice-white-cooked'],
    ['رز ني', 'rice-egyptian-dry'],
    ['رز مفلفل', 'rice-baladi-fat'],
    ['رز شعرية', 'rice-vermicelli'],
    ['بيض', 'egg-boiled'],
    ['3 بيض', 'egg-boiled'],
    ['بياض', 'egg-white-raw'],
    ['عيش', 'bread-baladi'],
    ['خبز', 'bread-baladi'],
    ['توست اسمر', 'toast-brown'],
    ['شوفان', 'oats-dry'],
    ['oats', 'oats-dry'],
    ['بطاطس', 'potato-boiled'],
    ['بطاطا', 'sweet-potato-baked'],
    ['مكرونه', 'pasta-boiled'],
    ['لحمة مفرومة', 'beef-ground-lean10-cooked'],
    ['مفرومة 5 %', 'beef-ground-lean5-cooked'],
    ['تونة', 'tuna-water-drained'],
    ['سمك', 'tilapia-grilled'],
    ['جمبري', 'shrimp-boiled'],
    ['جبنة', 'cheese-kareesh'],
    ['قريش', 'cheese-kareesh'],
    ['لبن نص دسم', 'milk-half'],
    ['لبن خالي', 'milk-skim'],
    ['حليب', 'milk-full'],
    ['زبادي', 'yogurt-plain'],
    ['زبادي يوناني', 'yogurt-greek-nonfat'],
    ['سكر', 'sugar'],
    ['محشي', 'cabbage-stuffed'],
    ['لبن بدون سكر', 'almond-milk'],
    ['فول', 'foul-medames'],
    ['فول سوداني', 'peanuts-roasted'],
    ['عدس', 'lentil-boiled'],
    ['زيت', 'oil-olive'],
    ['زيتون', 'olives-green'],
    ['زبدة', 'butter'],
    ['زبدة فول سوداني', 'abuauf-peanut-butter'],
    ['peanut butter', 'abuauf-peanut-butter'],
    ['موز', 'banana'],
    ['موزة', 'banana'],
    ['موزة بقري', 'beef-shank-simmered'],
    ['تمر', 'date-medjool'],
    ['بلح', 'date-fresh'],
    ['قوطة', 'tomato'],
    ['ردة', 'wheat-bran'],
    ['مكسرات', 'almonds'],
    ['فاكهة', 'banana'],
    ['طعميه', 'taamia'],
    ['فلافل', 'taamia'],
    ['كشرى', 'koshari'],
    ['بيبسي', 'soft-drink'],
    ['جهينة', 'juhayna-milk-full'],
    ['رايب', 'milk-rayeb'],
    ['لبن رايب', 'milk-rayeb'],
    ['فينو', 'bread-fino'],
    ['سلطة', 'salad-green'],
    ['مكرونة بشاميل', 'macaroni-bechamel'],
    ['ديك رومي مدخن', 'mafaza-smoked-turkey'],
    ['juhayna', 'juhayna-milk-full'],
    ['زبادي جهينة', 'juhayna-greek-2'],
    ['دومتي فيتا', 'domty-feta-plus'],
    ['بروتين بار بندق', 'abuauf-protein-bar-hazelnut'],
    ['واي', 'whey-concentrate'],
    ['واي بروتين', 'whey-concentrate'],
    ['whey', 'whey-concentrate'],
    ['بروتين', 'whey-concentrate'],
    ['ايزو', 'whey-isolate'],
    ['واي ايزوليت', 'whey-isolate'],
    ['هيدرو', 'whey-hydrolysate'],
    ['رز بسمتي', 'rice-basmati-cooked'],
    ['بسمتي ني', 'rice-basmati-dry'],
    ['نسكافيه', 'coffee-instant'],
    ['لبن جهينة خالي الدسم', 'juhayna-milk-skim'],
    ['كاتشب دايت', 'organic-nation-ketchup-zero'],
    ['شيبسي بالانس', 'balance-protein-puffs'],
    ['شاورما فراخ', 'sandwich-shawarma-chicken'],
    ['باسا', 'pangasius-baked'],
    ['جمبري مشوي', 'shrimp-grilled'],
    ['بياض بيض مسلوق', 'egg-white-cooked'],
    ['بطاطا مسلوقة', 'sweet-potato-boiled'],
    ['كريم اوف رايس', 'cream-of-rice'],
    ['دقيق الشوفان', 'oat-flour'],
    ['سكر دايت', 'sweetener'],
  ])('%s → %s', (typed, slug) => expect(found(typed)[0]).toBe(slug));
});

describe('what must not get in the way', () => {
  it.each([
    ['بيض', /rice|bread|cheese|flour/],
    ['بيض ني', /rice|sugar|onion/],
    ['زيت', /^olives/],
    ['بلح', /balah-el-sham/],
    ['فول', /peanut/],
    ['رز', /^kofta|stuffed/],
    ['لبن', /labneh/],
    ['سكر', /tea|bread|toast|milk/],
    ['كاتشب', /pretzel|tostino/],
    ['سمك', /tuna|lizard|sole/],
    ['موز', /shank|dango/],
    ['لحمة', /camel|goat|buffalo/],
    ['لبن', /dango|lamoo|banana/],
  ])('%s never brings %s', (typed, pattern) =>
    expect(found(typed).filter((slug) => pattern.test(slug!))).toEqual([]),
  );
  it('shows the state asked for and not the other one', () => {
    for (const hit of ask('رز مطبوخ')) expect(hit.food.state).toBe('cooked');
    for (const hit of ask('فراخ نية'))
      expect(hit.food.state).not.toBe('cooked');
    expect(found('فراخ مشوية')).not.toContain('chicken-breast-boiled');
  });
  it('keeps a rare food for the coach who writes its name', () => {
    expect(found('بسبوسة')).toContain('basbousa');
    expect(found('بسب')).toContain('basbousa');
    expect(found('لحمة جملي')[0]).toBe('camel-raw');
    expect(found('سيريلاك')).toHaveLength(2);
    expect(found('بلح الشام')[0]).toBe('balah-el-sham');
  });
  it('shows one line per product until a flavour is written', () => {
    const bars = ask('بروتين بار').filter(
      (hit) => hit.food.line === 'abuauf-protein-bar',
    );
    expect(bars).toHaveLength(1);
    expect(bars[0]!.more).toBeGreaterThan(3);
  });
  it('shows several cuts, each raw and cooked, before more ways to cook one', () => {
    const first = found('فراخ', 6);
    expect(first).toContain('chicken-breast-raw');
    expect(first).toContain('chicken-thigh-roasted');
    expect(first).not.toContain('chicken-breast-boiled');
  });
  it('shows the rice people really cook among the first four', () =>
    expect(found('رز', 4)).toContain('rice-baladi-fat'));
  it('keeps every fat level of minced beef before dishes made with it', () => {
    const slugs = found('لحمة مفرومة', 6);
    expect(slugs.every((slug) => slug!.startsWith('beef-ground'))).toBe(true);
  });
  it('offers dried dates after fresh ones, and fresh after dried', () => {
    expect(found('بلح')).toEqual(['date-fresh', 'date-medjool', 'date-deglet']);
    expect(found('تمر').slice(0, 2)).toEqual(['date-medjool', 'date-deglet']);
  });
  it('lists the three kinds of whey and nothing else first', () =>
    expect(found('واي بروتين', 3).sort()).toEqual([
      'whey-concentrate',
      'whey-hydrolysate',
      'whey-isolate',
    ]));
  it('puts products after plain foods, one row for each brand', () => {
    const hits = ask('توست');
    const brands = hits.map((hit) => hit.food.brand?.en ?? null);
    expect(brands.slice(0, 3)).toEqual([null, null, null]);
    const named = brands.filter(Boolean);
    expect(new Set(named).size).toBe(named.length);
  });
  it('says when nothing fits every word, and never picks for the coach', () => {
    const hits = ask('فراخ بانيه مشوية');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((hit) => hit.near)).toBe(true);
    expect(classify(index, '150 فراخ بانيه مشوية').reason).toBe('ambiguous');
  });
  it('does not turn a general word into one certain food in a pasted plan', () => {
    for (const line of ['200 جرام فراخ', '100 جرام كبدة', '30 جرام سوداني'])
      expect(classify(index, line).reason).toBe('ambiguous');
    expect(classify(index, '100 جرام صدور فراخ مشوية').reason).toBe('exact');
  });
});

it('offers the usual foods before anything is written', () => {
  const hits = ask('');
  expect(hits).toHaveLength(8);
  expect(hits.every((hit) => hit.food.weight >= 90)).toBe(true);
});
it('has one name for one food', () =>
  expect(new Set(foods.map((food) => food.names.ar)).size).toBe(foods.length));
it('answers while the coach is still typing', () => {
  const start = performance.now();
  for (let i = 0; i < 20; i++) ask('صدور فراخ');
  expect((performance.now() - start) / 20).toBeLessThan(25);
});
