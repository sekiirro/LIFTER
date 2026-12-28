import { flattenApplicability, type FormAnswerType } from './validation';
import type {
  LocalizedFormsCopy,
  StaffFormDraft,
  StaffFormQuestion,
} from './staff-contracts';

/**
 * What every form is made of (spec 015): an empty draft, ids that stay unique, and the order conditions depend on.
 * How the studio edits a form is in `lib/forms/engine`.
 */

const NON_ANSWERABLE: readonly FormAnswerType[] = [
  'displayOnly',
  'profileText',
  'computedAge',
];

export const EMPTY_COPY = (): LocalizedFormsCopy => ({ en: '', ar: '' });

export function blankDraft(id: string): StaffFormDraft {
  return {
    id,
    title: EMPTY_COPY(),
    sections: [],
    questions: [],
    deadlineDays: 3,
    status: 'draft',
    revision: 0,
  };
}

export function nextUniqueChoiceValue(
  existing: readonly string[] | undefined,
): string {
  const set = new Set(existing ?? []);
  let n = 1;
  while (set.has(`option-${n}`)) n += 1;
  return `option-${n}`;
}

export function wouldCreateConditionCycle(
  form: StaffFormDraft,
  questionId: string,
  dependencyId: string,
): boolean {
  if (questionId === dependencyId) return true;
  const byId = new Map(form.questions.map((q) => [q.id, q]));
  const visited = new Set<string>();
  const stack = [dependencyId];
  while (stack.length > 0) {
    const currentId = stack.pop()!;
    if (currentId === questionId) return true;
    if (visited.has(currentId)) continue;
    visited.add(currentId);
    const current = byId.get(currentId);
    if (!current) continue;
    for (const cond of flattenApplicability(current.when)) {
      stack.push(cond.questionId);
    }
    if (current.derivedOptions?.sourceQuestionId) {
      stack.push(current.derivedOptions.sourceQuestionId);
    }
  }
  return false;
}

export function orderedQuestions(
  form: Pick<StaffFormDraft, 'sections' | 'questions'>,
): StaffFormQuestion[] {
  const seenSections = new Set(form.sections.map((section) => section.id));
  const grouped = form.sections.flatMap((section) =>
    form.questions.filter((question) => question.sectionId === section.id),
  );
  const orphans = form.questions.filter(
    (question) => !seenSections.has(question.sectionId),
  );
  return [...grouped, ...orphans];
}

export type DependencyIssueCode =
  | 'self_condition'
  | 'condition_cycle'
  | 'condition_order'
  | 'condition_non_answerable'
  | 'condition_missing_source';

export type DependencyIssue = {
  code: DependencyIssueCode;
  questionId: string;
  sourceId: string;
};

export function findInvalidDependencies(
  form: StaffFormDraft,
): DependencyIssue[] {
  const ordered = orderedQuestions(form);
  const byId = new Map(ordered.map((q) => [q.id, q]));
  const positions = new Map(ordered.map((q, idx) => [q.id, idx]));
  const issues: DependencyIssue[] = [];
  const seen = new Set<string>();
  const push = (
    code: DependencyIssueCode,
    questionId: string,
    sourceId: string,
  ) => {
    const key = `${code}:${questionId}:${sourceId}`;
    if (seen.has(key)) return;
    seen.add(key);
    issues.push({ code, questionId, sourceId });
  };

  for (const q of ordered) {
    const qPos = positions.get(q.id) ?? -1;
    const refs = [
      ...flattenApplicability(q.when).map((condition) => condition.questionId),
      ...(q.derivedOptions?.sourceQuestionId
        ? [q.derivedOptions.sourceQuestionId]
        : []),
    ];
    for (const sourceId of refs) {
      if (sourceId === q.id) {
        push('self_condition', q.id, sourceId);
        continue;
      }
      const source = byId.get(sourceId);
      if (!source) {
        push('condition_missing_source', q.id, sourceId);
        continue;
      }
      if (isNonAnswerable(source.type)) {
        push('condition_non_answerable', q.id, sourceId);
      }
      if (wouldCreateConditionCycle(form, q.id, sourceId)) {
        push('condition_cycle', q.id, sourceId);
      } else if ((positions.get(sourceId) ?? -1) >= qPos) {
        push('condition_order', q.id, sourceId);
      }
    }
  }
  return issues;
}

export function isNonAnswerable(type: FormAnswerType): boolean {
  return NON_ANSWERABLE.includes(type);
}

export function uniqueId(
  base: string,
  questions: readonly { id: string }[],
): string {
  if (!questions.some((question) => question.id === base)) return base;
  let suffix = 2;
  while (questions.some((question) => question.id === `${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}

export function uniqueSectionId(sections: readonly { id: string }[]): string {
  let n = sections.length + 1;
  while (sections.some((section) => section.id === `section-${n}`)) n += 1;
  return `section-${n}`;
}

export function questionsOf(
  form: StaffFormDraft,
  sectionId: string,
): readonly StaffFormQuestion[] {
  return form.questions.filter((question) => question.sectionId === sectionId);
}
