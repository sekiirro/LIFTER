import { findConditionCycles } from '../forms/builder-model';
import type {
  StaffFormDraft,
  StaffFormQuestion,
  LocalizedFormsCopy,
} from '../forms/staff-contracts';
import { validateFormDefinition } from '../forms/validation';

/**
 * What stands between a draft and Publish (T8). Mirrors the engine's publish rule: every visible
 * text needs English AND Arabic, and the question definitions must validate.
 */
export type Readiness = {
  ready: boolean;
  missingEn: number;
  missingAr: number;
  invalid: ReturnType<typeof formIssues>;
  /** First question that needs work, to jump to; null when the gap is the title or a section. */
  firstQuestionId: string | null;
};

const empty = (v: LocalizedFormsCopy, k: 'en' | 'ar') => !v[k].trim();

function questionSlots(q: StaffFormQuestion): LocalizedFormsCopy[] {
  const slots: LocalizedFormsCopy[] = [q.label, ...(q.optionLabels ?? [])];
  if (q.displayText) slots.push(q.displayText);
  if (q.unit) slots.push(q.unit);
  for (const label of Object.values(q.labels ?? {}))
    if (typeof label === 'object' && label && (label.en || label.ar))
      slots.push(label);
  return slots;
}

/** Definition problems, available at any time: engine validation plus condition cycles. */
export function formIssues(
  form: StaffFormDraft,
): readonly { code: string; questionId?: string }[] {
  return [
    ...validateFormDefinition(
      form.questions.map(({ label, ...question }) => {
        void label;
        return question;
      }),
    ),
    ...findConditionCycles(form).map((questionId) => ({
      code: 'condition_cycle',
      questionId,
    })),
  ];
}

export function publishReadiness(form: StaffFormDraft): Readiness {
  const formSlots = [form.title, ...form.sections.map((s) => s.title)];
  let missingEn = formSlots.filter((s) => empty(s, 'en')).length;
  let missingAr = formSlots.filter((s) => empty(s, 'ar')).length;
  let firstQuestionId: string | null = null;
  for (const q of form.questions) {
    const slots = questionSlots(q);
    const en = slots.filter((s) => empty(s, 'en')).length;
    const ar = slots.filter((s) => empty(s, 'ar')).length;
    missingEn += en;
    missingAr += ar;
    if ((en || ar) && !firstQuestionId) firstQuestionId = q.id;
  }
  const invalid = formIssues(form);
  if (!firstQuestionId)
    firstQuestionId = invalid.find((i) => i.questionId)?.questionId ?? null;
  return {
    ready:
      form.questions.length > 0 &&
      missingEn === 0 &&
      missingAr === 0 &&
      invalid.length === 0,
    missingEn,
    missingAr,
    invalid,
    firstQuestionId,
  };
}
