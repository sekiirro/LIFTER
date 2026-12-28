/** Conditions back into the coach's own words. Everything written here reads back to the same condition. */
import type { Condition, Goal, NumberField, Trait } from './types';

export type Lang = 'ar' | 'en';
const group = new Intl.NumberFormat('en-US');
export const figure = (value: number) => group.format(value);

export const GOAL_WORD: Record<Lang, Record<Goal, string>> = {
  ar: { cut: 'تنشيف', bulk: 'تضخيم', maintain: 'تثبيت', recomp: 'إعادة تشكيل' },
  en: { cut: 'cut', bulk: 'bulk', maintain: 'maintenance', recomp: 'recomp' },
};
export const NO_GOAL_WORD: Record<Lang, string> = {
  ar: 'من غير هدف',
  en: 'no goal',
};
export const TRAIT_WORD: Record<Lang, Record<Trait, string>> = {
  ar: {
    'high-protein': 'بروتين عالي',
    'low-carb': 'كارب قليل',
    'training-meals': 'أيام تمرين',
    alternatives: 'بدايل',
    favourite: 'مفضلة',
  },
  en: {
    'high-protein': 'high protein',
    'low-carb': 'low carb',
    'training-meals': 'training days',
    alternatives: 'alternatives',
    favourite: 'favourites',
  },
};
export const TAG_WORD: Record<Lang, Record<string, string>> = {
  ar: {
    budget: 'اقتصادي',
    quick: 'سريع',
    egyptian: 'مصري',
    student: 'طلبة',
    ramadan: 'رمضان',
    vegetarian: 'نباتي',
    'dairy-free': 'خالي من الألبان',
  },
  en: {
    budget: 'budget',
    quick: 'quick',
    egyptian: 'egyptian',
    student: 'student',
    ramadan: 'ramadan',
    vegetarian: 'vegetarian',
    'dairy-free': 'dairy free',
  },
};
const UNIT: Record<Lang, Record<NumberField, string>> = {
  ar: {
    kcal: 'سعرة',
    protein: 'بروتين',
    carbs: 'كارب',
    fat: 'دهون',
    meals: 'وجبات',
    days: 'أيام',
  },
  en: {
    kcal: 'kcal',
    protein: 'protein',
    carbs: 'carbs',
    fat: 'fat',
    meals: 'meals',
    days: 'days',
  },
};
const COUNTED = (lang: Lang, field: NumberField, value: number): string => {
  if (lang === 'en')
    return `${value} ${value === 1 ? UNIT.en[field].slice(0, -1) : UNIT.en[field]}`;
  if (field === 'meals')
    return value === 1
      ? 'وجبة واحدة'
      : value === 2
        ? 'وجبتين'
        : `${value} وجبات`;
  return value === 1
    ? '1 يوم'
    : value === 2
      ? 'يومين'
      : value === 7
        ? 'أسبوع'
        : value > 10
          ? `${value} يوم`
          : `${value} أيام`;
};

export function write(c: Condition, lang: Lang): string {
  const ar = lang === 'ar';
  switch (c.kind) {
    case 'goal':
      return c.goal ? GOAL_WORD[lang][c.goal] : NO_GOAL_WORD[lang];
    case 'trait':
      return TRAIT_WORD[lang][c.trait];
    case 'tag':
      return TAG_WORD[lang][c.tag] ?? c.tag;
    case 'food':
      return c.exclude
        ? `${ar ? 'من غير' : 'no'} ${c.food}`
        : `${ar ? 'فيه' : 'with'} ${c.food}`;
    case 'target':
      return ar ? 'هدف العميل' : 'client target';
    case 'text':
      return c.text;
    case 'number': {
      const counted = c.field === 'meals' || c.field === 'days';
      const n = figure(c.value);
      const unit = UNIT[lang][c.field];
      if (counted && c.op === 'exact') return COUNTED(lang, c.field, c.value);
      switch (c.op) {
        case 'between':
          return ar
            ? `من ${n} لـ ${figure(c.max ?? c.value)} ${unit}`
            : `${n}-${figure(c.max ?? c.value)} ${unit}`;
        case 'lt':
          return ar ? `أقل من ${n} ${unit}` : `under ${n} ${unit}`;
        case 'lte':
          return ar ? `${n} ${unit} بالكتير` : `at most ${n} ${unit}`;
        case 'gt':
          return ar ? `أكتر من ${n} ${unit}` : `over ${n} ${unit}`;
        case 'gte':
          return ar ? `${n} ${unit} على الأقل` : `at least ${n} ${unit}`;
        case 'exact':
          return ar ? `${n} ${unit} بالظبط` : `exactly ${n} ${unit}`;
        default:
          return c.within !== undefined
            ? `${n} ± ${c.within} ${unit}`
            : c.loose
              ? ar
                ? `حوالي ${n} ${unit}`
                : `around ${n} ${unit}`
              : `${n} ${unit}`;
      }
    }
  }
}

/** Adds words at the end, or replaces a piece of the sentence, keeping single spaces. */
export function splice(
  text: string,
  start: number,
  end: number,
  words: string,
): string {
  const before = text.slice(0, start).trimEnd();
  const after = text.slice(end).trimStart();
  return [before, words, after].filter(Boolean).join(' ');
}
