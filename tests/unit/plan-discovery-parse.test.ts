import { describe, expect, it } from 'vitest';
import { parseQuery } from '../../lib/plan-discovery/parse';
import type { Condition } from '../../lib/plan-discovery/types';

const foods = new Map(
  [
    'شوفان',
    'لبن',
    'فراخ',
    'رز',
    'عيش',
    'بلدي',
    'oats',
    'milk',
    'chicken',
    'جبنه قريش',
    'لبن رايب',
  ].map((w) => [w, w]),
);
/** Compact form, so the table below reads like the search box. */
const short = (c: Condition): string => {
  if (c.kind === 'number') {
    const mark = {
      about: '~',
      exact: '=',
      lt: '<',
      lte: '<=',
      gt: '>',
      gte: '>=',
      between: '',
    }[c.op];
    return `${c.field}${c.op === 'between' ? `[${c.value}-${c.max}]` : mark + c.value}${c.within ? `±${c.within}` : ''}${c.loose ? '!' : ''}`;
  }
  if (c.kind === 'goal') return `goal:${c.goal}`;
  if (c.kind === 'trait') return `trait:${c.trait}`;
  if (c.kind === 'tag') return `tag:${c.tag}`;
  if (c.kind === 'food') return `${c.exclude ? '-' : '+'}${c.food}`;
  if (c.kind === 'text') return `"${c.text}"`;
  return 'target';
};
const read = (text: string) =>
  parseQuery(text, { foods, tags: ['ليالي'], clientName: 'منى السيد' })
    .parts.map((p) => short(p.condition) + (p.assumed ? '?' : ''))
    .join(' ');

