import { formatTagEntryLabel } from '../forms/tag-entries';
import { ANATOMY_MUSCLE_OPTIONS } from '../forms/presentation';

/**
 * Check-in answers are keyed by stable question id inside one immutable form version snapshot.
 * Comparison matches by (form id, question id) only, never by label text, and never across different forms.
 */
export type CheckinQuestion = {
  id: string;
  type: string;
  label: string;
  unit: string | null;
  choices: Record<string, string>;
  /** Optional descriptions are retained for future card renderers. */
  optionDescriptions?: Record<string, string>;
  renderer?: string;
  locale?: 'en' | 'ar';
};

export type CheckinForm = {
  formId: string | null;
  version: number | null;
  questions: CheckinQuestion[];
};

export type CompareState =
  'changed' | 'unchanged' | 'new' | 'removed' | 'missing';

export type CompareItem = {
  id: string;
  label: string;
  state: CompareState;
  current: string | null;
  previous: string | null;
  /** Only when both answers are numbers of the same numeric type and unit. */
  delta: number | null;
  unit: string | null;
  /** The question's type differs between the two form versions. */
  typeChanged: boolean;
};

export type CompareResult =
  | { comparable: false }
  | { comparable: true; sameVersion: boolean; items: CompareItem[] };

const NUMERIC = new Set(['number', 'slider']);

function localized(value: unknown, locale: 'en' | 'ar'): string | null {
  if (typeof value === 'string') return value.trim() || null;
  if (value && typeof value === 'object') {
    const v = value as Record<string, unknown>;
    return localized(v[locale] ?? v.en ?? v.ar, locale);
  }
  return null;
}

export function readCheckinQuestions(
  snapshot: unknown,
  locale: 'en' | 'ar',
): CheckinQuestion[] {
  const list = (snapshot as { questions?: unknown[] } | null)?.questions;
  return (Array.isArray(list) ? list : []).flatMap((raw) => {
    const q = raw as Record<string, unknown>;
    if (typeof q?.id !== 'string' || q.type === 'displayOnly') return [];
    const choices: Record<string, string> = {};
    const optionDescriptions: Record<string, string> = {};
    const ids = Array.isArray(q.choices) ? q.choices : [];
    const labels = Array.isArray(q.optionLabels) ? q.optionLabels : [];
    ids.forEach((id, i) => {
      if (typeof id === 'string')
        choices[id] = localized(labels[i], locale) ?? id;
    });
    /* Some stored versions hold each choice as { id, label }: without this the page shows the raw id. */
    (Array.isArray(q.options) ? q.options : []).forEach((option) => {
      const o = option as { id?: unknown; label?: unknown } | null;
      const label = typeof o?.id === 'string' && localized(o.label, locale);
      if (label) choices[o!.id as string] ??= label;
    });
    const descriptions = Array.isArray(q.optionDescriptions)
      ? q.optionDescriptions
      : [];
    ids.forEach((id, i) => {
      if (typeof id === 'string') {
        const description = localized(descriptions[i], locale);
        if (description) optionDescriptions[id] = description;
      }
    });
    const pres =
      q.presentation && typeof q.presentation === 'object'
        ? (q.presentation as { renderer?: unknown })
        : null;
    return [
      {
        id: q.id,
        type: typeof q.type === 'string' ? q.type : 'shortText',
        label: localized(q.label, locale) ?? localized(q.title, locale) ?? q.id,
        unit: localized(q.unit, locale),
        choices,
        optionDescriptions,
        ...(typeof pres?.renderer === 'string'
          ? { renderer: pres.renderer }
          : {}),
        locale,
      },
    ];
  });
}

