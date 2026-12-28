/** What a browser may ask, checked field by field. Anything else is refused before it reaches the engine. */
import type { Ask } from './contract';
import { TAGS } from './lexicon';
import type {
  Condition,
  Goal,
  NumberField,
  NumberOp,
  Source,
  Trait,
} from './types';

const GOALS: readonly unknown[] = [
  'cut',
  'bulk',
  'maintain',
  'recomp',
] satisfies Goal[];
const FIELDS: readonly unknown[] = [
  'kcal',
  'protein',
  'carbs',
  'fat',
  'meals',
  'days',
] satisfies NumberField[];
const OPS: readonly unknown[] = [
  'about',
  'exact',
  'lt',
  'lte',
  'gt',
  'gte',
  'between',
] satisfies NumberOp[];
const TRAITS: readonly unknown[] = [
  'high-protein',
  'low-carb',
  'training-meals',
  'alternatives',
  'favourite',
] satisfies Trait[];
const SORTS: readonly unknown[] = [
  'closest',
  'recent',
  'used',
  'name',
  'kcal',
] satisfies NonNullable<Ask['options']['sort']>[];
/** More words than anyone writes in one sentence. */
const MOST = 24;
export const LONGEST_TAG = 24;

type Loose = Record<string, unknown>;
const isObject = (value: unknown): value is Loose =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const amount = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= 0 &&
  value <= 1_000_000;
const phrase = (value: unknown, most = 200): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= most;

function conditionOf(raw: unknown): Condition | null {
  if (!isObject(raw)) return null;
  switch (raw.kind) {
    case 'number': {
      if (
        !FIELDS.includes(raw.field) ||
        !OPS.includes(raw.op) ||
        !amount(raw.value)
      )
        return null;
      if (
        (raw.max !== undefined && !amount(raw.max)) ||
        (raw.within !== undefined && !amount(raw.within))
      )
        return null;
      return {
        kind: 'number',
        field: raw.field as NumberField,
        op: raw.op as NumberOp,
        value: raw.value,
        ...(amount(raw.max) ? { max: raw.max } : {}),
        ...(amount(raw.within) ? { within: raw.within } : {}),
        ...(raw.loose === true ? { loose: true as const } : {}),
      };
    }
    case 'goal':
      return raw.goal === null || GOALS.includes(raw.goal)
        ? { kind: 'goal', goal: raw.goal as Goal | null }
        : null;
    case 'trait':
      return TRAITS.includes(raw.trait)
        ? { kind: 'trait', trait: raw.trait as Trait }
        : null;
    case 'tag':
      return phrase(raw.tag, LONGEST_TAG)
        ? { kind: 'tag', tag: raw.tag }
        : null;
    case 'food':
      return phrase(raw.food) && typeof raw.exclude === 'boolean'
        ? { kind: 'food', food: raw.food, exclude: raw.exclude }
        : null;
    case 'target':
      return { kind: 'target' };
    case 'text':
      return phrase(raw.text) ? { kind: 'text', text: raw.text } : null;
    default:
      return null;
  }
}

export function askOf(raw: unknown): Ask | null {
  if (
    !isObject(raw) ||
    !Array.isArray(raw.conditions) ||
    raw.conditions.length > MOST ||
    (raw.lang !== 'ar' && raw.lang !== 'en')
  )
    return null;
  const conditions = raw.conditions.map(conditionOf);
  if (conditions.some((c) => c === null)) return null;
  const options = isObject(raw.options) ? raw.options : {};
  const { target } = options;
  const wanted =
    isObject(target) && amount(target.kcal)
      ? {
          kcal: target.kcal,
          ...(amount(target.protein) ? { protein: target.protein } : {}),
          ...(amount(target.carbs) ? { carbs: target.carbs } : {}),
          ...(amount(target.fat) ? { fat: target.fat } : {}),
        }
      : null;
  return {
    conditions: conditions as Condition[],
    options: {
      target: wanted,
      sort: SORTS.includes(options.sort)
        ? (options.sort as Ask['options']['sort'])
        : 'closest',
      archived: options.archived === true,
    },
    lang: raw.lang,
    ...(typeof raw.limit === 'number' &&
    Number.isSafeInteger(raw.limit) &&
    raw.limit > 0
      ? { limit: raw.limit }
      : {}),
  };
}
export const sourceOf = (raw: unknown): Source | null =>
  raw === 'templates' || raw === 'clients' ? raw : null;

/** Tags as they are kept: no empty ones, no doubles, no more than the database accepts. */
export function tagsOf(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.some((t) => typeof t !== 'string'))
    return null;
  const tags = [
    ...new Set((raw as string[]).map((t) => t.trim()).filter(Boolean)),
  ];
  return tags.length <= 12 && tags.every((t) => t.length <= LONGEST_TAG)
    ? tags
    : null;
}
/** Tags every workspace has. The others are its own. */
export const isOwnTag = (tag: string) =>
  !(TAGS as readonly string[]).includes(tag);
