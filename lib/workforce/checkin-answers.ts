type Locale = 'en' | 'ar';

function localized(value: unknown, locale: Locale): string | null {
  if (typeof value === 'string') return value.trim() || null;
  if (value && typeof value === 'object') {
    const v = value as Record<string, unknown>;
    return localized(v[locale] ?? v.en ?? v.ar, locale);
  }
  return null;
}

/**
 * Answers in the order of the published form, labelled from the version snapshot the client answered. `unit` is the form's
 * own, only beside an answer; whoever shows the answers decides whether to say it.
 */
export function labelledAnswers(
  answers: Record<string, unknown>,
  snapshot: unknown,
  locale: Locale,
) {
  const list = (snapshot as { questions?: unknown[] } | null)?.questions;
  const questions = (Array.isArray(list) ? list : []).filter(
    (q): q is Record<string, unknown> =>
      typeof (q as { id?: unknown })?.id === 'string',
  );
  const text = (value: unknown, options: unknown[]): string => {
    if (Array.isArray(value))
      return value
        .map((item) => text(item, options))
        .join(locale === 'ar' ? '، ' : ', ');
    if (value === null || value === undefined || value === '') return '';
    const option = options.find((o) => {
      const opt = o as Record<string, unknown>;
      return String(opt?.id ?? opt?.value ?? '') === String(value);
    }) as Record<string, unknown> | undefined;
    const label = option ? localized(option.label, locale) : null;
    if (label) return label;
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  };
  const known = new Set(questions.map((q) => q.id as string));
  const lines: { label: string; value: string; unit?: string }[] = [
    ...questions.map((q) => {
      const value = text(
        answers[q.id as string],
        Array.isArray(q.options) ? q.options : [],
      );
      const unit = value ? localized(q.unit, locale) : null;
      return {
        label:
          localized(q.label, locale) ??
          localized(q.title, locale) ??
          String(q.id),
        value,
        ...(unit ? { unit } : {}),
      };
    }),
    ...Object.entries(answers)
      .filter(([id]) => !known.has(id))
      .map(([id, value]) => ({ label: id, value: text(value, []) })),
  ];
  return lines;
}
