/* Form text helpers shared by the Forms Studio surfaces. */
import type { Locale } from '../../../lib/design/preferences';
import type {
  LocalizedFormsCopy,
  StaffFormDraft,
} from '../../../lib/forms/staff-contracts';

export const localized = (value: LocalizedFormsCopy, locale: Locale) =>
  value[locale].trim() || value[locale === 'ar' ? 'en' : 'ar'].trim();

export function translationCounts(form: StaffFormDraft) {
  const slots = [form.title, ...form.sections.map(({ title }) => title)];
  for (const question of form.questions) {
    slots.push(question.label, ...(question.optionLabels ?? []));
    if (question.displayText) slots.push(question.displayText);
    if (question.unit) slots.push(question.unit);
    for (const label of Object.values(question.labels ?? {})) {
      if (typeof label === 'object' && (label.en || label.ar))
        slots.push(label);
    }
  }
  return {
    total: slots.length,
    ar: slots.filter((slot) => !slot.ar.trim()).length,
    en: slots.filter((slot) => !slot.en.trim()).length,
  };
}
