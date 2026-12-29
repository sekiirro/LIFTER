/** A food as it is read, written and saved in the library. Shared by the page and its server actions. Pure. */
import type { FoodState, LabFood } from '../nutrition-lab/types';
import { MAX_CATALOG_TEXT_LENGTH } from '../catalog/schemas';
import type { LibraryFood } from './ask';

export type LibraryDesk = {
  team: {
    food: LabFood;
    at: string;
    mine: boolean;
    by: string | null;
    workspace: string | null;
  }[];
  hidden: LabFood[];
  mine: string[];
  /** What the open gym put into the library, checked or not. */
  ours: string[];
  /** Unchecked foods of this person's other gyms. They have no place on this gym's page. */
  elsewhere: string[];
};

type Numbers = {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number | null;
};
export type FoodRecord = {
  food: LabFood;
  canEdit: boolean;
  names: { ar: string | null; en: string | null };
  product: string;
  preparation: string;
  revision: number;
  hidden: boolean;
  checked: boolean;
  variant: string | null;
  source: {
    kind?: string;
    name?: string;
    ref?: string;
    url?: string;
    corrected?: boolean;
    added?: boolean;
    original?: Partial<Numbers> & { quantity?: number; unit?: string };
    previous?: FoodRecord['source'];
  } | null;
  check: { date?: string; notes?: string; confidence?: string } | null;
  correctedAt: string | null;
  versions: {
    version: number;
    at: string;
    by: string | null;
    names: { ar: string | null; en: string | null };
    basis: 'g' | 'ml';
    weighing: string;
    per100: Numbers;
  }[];
  usage: { plans: number; templates: number };
};

export type Verdict = 'check' | 'hide' | 'show';
export type SaveResult =
  | { status: 'ok'; food: LibraryFood }
  /** The same name, weighed the same way, is already there. */
  | { status: 'twin'; id: string | null }
  | {
      status:
        | 'near'
        | 'stale'
        | 'limit'
        | 'invalid'
        | 'not_permitted'
        | 'unavailable';
    };

export type Written = {
  ar: string;
  en: string;
  basis: 'g' | 'ml';
  state: FoodState;
  weighing: 'raw' | 'cooked' | 'not_applicable';
  product: string;
  preparation: string;
  per100: Numbers;
  /** `unitKey` is kept from the version before: saved plans and remembered portions call a serving by it. */
  servings: { unitKey: string; ar: string; en: string; quantity: number }[];
  aliases: string[];
  brand: { ar: string; en: string };
  group: string | null;
};

export const WEIGHING = {
  raw: 'raw',
  dry: 'raw',
  cooked: 'cooked',
  drained: 'cooked',
  ready: 'not_applicable',
} as const satisfies Record<FoodState, Written['weighing']>;

/** A key for a serving that has none yet, unlike any other of this food. */
export function unitKeyFor(name: string, taken: readonly string[]): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'serving';
  let key = base;
  for (let i = 2; taken.includes(key); i++) key = `${base}_${i}`;
  return key;
}

const text = (value: unknown): value is string =>
  typeof value === 'string' &&
  Array.from(value).length <= MAX_CATALOG_TEXT_LENGTH;
const number = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** What a browser sent, or null when any part of it is not what the page writes. */
export function readWritten(value: unknown): Written | null {
  if (!value || typeof value !== 'object') return null;
  const w = value as Written;
  if (
    !text(w.ar) ||
    !text(w.en) ||
    !(w.ar.trim() || w.en.trim()) ||
    (w.basis !== 'g' && w.basis !== 'ml') ||
    !Object.hasOwn(WEIGHING, w.state) ||
    !text(w.product) ||
    !text(w.preparation) ||
    !w.product.trim() ||
    !w.preparation.trim() ||
    !w.per100 ||
    ![w.per100.kcal, w.per100.protein, w.per100.carbs, w.per100.fat].every(
      number,
    ) ||
    !(w.per100.fiber === null || number(w.per100.fiber)) ||
    !Array.isArray(w.servings) ||
    w.servings.length < 1 ||
    w.servings.length > 20 ||
    !w.servings.every(
      (one) =>
        one &&
        text(one.unitKey) &&
        one.unitKey.trim() !== '' &&
        text(one.ar) &&
        text(one.en) &&
        (one.ar.trim() || one.en.trim()) &&
        number(one.quantity) &&
        one.quantity > 0,
    ) ||
    new Set(w.servings.map((one) => one.unitKey)).size !== w.servings.length ||
    !Array.isArray(w.aliases) ||
    w.aliases.length > 24 ||
    !w.aliases.every(text) ||
    !w.brand ||
    !text(w.brand.ar) ||
    !text(w.brand.en) ||
    !(w.group === null || text(w.group))
  )
    return null;
  return {
    ar: w.ar.trim(),
    en: w.en.trim(),
    basis: w.basis,
    state: w.state,
    weighing: WEIGHING[w.state],
    product: w.product.trim(),
    preparation: w.preparation.trim(),
    per100: {
      kcal: w.per100.kcal,
      protein: w.per100.protein,
      carbs: w.per100.carbs,
      fat: w.per100.fat,
      fiber: w.per100.fiber,
    },
    servings: w.servings.map((one) => ({
      unitKey: one.unitKey,
      ar: one.ar.trim(),
      en: one.en.trim(),
      quantity: one.quantity,
    })),
    aliases: w.aliases.map((one) => one.trim()).filter(Boolean),
    brand: { ar: w.brand.ar.trim(), en: w.brand.en.trim() },
    group: w.group,
  };
}
