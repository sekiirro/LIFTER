import {
  divExact100,
  mulExact,
  parseExactDecimal,
  serializeExactDecimal,
} from '../plans/nutrition/macros';
import type { Locale } from '../design/preferences';

/** Pure helpers for the WO Food library (P16W). No I/O: unit-tested. */

export type FoodBasis = 'g' | 'ml';
export type BasisFilter = '' | FoodBasis;

export type FoodRowView = {
  id: string;
  otherName?: string;
  product?: string;
  preparation?: string;
  weighing?: 'raw' | 'cooked' | 'not_applicable';
  fiber?: number | null;
  version?: number;
  canEdit?: boolean;
  removableRevision?: number;
  servings?: {
    key: string;
    labelAr: string;
    labelEn: string;
    quantity: number;
  }[];
  name: string;
  kcal: number | null;
  basis: FoodBasis;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
};

export const FOOD_PAGE_SIZE = 20;
export const QUERY_MAX = 120;

export function parseBasis(value: unknown): BasisFilter {
  return value === 'g' || value === 'ml' ? value : '';
}

export function cleanQuery(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, QUERY_MAX) : '';
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Maps a `catalog_search` food row to a view row; rows without any name are dropped (never shown blank). */
export function toFoodRow(
  resultId: string,
  payload: Record<string, unknown> | null | undefined,
  locale: Locale,
): FoodRowView | null {
  if (!payload) return null;
  const pick = (key: string) =>
    typeof payload[key] === 'string' ? (payload[key] as string).trim() : '';
  const weighing = pick('weighing_state');
  const name = pick(`name_${locale}`) || pick('name_en') || pick('name_ar');
  if (!name) return null;
  return {
    id: resultId,
    name,
    otherName:
      pick(locale === 'ar' ? 'name_en' : 'name_ar') !== name
        ? pick(locale === 'ar' ? 'name_en' : 'name_ar')
        : undefined,
    product: pick('product_identity_norm') || undefined,
    preparation: pick('preparation_identity_norm') || undefined,
    weighing:
      weighing === 'raw' ||
      weighing === 'cooked' ||
      weighing === 'not_applicable'
        ? weighing
        : undefined,
    fiber: finite(payload.fiber_g),
    kcal: finite(payload.kcal),
    basis: payload.basis === 'ml' ? 'ml' : 'g',
    protein: finite(payload.protein_g) ?? finite(payload.protein),
    carbs: finite(payload.carbohydrate_g) ?? finite(payload.carbs),
    fat: finite(payload.fat_g) ?? finite(payload.fat),
  };
}

export function foodsHref(input: {
  workspaceId?: string | null;
  tab?: 'templates' | null;
  q?: string;
  basis?: BasisFilter;
  cursor?: string | null;
  template?: string | null;
}): string {
  const params = new URLSearchParams();
  if (input.workspaceId) params.set('workspace', input.workspaceId);
  if (input.tab) params.set('tab', input.tab);
  if (input.q) params.set('q', input.q);
  if (input.basis) params.set('basis', input.basis);
  if (input.cursor) params.set('cursor', input.cursor);
  if (input.template) params.set('template', input.template);
  const text = params.toString();
  return `/food-library${text ? `?${text}` : ''}`;
}

export function templatesHref(
  workspaceId?: string | null,
  template?: string | null,
  archived?: boolean,
) {
  const params = new URLSearchParams();
  if (workspaceId) params.set('workspace', workspaceId);
  if (template) params.set('template', template);
  if (archived) params.set('status', 'archived');
  return '/nutrition-templates' + (params.size ? '?' + params : '');
}

export function newFoodHref(workspaceId?: string | null): string {
  return `/food-library/new${workspaceId ? `?workspace=${workspaceId}` : ''}`;
}

const numberTag = (locale: Locale) =>
  locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US';

/** Western digits in both locales (BIZ-02), at most two decimals. */
export function fmtNumber(value: number, locale: Locale): string {
  return value.toLocaleString(numberTag(locale), {
    useGrouping: false,
    maximumFractionDigits: 2,
  });
}

export function fill(
  text: string,
  values: Record<string, string | number>,
): string {
  return Object.entries(values).reduce(
    (out, [key, value]) => out.replaceAll(`{${key}}`, String(value)),
    text,
  );
}

export type ServingRowError = {
  labelAr?: 'required' | 'too_long';
  labelEn?: 'required' | 'too_long';
  basisQuantity?: 'positive';
};

/** Per-row serving validation matching `validateFoodEditorDraft` rules (positive qty, >=1 label, <=maxLen). */
export function validateServingRows(
  servings: readonly {
    labelAr: string;
    labelEn: string;
    basisQuantity: string;
  }[],
  maxLength: number,
): ServingRowError[] {
  return servings.map((serving) => {
    const row: ServingRowError = {};
    const arLen = Array.from(serving.labelAr.trim()).length;
    const enLen = Array.from(serving.labelEn.trim()).length;
    if (arLen > maxLength) row.labelAr = 'too_long';
    if (enLen > maxLength) row.labelEn = 'too_long';
    if (!arLen && !enLen) {
      row.labelAr = 'required';
      row.labelEn = 'required';
    }
    const qty =
      serving.basisQuantity.trim() === ''
        ? Number.NaN
        : Number(serving.basisQuantity);
    if (!Number.isFinite(qty) || qty <= 0) row.basisQuantity = 'positive';
    return row;
  });
}

/** Protein + carbs + fat grams of a draft (NaN-safe: blank/invalid count as 0 for display only). */
export function macroTotal(draft: {
  protein: string;
  carbs: string;
  fat: string;
}): number {
  return (['protein', 'carbs', 'fat'] as const).reduce((sum, key) => {
    const value = Number(draft[key].trim() === '' ? 'NaN' : draft[key]);
    return sum + (Number.isFinite(value) && value > 0 ? value : 0);
  }, 0);
}

export function foodDecimal(value: number): string {
  return value.toLocaleString('en-US', {
    useGrouping: false,
    maximumFractionDigits: 20,
  });
}

export function scaleFoodValue(
  value: number | null | undefined,
  quantity: number,
): number | null {
  if (
    value == null ||
    !Number.isFinite(value) ||
    !Number.isFinite(quantity) ||
    value < 0 ||
    quantity < 0
  )
    return null;
  return Number(
    serializeExactDecimal(
      divExact100(
        mulExact(
          parseExactDecimal(foodDecimal(value)),
          parseExactDecimal(foodDecimal(quantity)),
        ),
      ),
    ),
  );
}
