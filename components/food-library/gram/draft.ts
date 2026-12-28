/** A food while it is being written: everything is text until it is saved. Pure. */
import type { FoodState } from '../../../lib/nutrition-lab/types';
import { isReference } from '../../../lib/nutrition-lab/foods';
import { normalizeName, readAmount } from '../../../lib/nutrition-lab/text';
import {
  kcalGap,
  NUTRIENTS,
  per100Of,
  type LibraryFood,
  type Nutrient,
} from '../../../lib/food-library/ask';
import {
  unitKeyFor,
  WEIGHING,
  type FoodRecord,
  type Written,
} from '../../../lib/food-library/record';

export type DraftServing = {
  key: string;
  unitKey: string | null;
  name: string;
  weight: string;
  other: string;
};
export type Draft = {
  ar: string;
  en: string;
  state: FoodState | null;
  basis: 'g' | 'ml';
  per: string;
  numbers: Record<Nutrient, string>;
  servings: DraftServing[];
  group: string | null;
  brand: string;
  brandOther: string;
  aliases: string;
  /** Identity of an existing food. It never changes with its name. */
  product: string | null;
  preparation: string | null;
  /** The plain "100 g" row as it was, so its key survives. */
  reference: {
    unitKey: string;
    ar: string;
    en: string;
    quantity: number;
  } | null;
};
export const emptyDraft = (name = ''): Draft => ({
  ar: /[a-z]/i.test(name) && !/[\u0600-\u06ff]/.test(name) ? '' : name,
  en: /[a-z]/i.test(name) && !/[\u0600-\u06ff]/.test(name) ? name : '',
  state: null,
  basis: 'g',
  per: '100',
  numbers: { kcal: '', protein: '', carbs: '', fat: '', fiber: '' },
  servings: [],
  group: null,
  brand: '',
  brandOther: '',
  aliases: '',
  product: null,
  preparation: null,
  reference: null,
});
export function draftOf(
  food: LibraryFood,
  record: FoodRecord,
  locale: 'ar' | 'en',
): Draft {
  const text = (value: number | null) => (value === null ? '' : String(value));
  return {
    ar: record.names.ar ?? '',
    en: record.names.en ?? '',
    state: food.state,
    basis: food.basis,
    per: '100',
    numbers: {
      kcal: text(food.per100.kcal),
      protein: text(food.per100.protein),
      carbs: text(food.per100.carbs),
      fat: text(food.per100.fat),
      fiber: text(food.per100.fiber),
    },
    servings: food.servings
      .filter((one) => !isReference(one))
      .map((one) => ({
        key: one.unitKey,
        unitKey: one.unitKey,
        name: one[locale],
        weight: String(one.quantity),
        other: one[locale === 'ar' ? 'en' : 'ar'],
      })),
    group: food.group,
    brand: food.brand?.[locale] ?? '',
    brandOther: food.brand?.[locale === 'ar' ? 'en' : 'ar'] ?? '',
    aliases: food.aliases.join(locale === 'ar' ? '، ' : ', '),
    product: record.product,
    preparation: record.preparation,
    reference: food.servings.find((one) => isReference(one)) ?? null,
  };
}

/** "Like this one, but": what was weighed, counted and measured comes along; what names that one food stays with it. */
export function draftFrom(food: LibraryFood, locale: 'ar' | 'en'): Draft {
  const record = {
    names: food.names,
    product: null,
    preparation: null,
  } as unknown as FoodRecord;
  return { ...draftOf(food, record, locale), aliases: '', reference: null };
}

/** Somebody else saved first: their food is the new start, and what this person changed stays written on top of it. */
export function rebase(fresh: Draft, start: Draft, mine: Draft): Draft {
  const same = (a: unknown, b: unknown) =>
    JSON.stringify(a) === JSON.stringify(b);
  const out = { ...fresh, numbers: { ...fresh.numbers } } as Draft &
    Record<string, unknown>;
  for (const key of Object.keys(mine) as (keyof Draft)[]) {
    if (key === 'numbers') {
      for (const one of NUTRIENTS)
        if (mine.numbers[one] !== start.numbers[one])
          out.numbers[one] = mine.numbers[one];
    } else if (!same(mine[key], start[key]))
      Object.assign(out, { [key]: mine[key] });
  }
  return out;
}

