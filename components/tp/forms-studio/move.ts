import { questionsOf } from '../../../lib/forms/builder-model';
import type { StaffFormDraft } from '../../../lib/forms/staff-contracts';
import { fillN, type StudioCopy } from './studio-copy';

/** Screen-reader sentence for where a moved question ended up. */
export function moveAnnouncement(
  form: StaffFormDraft,
  questionId: string,
  locale: 'en' | 'ar',
  c: StudioCopy,
): string {
  const question = form.questions.find((q) => q.id === questionId);
  if (!question) return '';
  const at = form.sections.findIndex((s) => s.id === question.sectionId);
  const section = form.sections[at];
  return fillN(c.moved, {
    q: question.label[locale].trim() || question.label.en.trim() || questionId,
    n:
      questionsOf(form, question.sectionId).findIndex(
        (q) => q.id === questionId,
      ) + 1,
    s: section?.title[locale].trim() || fillN(c.sectionN, { n: at + 1 }),
  });
}
