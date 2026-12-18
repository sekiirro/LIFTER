import type { Locale } from '../design/preferences';
import { EQUIPMENT_CODES, MUSCLE_GROUP_CODES } from '../catalog/schemas';

/** Pure helpers for the WO Exercise library (P17W). No I/O: unit-tested. */

export const EXERCISE_PAGE_SIZE = 20;
export const QUERY_MAX = 120;

export type ExerciseScope = 'global' | 'workspace';

export type ExerciseRowView = {
  id: string;
  /** Localized display name (falls back to the other language, never blank). */
  name: string;
  muscle: string;
  equipment: string;
  scope: ExerciseScope;
  /** Keyset cursor of the row (workspace library only). */
  cursor?: string;
};

export function cleanQuery(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, QUERY_MAX) : '';
}

/** Facet value guard: only taxonomy codes pass, anything else is "no filter". */
export function parseMuscle(value: unknown): string {
  return typeof value === 'string' &&
    (MUSCLE_GROUP_CODES as readonly string[]).includes(value)
    ? value
    : '';
}

export function parseEquipment(value: unknown): string {
  return typeof value === 'string' &&
    (EQUIPMENT_CODES as readonly string[]).includes(value)
    ? value
    : '';
}

/**
 * Maps `catalog_search` / `workspace_library` exercise rows to view rows. A resolved (effective) name is authoritative,
 * including a cleared override; rows missing taxonomy still render with an honest "—" instead of vanishing (P17W-06 / AR-P17W-3).
 */
export function toExerciseRows(
  data: unknown,
  locale: Locale,
): ExerciseRowView[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as Record<string, unknown>;
    if (
      typeof row.result_id !== 'string' ||
      !row.result_payload ||
      typeof row.result_payload !== 'object'
    )
      return [];
    const payload = row.result_payload as Record<string, unknown>;
    const effective =
      payload.effective_fields && typeof payload.effective_fields === 'object'
        ? (payload.effective_fields as Record<string, unknown>)
        : null;
    const resolvedName =
      effective?.name && typeof effective.name === 'object'
        ? ((effective.name as Record<string, unknown>).value as
            Record<string, unknown> | undefined)
        : undefined;
    const nameAr = resolvedName ? resolvedName.name_ar : payload.name_ar;
    const nameEn = resolvedName ? resolvedName.name_en : payload.name_en;
    const ar = typeof nameAr === 'string' ? nameAr.trim() : '';
    const en = typeof nameEn === 'string' ? nameEn.trim() : '';
    if (!en && !ar) return [];
    const equipment = Array.isArray(payload.equipment_codes)
      ? payload.equipment_codes[0]
      : undefined;
    return [
      {
        id: row.result_id,
        name: locale === 'ar' ? ar || en : en || ar,
        muscle:
          typeof payload.primary_muscle_code === 'string'
            ? payload.primary_muscle_code
            : '',
        equipment: typeof equipment === 'string' ? equipment : '',
        scope: row.result_kind === 'private' ? 'workspace' : 'global',
        ...(typeof row.result_cursor === 'string'
          ? { cursor: row.result_cursor }
          : {}),
      },
    ];
  });
}

export function libraryHref(input: {
  workspaceId?: string | null;
  tab?: 'templates' | null;
  q?: string;
  muscle?: string;
  equipment?: string;
  cursor?: string | null;
  template?: string | null;
}): string {
  const params = new URLSearchParams();
  if (input.workspaceId) params.set('workspace', input.workspaceId);
  if (input.tab) params.set('tab', input.tab);
  if (input.q) params.set('q', input.q);
  if (input.muscle) params.set('muscle', input.muscle);
  if (input.equipment) params.set('equipment', input.equipment);
  if (input.cursor) params.set('cursor', input.cursor);
  if (input.template) params.set('template', input.template);
  const text = params.toString();
  return `/exercise-library${text ? `?${text}` : ''}`;
}

export function detailHref(
  id: string,
  input: { workspaceId?: string | null; scope?: ExerciseScope } = {},
): string {
  const params = new URLSearchParams();
  if (input.workspaceId) params.set('workspace', input.workspaceId);
  if (input.scope === 'workspace') params.set('scope', 'workspace');
  const text = params.toString();
  return `/exercise-library/${id}${text ? `?${text}` : ''}`;
}

/** The "Add exercise" entry: workspace scope when a workspace is active, global (PO) otherwise. */
export function newExerciseHref(workspaceId?: string | null): string {
  return workspaceId
    ? `/exercise-library/new?scope=workspace&workspace=${encodeURIComponent(workspaceId)}`
    : '/exercise-library/new';
}

export function variationsHref(workspaceId?: string | null): string {
  return `/catalog-variations${workspaceId ? `?workspace=${encodeURIComponent(workspaceId)}` : ''}`;
}

const numberTag = (locale: Locale) =>
  locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US';

/** Western digits in both locales (BIZ-02). */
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

/** Host of an https video URL for the media badge ("youtube.com"), or null when it is not a valid URL. */
export function videoHost(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}
