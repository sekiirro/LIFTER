/** Where a new form begins. */
import { blankDraft } from '../forms/builder-model';
import type { StaffFormDraft } from '../forms/staff-contracts';

/** One section from the start, so the first question has somewhere to go. */
export const freshForm = (id: string): StaffFormDraft => ({
  ...blankDraft(id),
  sections: [{ id: 'section-1', title: { ar: 'الأسئلة', en: 'Questions' } }],
});
export const copyOf = (form: StaffFormDraft, id: string): StaffFormDraft => ({
  ...structuredClone(form),
  id,
  status: 'draft',
  revision: 0,
  title: {
    ar: form.title.ar && `${form.title.ar} (نسخة)`,
    en: form.title.en && `${form.title.en} (copy)`,
  },
});