/** Empty is "not written", which is not zero. */
export const readNumber = (text: string): number | null | 'bad' => {
  if (!text.trim()) return null;
  if (/^0+(?:[.,]0*)?$/.test(text.trim()) || /^[٠]+$/.test(text.trim()))
    return 0;
  return readAmount(text) ?? 'bad';
};

export type Problems = Partial<
  Record<'name' | 'state' | 'per' | 'sum' | Nutrient, true>
> & {
  servings?: Record<string, 'name' | 'weight'>;
};
export function readDraft(draft: Draft) {
  const problems: Problems = {};
  if (!draft.ar.trim() && !draft.en.trim()) problems.name = true;
  if (!draft.state) problems.state = true;
  const per = readNumber(draft.per);
  if (per === null || per === 'bad' || per <= 0) problems.per = true;
  const size = typeof per === 'number' && per > 0 ? per : 100;
  const values = {} as Record<Nutrient, number | null>;
  for (const key of NUTRIENTS) {
    const value = readNumber(draft.numbers[key]);
    if (value === 'bad' || (value === null && key !== 'fiber'))
      problems[key] = true;
    values[key] = value === 'bad' ? null : per100Of(key, value, size);
  }
  const sum = (values.protein ?? 0) + (values.carbs ?? 0) + (values.fat ?? 0);
  if (sum > 100) problems.sum = true;
  const bad: Record<string, 'name' | 'weight'> = {};
  for (const one of draft.servings) {
    const weight = readNumber(one.weight);
    if (!one.name.trim() && !one.weight.trim()) continue;
    if (!one.name.trim()) bad[one.key] = 'name';
    else if (weight === null || weight === 'bad' || weight <= 0)
      bad[one.key] = 'weight';
  }
  if (Object.keys(bad).length) problems.servings = bad;
  const { kcal, protein, carbs, fat } = values;
  const gap =
    kcal !== null &&
    protein !== null &&
    carbs !== null &&
    fat !== null &&
    !problems.sum
      ? kcalGap({ kcal, protein, carbs, fat })
      : null;
  return { problems, values, sum, per: size, gap };
}

export function writeDraft(draft: Draft, locale: 'ar' | 'en'): Written | null {
  const { problems, values } = readDraft(draft);
  if (Object.keys(problems).length || !draft.state) return null;
  // Every food can be counted by the hundred; the database asks for one serving at least.
  const words =
    draft.basis === 'g' ? ['100 جم', '100 g'] : ['100 مل', '100 ml'];
  const reference = {
    unitKey: draft.reference?.unitKey ?? 'reference',
    ar: words[0]!,
    en: words[1]!,
    quantity: 100,
  };
  const taken: string[] = [
    reference.unitKey,
    ...draft.servings.flatMap((one) => one.unitKey ?? []),
  ];
  const servings = draft.servings
    .filter((one) => one.name.trim())
    .map((one) => {
      const unitKey =
        one.unitKey ??
        unitKeyFor(locale === 'en' ? one.name : one.other, taken);
      taken.push(unitKey);
      const names = {
        [locale]: one.name.trim(),
        [locale === 'ar' ? 'en' : 'ar']: one.other.trim(),
      };
      return {
        unitKey,
        ar: names.ar ?? '',
        en: names.en ?? '',
        quantity: readNumber(one.weight) as number,
      };
    });
  const name = draft.ar.trim() || draft.en.trim();
  const brand = {
    [locale]: draft.brand.trim(),
    [locale === 'ar' ? 'en' : 'ar']: draft.brand.trim()
      ? draft.brandOther.trim()
      : '',
  };
  return {
    ar: draft.ar.trim(),
    en: draft.en.trim(),
    basis: draft.basis,
    state: draft.state,
    weighing: WEIGHING[draft.state],
    product: draft.product ?? normalizeName(name),
    preparation:
      draft.product && draft.preparation ? draft.preparation : draft.state,
    per100: {
      kcal: values.kcal!,
      protein: values.protein!,
      carbs: values.carbs!,
      fat: values.fat!,
      fiber: values.fiber,
    },
    servings: [reference, ...servings],
    aliases: draft.aliases
      .split(/[،,\n]/)
      .map((one) => one.trim())
      .filter(Boolean)
      .slice(0, 24),
    brand: { ar: brand.ar ?? '', en: brand.en ?? '' },
    group: draft.group,
  };
}
export const sameDraft = (a: Draft, b: Draft) =>
  JSON.stringify(a) === JSON.stringify(b);