export function formatCheckinAnswer(
  question: CheckinQuestion | undefined,
  raw: unknown,
): string | null {
  if (raw === null || raw === undefined) return null;
  const loc = question?.locale ?? 'en';
  const one = (value: unknown): string => {
    if (typeof value === 'boolean') {
      return loc === 'ar' ? (value ? 'نعم' : 'لأ') : value ? 'Yes' : 'No';
    }
    if (typeof value === 'number') return String(value);
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!trimmed) return '';
      if (question?.choices[trimmed]) return question.choices[trimmed];
      if (trimmed.startsWith('ref:')) return formatTagEntryLabel(trimmed);
      if (
        question?.renderer === 'anatomy' ||
        ANATOMY_MUSCLE_OPTIONS.some((m) => m.code === trimmed)
      ) {
        const hit = ANATOMY_MUSCLE_OPTIONS.find((m) => m.code === trimmed);
        if (
          hit &&
          (question?.renderer === 'anatomy' || question?.type === 'multiChoice')
        ) {
          return hit.label[loc];
        }
      }
      if (question?.type === 'derivedChoice' && trimmed.startsWith('meal-')) {
        const n = trimmed.slice(5);
        return loc === 'ar' ? `بعد الوجبة ${n}` : `After meal ${n}`;
      }
      return trimmed;
    }
    if (value && typeof value === 'object') {
      const obj = value as Record<string, unknown>;
      const parts = Object.entries(obj)
        .filter(
          ([, v]) => v !== null && v !== undefined && String(v).trim() !== '',
        )
        .map(([k, v]) => `${k}: ${String(v)}`);
      return parts.join(loc === 'ar' ? '، ' : ', ');
    }
    return String(value);
  };
  const text = Array.isArray(raw)
    ? raw
        .map(one)
        .filter(Boolean)
        .join(loc === 'ar' ? '، ' : ', ')
    : one(raw);
  return text.trim() === '' ? null : text;
}

function numeric(raw: unknown): number | null {
  const value = typeof raw === 'string' ? Number(raw) : raw;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function compareCheckins(
  current: { answers: Record<string, unknown> | null; form: CheckinForm },
  previous: { answers: Record<string, unknown> | null; form: CheckinForm },
): CompareResult {
  if (
    !current.form.formId ||
    !previous.form.formId ||
    current.form.formId !== previous.form.formId
  )
    return { comparable: false };
  const cur = current.answers ?? {};
  const prev = previous.answers ?? {};
  const curQ = new Map(current.form.questions.map((q) => [q.id, q]));
  const prevQ = new Map(previous.form.questions.map((q) => [q.id, q]));
  const order = [
    ...current.form.questions.map((q) => q.id),
    ...previous.form.questions.map((q) => q.id).filter((id) => !curQ.has(id)),
  ];
  const items: CompareItem[] = [];
  for (const id of order) {
    const cq = curQ.get(id);
    const pq = prevQ.get(id);
    const now = cq ? formatCheckinAnswer(cq, cur[id]) : null;
    const before = pq ? formatCheckinAnswer(pq, prev[id]) : null;
    if (now === null && before === null) continue;
    const typeChanged = Boolean(cq && pq && cq.type !== pq.type);
    let state: CompareState;
    if (!pq) state = 'new';
    else if (!cq) state = 'removed';
    else if (now === null || before === null) state = 'missing';
    else state = now === before && !typeChanged ? 'unchanged' : 'changed';
    const sameNumeric =
      cq &&
      pq &&
      !typeChanged &&
      NUMERIC.has(cq.type) &&
      (cq.unit ?? null) === (pq.unit ?? null);
    const a = sameNumeric ? numeric(cur[id]) : null;
    const b = sameNumeric ? numeric(prev[id]) : null;
    items.push({
      id,
      label: (cq ?? pq)!.label,
      state,
      current: now,
      previous: before,
      delta:
        a !== null && b !== null ? Math.round((a - b) * 1000) / 1000 : null,
      unit: (cq ?? pq)!.unit,
      typeChanged,
    });
  }
  return {
    comparable: true,
    sameVersion: current.form.version === previous.form.version,
    items,
  };
}
