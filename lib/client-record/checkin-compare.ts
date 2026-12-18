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
    const descriptions = Array.isArray(q.optionDescriptions)
      ? q.optionDescriptions
      : [];
    ids.forEach((id, i) => {
      if (typeof id === 'string') {
        const description = localized(descriptions[i], locale);
        if (description) optionDescriptions[id] = description;
      }
    });
    return [
      {
        id: q.id,
        type: typeof q.type === 'string' ? q.type : 'shortText',
        label: localized(q.label, locale) ?? localized(q.title, locale) ?? q.id,
        unit: localized(q.unit, locale),
        choices,
        optionDescriptions,
      },
    ];
  });
}

export function formatCheckinAnswer(
  question: CheckinQuestion | undefined,
  raw: unknown,
): string | null {
  if (raw === null || raw === undefined) return null;
  const one = (value: unknown): string => {
    if (typeof value === 'string')
      return question?.choices[value] ?? value.trim();
    if (typeof value === 'number' || typeof value === 'boolean')
      return String(value);
    return JSON.stringify(value);
  };
  const text = Array.isArray(raw) ? raw.map(one).join(', ') : one(raw);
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
