/**
 * Check-in answers labelled from the form version the client answered (configurable questions —
 * never a hard-coded questionnaire). Same rules as the WO detail (detail-actions.ts labelledAnswers),
 * plus the previous value of the same question for comparison. Pure, client-safe.
 */
type Locale = 'en' | 'ar';

export type AnswerLine = {
  id: string;
  label: string;
  value: string;
  previous: string | null;
  /** Numeric change vs the previous check-in, when both sides are plain numbers. */
  delta: number | null;
};

function localized(value: unknown, locale: Locale): string | null {
  if (typeof value === 'string') return value.trim() || null;
  if (value && typeof value === 'object') {
    const v = value as Record<string, unknown>;
    return localized(v[locale] ?? v.en ?? v.ar, locale);
  }
  return null;
}

function questionsOf(snapshot: unknown) {
  const list = (snapshot as { questions?: unknown[] } | null)?.questions;
  return (Array.isArray(list) ? list : []).filter(
    (q): q is Record<string, unknown> =>
      typeof (q as { id?: unknown })?.id === 'string',
  );
}

function textOf(value: unknown, options: unknown[], locale: Locale): string {
  if (Array.isArray(value))
    return value
      .map((item) => textOf(item, options, locale))
      .join(locale === 'ar' ? '، ' : ', ');
  if (value === null || value === undefined || value === '') return '';
  const option = options.find((o) => {
    const opt = o as Record<string, unknown>;
    return String(opt?.id ?? opt?.value ?? '') === String(value);
  }) as Record<string, unknown> | undefined;
  const label = option ? localized(option.label, locale) : null;
  if (label) return label;
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

const NUM = /^-?\d+(\.\d+)?$/;

export function labelAnswers(
  answers: Record<string, unknown>,
  snapshot: unknown,
  previous: Record<string, unknown> | null,
  locale: Locale,
): AnswerLine[] {
  const questions = questionsOf(snapshot);
  const known = new Set(questions.map((q) => q.id as string));
  const line = (id: string, label: string, options: unknown[]): AnswerLine => {
    const value = textOf(answers[id], options, locale);
    const prev =
      previous && id in previous ? textOf(previous[id], options, locale) : null;
    const delta =
      prev !== null && NUM.test(value) && NUM.test(prev)
        ? Number(value) - Number(prev)
        : null;
    return { id, label, value, previous: prev, delta };
  };
  return [
    ...questions.map((q) =>
      line(
        q.id as string,
        localized(q.label, locale) ??
          localized(q.title, locale) ??
          String(q.id),
        Array.isArray(q.options)
          ? q.options
          : Array.isArray(q.choices)
            ? q.choices.map((key, index) => ({
                id: key,
                label: Array.isArray(q.optionLabels)
                  ? q.optionLabels[index]
                  : key,
              }))
            : [],
      ),
    ),
    ...Object.keys(answers)
      .filter((id) => !known.has(id))
      .map((id) => line(id, id, [])),
  ];
}