const TABLE: [string, string][] = [
  // The owner's own examples.
  ['تنشيف 1800', 'goal:cut kcal~1800'],
  ['تنشيف 1800 سعر', 'goal:cut kcal~1800'],
  ['تضخيم 3000', 'goal:bulk kcal~3000'],
  ['تثبيت 2200', 'goal:maintain kcal~2200'],
  ['أقل من 2000', 'kcal<2000'],
  ['أكتر من 2500', 'kcal>2500'],
  ['من 1800 لـ 2200', 'kcal[1800-2200]'],
  ['تنشيف أقل من 1800', 'goal:cut kcal<1800'],
  ['تضخيم 4 وجبات', 'goal:bulk meals=4'],
  ['1800 سعر 150 بروتين', 'kcal~1800 protein~150'],
  ['اقتصادي 2000', 'tag:budget kcal~2000'],
  ['3 وجبات', 'meals=3'],
  ['cut 1800', 'goal:cut kcal~1800'],
  ['bulk 3000', 'goal:bulk kcal~3000'],
  ['maintenance 2200', 'goal:maintain kcal~2200'],
  ['1800 kcal 150g protein', 'kcal~1800 protein~150'],
  ['<2000', 'kcal<2000'],
  ['>2500', 'kcal>2500'],
  ['1800-2200', 'kcal[1800-2200]'],
  ['تنشيف 1800 سعر 4 وجبات', 'goal:cut kcal~1800 meals=4'],
  // Digits and number shapes.
  ['تنشيف ١٨٠٠', 'goal:cut kcal~1800'],
  ['تنشيف ١٬٨٠٠ سعرة', 'goal:cut kcal~1800'],
  ['2,000 سعر', 'kcal~2000'],
  ['1.8k', 'kcal~1800'],
  ['2k cut', 'kcal~2000 goal:cut'],
  ['۲۲۰۰', 'kcal~2200'],
  ['1800سعر', 'kcal~1800'],
  ['150g protein 1800', 'protein~150 kcal~1800'],
  ['150p 1800', 'protein~150 kcal~1800'],
  ['الف وتمنميه سعر', 'kcal~1800'],
  ['الفين سعر', 'kcal~2000'],
  ['الفين ومتين', 'kcal~2000 "ومتين"'],
  ['الفين وميتين', 'kcal~2200'],
  ['ميه وخمسين بروتين', 'protein~150'],
  ['اربع وجبات', 'meals=4'],
  ['وجبتين', 'meals=2'],
  // Comparisons in every order.
  ['تحت 2000', 'kcal<2000'],
  ['فوق ال 2500', 'kcal>2500'],
  ['2000+', 'kcal>=2000'],
  ['2000 فأقل', 'kcal<=2000'],
  ['2500 او اكتر', 'kcal>=2500'],
  ['2000 بالكتير', 'kcal<=2000'],
  ['مش أكتر من 2000', 'kcal<=2000'],
  ['لحد 2000', 'kcal<=2000'],
  ['2500 على الأقل', 'kcal>=2500'],
  ['بروتين أكتر من 150', 'protein>150'],
  ['اكتر من 150 بروتين', 'protein>150'],
  ['بروتين 150 جم', 'protein~150'],
  ['سعرات 1800 بروتين 150', 'kcal~1800 protein~150'],
  ['calories under 2000', 'kcal<2000'],
  ['بين 1800 و 2200', 'kcal[1800-2200]'],
  ['من 1800 لحد 2200 سعر', 'kcal[1800-2200]'],
  ['between 1800 and 2200', 'kcal[1800-2200]'],
  ['2200-1800', 'kcal[1800-2200]'],
  ['من 150 ل 180 بروتين', 'protein[150-180]'],
  ['1800 2200', 'kcal[1800-2200]?'],
  // About and exactly.
  ['حوالي 1800', 'kcal~1800!'],
  ['1800 تقريبا', 'kcal~1800!'],
  ['~1800', 'kcal~1800!'],
  ['1800 بالظبط', 'kcal=1800'],
  ['1800 ± 50', 'kcal~1800±50'],
  // Guesses are marked as guesses.
  ['1800 150', 'kcal~1800 protein~150?'],
  ['تنشيف 4', 'goal:cut meals=4?'],
  ['150', '"150"'],
  ['150 جم', 'protein~150?'],
  // Goals and their other names.
  ['تخسيس 1500', 'goal:cut kcal~1500'],
  ['نظام خسارة وزن', 'goal:cut'],
  ['ضخامة ٣٠٠٠', 'goal:bulk kcal~3000'],
  ['fat loss 1600', 'goal:cut kcal~1600'],
  ['إعادة تشكيل 2100', 'goal:recomp kcal~2100'],
  ['من غير هدف', 'goal:null'],
  ['تنشيف تضخيم', 'goal:cut goal:bulk'],
  // Food, with and without.
  ['فيه شوفان', '+شوفان'],
  ['شوفان وفراخ', '+شوفان +فراخ'],
  ['من غير لبن', '-لبن'],
  ['تنشيف من غير لبن رايب', 'goal:cut -لبن رايب'],
  ['bulk with oats no milk', 'goal:bulk +oats -milk'],
  ['بدون فراخ 2000', '-فراخ kcal~2000'],
  // Tags, traits, plan words.
  ['بروتين عالي 2000', 'trait:high-protein kcal~2000'],
  ['high protein cut', 'trait:high-protein goal:cut'],
  ['لو كارب', 'trait:low-carb'],
  ['نظام سريع للطلبة', 'tag:quick tag:student'],
  ['ليالي 2000', 'tag:ليالي kcal~2000'],
  ['اسبوع كامل تضخيم', 'days=7 goal:bulk'],
  ['بدايل', 'trait:alternatives'],
  // Names and mixed sentences.
  ['منى السيد', '"منى السيد"'],
  ['هدف منى', 'target'],
  [
    'عايز نظام تنشيف 1800 سعر 4 وجبات فيه شوفان',
    'goal:cut kcal~1800 meals=4 +شوفان',
  ],
  ['تنشيف under 1800 kcal', 'goal:cut kcal<1800'],
  ['cut 1800 سعر 4 meals', 'goal:cut kcal~1800 meals=4'],
  // One letter off.
  ['تنشيق 1800', 'goal:cut kcal~1800'],
  ['تضخبم 3000', 'goal:bulk kcal~3000'],
  ['maintenence 2200', 'goal:maintain kcal~2200'],
  ['150 protien 1800', 'protein~150 kcal~1800'],
  ['', ''],
  ['   ', ''],
];

describe('reads what coaches write', () => {
  it.each(TABLE)('%s', (text, expected) => {
    expect(read(text)).toBe(expected);
  });

  it('marks the exact characters, so the words can be highlighted where they stand', () => {
    const text = 'عايز تنشيف ١٨٠٠ سعر، 4 وجبات';
    const { parts } = parseQuery(text);
    expect(parts.map((p) => text.slice(p.start, p.end))).toEqual([
      'تنشيف',
      '١٨٠٠ سعر',
      '4 وجبات',
    ]);
  });

  it('keeps words a coach asked to be read as plain text', () => {
    expect(
      parseQuery('تنشيف 1800', { literal: ['تنشيف'] }).parts.map(
        (p) => p.condition.kind,
      ),
    ).toEqual(['text', 'number']);
  });

  it('turns a limit around when the coach says not', () => {
    const op = (text: string) =>
      parseQuery(text).parts.map((p) =>
        p.condition.kind === 'number'
          ? `${p.condition.op} ${p.condition.value}`
          : `${p.condition.kind}`,
      );
    expect(op('مش تحت 1500')).toEqual(['gte 1500']);
    expect(op('مش فوق 2000')).toEqual(['lte 2000']);
    expect(op('مش اقل من 1500')).toEqual(['gte 1500']);
    expect(op('مش أكتر من ٢٠٠٠')).toEqual(['lte 2000']);
    expect(op('لا يقل عن 1500')).toEqual(['gte 1500']);
    expect(op('ميزيدش عن 2000')).toEqual(['lte 2000']);
    expect(op('not under 1500')).toEqual(['gte 1500']);
    expect(op('not more than 2000 kcal')).toEqual(['lte 2000']);
    expect(op('not over 2000')).toEqual(['lte 2000']);
    expect(op('no less than 1500')).toEqual(['gte 1500']);
    expect(op('بروتين مش تحت 140')).toEqual(['gte 140']);
  });

  it('never claims the opposite of what was written', () => {
    // Every "not" in front of every kind of word: understood as its opposite, or left as plain text. Never dropped.
    for (const not of ['مش', 'not', 'من غير'])
      for (const word of [
        '1800',
        'تنشيف',
        'cut',
        'عالي البروتين',
        'رمضان',
        'مفضلة',
        'حوالي 1800',
        'أسبوع',
      ]) {
        const kinds = parseQuery(`${not} ${word}`, { foods }).parts.map(
          (p) => p.condition.kind,
        );
        expect([`${not} ${word}`, ...new Set(kinds)]).toEqual([
          `${not} ${word}`,
          'text',
        ]);
      }
    for (const not of ['مش', 'not', 'من غير', 'not with', 'مش فيه'])
      expect([
        not,
        parseQuery(`${not} شوفان`, { foods }).parts.map((p) => p.condition),
      ]).toEqual([not, [{ kind: 'food', food: 'شوفان', exclude: true }]]);
  });

  it('leaves impossible numbers as text, at once', () => {
    const start = performance.now();
    for (const text of [
      '99999999999999 سعرة',
      '01001234567',
      '5000 بروتين',
      '300 وجبة',
      '1e99',
    ])
      expect([
        text,
        parseQuery(text).parts.some((p) => p.condition.kind === 'number'),
      ]).toEqual([text, false]);
    expect(performance.now() - start).toBeLessThan(200);
  });

  it('says what it corrected', () => {
    expect(parseQuery('تنشيق').parts[0]!.read).toBe('تنشيف');
  });

  it('stays instant on long input', () => {
    const text = 'تنشيف 1800 سعر 4 وجبات فيه شوفان من غير لبن '.repeat(20);
    parseQuery(text, { foods });
    const start = performance.now();
    for (let i = 0; i < 50; i++) parseQuery(text, { foods });
    expect((performance.now() - start) / 50).toBeLessThan(40);
  });
});
