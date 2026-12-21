import type { FormAnswerType, FormQuestion } from './validation';
import {
  APPROVED_FORM_BOUNDS,
  flattenApplicability,
  type ApplicabilityCondition,
  type ApplicabilityRule,
} from './validation';
import type {
  LocalizedFormsCopy,
  StaffFormDraft,
  StaffFormQuestion,
} from './staff-contracts';

/**
 * P11W builder model: pure, side-effect-free edits of a StaffFormDraft.
 * Behaviour mirrors spec 015 FR-004/006/007/034/036/037 (bounds, presets,
 * stable ids, answer-type reconfiguration); nothing here talks to the backend.
 */

export type QuestionPreset = FormAnswerType | 'sex' | 'healthNotice';

export const ANSWER_TYPES: readonly FormAnswerType[] = [
  'shortText',
  'longText',
  'number',
  'singleChoice',
  'multiChoice',
  'boolean',
  'date',
  'slider',
  'imageChoice',
  'mealCount',
  'derivedChoice',
  'displayOnly',
  'profileText',
  'computedAge',
];

const NON_ANSWERABLE: readonly FormAnswerType[] = [
  'displayOnly',
  'profileText',
  'computedAge',
];

export const MEAL_COUNT_ID = 'N07.meal_count';
export const TRAINING_TIMING_ID = 'N07.training_timing';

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

export function formatWesternNumber(value: number): string {
  return new Intl.NumberFormat('en-US', {
    useGrouping: false,
    maximumFractionDigits: 6,
  }).format(value);
}

export function nextUniqueChoiceValue(
  existing: readonly string[] | undefined,
): string {
  const set = new Set(existing ?? []);
  let n = 1;
  while (set.has(`option-${n}`)) n += 1;
  return `option-${n}`;
}

function mapApplicability(
  rule: ApplicabilityRule,
  mapCondition: (
    condition: ApplicabilityCondition,
  ) => ApplicabilityCondition | null,
): ApplicabilityRule | undefined {
  const conditions = rule.conditions.flatMap((condition) => {
    const mapped = mapCondition(condition);
    return mapped === null ? [] : [mapped];
  });
  const groups = (rule.groups ?? []).flatMap((group) => {
    const mapped = mapApplicability(group, mapCondition);
    return mapped === undefined ? [] : [mapped];
  });
  if (conditions.length === 0 && groups.length === 0) return undefined;
  return {
    ...rule,
    conditions,
    ...(groups.length === 0 ? { groups: undefined } : { groups }),
  };
}

export function compatibleOperators(
  type: FormAnswerType,
): readonly ('equals' | 'notEquals' | 'contains' | 'isAnswered')[] {
  if (isNonAnswerable(type)) return [];
  if (type === 'multiChoice') return ['isAnswered', 'contains'];
  return ['isAnswered', 'equals', 'notEquals'];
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

export function questionPositionMap(
  form: Pick<StaffFormDraft, 'sections' | 'questions'>,
): Map<string, number> {
  return new Map(
    orderedQuestions(form).map((question, index) => [question.id, index]),
  );
}

export function eligibleConditionSources(
  form: StaffFormDraft,
  questionId: string,
): StaffFormQuestion[] {
  const ordered = orderedQuestions(form);
  const targetIndex = ordered.findIndex((item) => item.id === questionId);
  if (targetIndex <= 0) return [];
  return ordered.filter(
    (candidate, index) =>
      index < targetIndex &&
      candidate.id !== questionId &&
      !isNonAnswerable(candidate.type) &&
      !wouldCreateConditionCycle(form, questionId, candidate.id),
  );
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

export function findConditionCycles(form: StaffFormDraft): string[] {
  const cyclic: string[] = [];
  for (const q of form.questions) {
    const deps = [
      ...flattenApplicability(q.when).map((condition) => condition.questionId),
      ...(q.derivedOptions?.sourceQuestionId
        ? [q.derivedOptions.sourceQuestionId]
        : []),
    ];
    if (deps.some((dep) => wouldCreateConditionCycle(form, q.id, dep))) {
      cyclic.push(q.id);
    }
  }
  return cyclic;
}

export function dependentQuestionsFor(
  form: StaffFormDraft,
  removedIds: ReadonlySet<string>,
): StaffFormQuestion[] {
  return form.questions.filter((q) => {
    if (removedIds.has(q.id)) return false;
    const hasCond = flattenApplicability(q.when).some((condition) =>
      removedIds.has(condition.questionId),
    );
    const hasDerived =
      q.derivedOptions?.sourceQuestionId !== undefined &&
      removedIds.has(q.derivedOptions.sourceQuestionId);
    return Boolean(hasCond || hasDerived);
  });
}

export type QuestionIdValidation =
  | { ok: true; id: string }
  | { ok: false; reason: 'blank' | 'format' | 'duplicate' | 'reserved' };

export function validateQuestionId(
  form: StaffFormDraft,
  currentId: string,
  candidateRaw: string,
): QuestionIdValidation {
  const id = candidateRaw.trim();
  if (!id) return { ok: false, reason: 'blank' };
  if (id.length > 80 || !/^[A-Za-z0-9._-]+$/.test(id)) {
    return { ok: false, reason: 'format' };
  }
  if (id === currentId) return { ok: true, id };
  if (form.questions.some((q) => q.id === id)) {
    return { ok: false, reason: 'duplicate' };
  }
  const current = form.questions.find((q) => q.id === currentId);
  if (
    current &&
    (current.type === 'mealCount' || current.type === 'derivedChoice')
  ) {
    return { ok: false, reason: 'reserved' };
  }
  if (id === MEAL_COUNT_ID || id === TRAINING_TIMING_ID) {
    return { ok: false, reason: 'reserved' };
  }
  return { ok: true, id };
}

export function isNonAnswerable(type: FormAnswerType): boolean {
  return NON_ANSWERABLE.includes(type);
}

export function hasChoices(type: FormAnswerType): boolean {
  return (
    type === 'singleChoice' ||
    type === 'multiChoice' ||
    type === 'imageChoice' ||
    type === 'mealCount' ||
    type === 'derivedChoice'
  );
}

export function typeCharLimit(type: FormAnswerType): number | undefined {
  if (type === 'shortText') return 150;
  if (type === 'longText') return 1_000;
  return undefined;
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

export function canAddQuestionTo(
  questions: readonly FormQuestion[],
  sectionId: string,
): boolean {
  return (
    questions.length < APPROVED_FORM_BOUNDS.maxQuestionsPerForm &&
    questions.filter((question) => question.sectionId === sectionId).length <
      APPROVED_FORM_BOUNDS.maxQuestionsPerSection
  );
}

/** Reconfigures a question for another answer type, dropping settings that no longer apply. */
export function configureAnswerType(
  question: StaffFormQuestion,
  type: FormAnswerType,
): StaffFormQuestion {
  const base: StaffFormQuestion = {
    ...question,
    type,
    required: isNonAnswerable(type) ? false : question.required,
    choices: undefined,
    optionLabels: undefined,
    optionDescriptions: undefined,
    validation: undefined,
    unit: undefined,
    labels: undefined,
    feedbackBands: undefined,
    assetReferences: undefined,
    displayText: undefined,
    profileField: undefined,
    dateOfBirthField: undefined,
    derivedOptions: undefined,
    purpose: undefined,
    charLimit: undefined,
  };
  if (hasChoices(type)) {
    return {
      ...base,
      choices: ['option-1', 'option-2'],
      optionLabels: [EMPTY_COPY(), EMPTY_COPY()],
      ...(type === 'imageChoice' ? { assetReferences: ['', ''] } : {}),
      ...(type === 'derivedChoice'
        ? { derivedOptions: { sourceQuestionId: '', fixedChoices: [] } }
        : {}),
    };
  }
  if (type === 'slider') {
    return {
      ...base,
      validation: { min: 0, max: 10, step: 1 },
      labels: { minimum: '', middle: '', maximum: '' },
      feedbackBands: [{ min: 0, max: 10, text: '' }],
    };
  }
  if (type === 'number') return { ...base, validation: { step: 1 } };
  if (type === 'displayOnly') {
    return { ...base, privacy: 'health', displayText: EMPTY_COPY() };
  }
  if (type === 'profileText') return { ...base, profileField: 'fullName' };
  if (type === 'computedAge') {
    return { ...base, dateOfBirthField: 'dateOfBirth' };
  }
  return { ...base, charLimit: typeCharLimit(type) };
}

export function newQuestion(
  sectionId: string,
  questions: readonly StaffFormQuestion[],
  preset: QuestionPreset,
): StaffFormQuestion {
  const id =
    preset === 'sex'
      ? uniqueId('sex', questions)
      : preset === 'healthNotice'
        ? uniqueId('health-notice', questions)
        : preset === 'mealCount'
          ? uniqueId(MEAL_COUNT_ID, questions)
          : preset === 'derivedChoice'
            ? uniqueId(TRAINING_TIMING_ID, questions)
            : preset === 'imageChoice'
              ? uniqueId('N12.body_fat', questions)
              : uniqueId(`question-${questions.length + 1}`, questions);
  const type: FormAnswerType =
    preset === 'sex'
      ? 'singleChoice'
      : preset === 'healthNotice'
        ? 'displayOnly'
        : preset;
  const question: StaffFormQuestion = {
    id,
    sectionId,
    type,
    required:
      preset === 'sex' || preset === 'mealCount' || preset === 'imageChoice',
    label: EMPTY_COPY(),
  };
  if (preset === 'sex') {
    return {
      ...question,
      choices: ['male', 'female'],
      optionLabels: [EMPTY_COPY(), EMPTY_COPY()],
      privacy: 'personal',
      purpose: 'n12-series',
    };
  }
  if (preset === 'healthNotice') {
    return {
      ...question,
      required: false,
      privacy: 'health',
      displayText: EMPTY_COPY(),
    };
  }
  if (preset === 'mealCount') {
    return {
      ...question,
      choices: ['2', '3', '4', '5'],
      optionLabels: ['2', '3', '4', '5'].map((value) => ({
        en: value,
        ar: value,
      })),
    };
  }
  if (preset === 'derivedChoice') {
    const parentId =
      questions.find((item) => item.type === 'mealCount')?.id ?? MEAL_COUNT_ID;
    return {
      ...question,
      required: false,
      choices: [
        'meal-1',
        'meal-2',
        'meal-3',
        'meal-4',
        'meal-5',
        'before-first',
        'no-fixed-time',
      ],
      optionLabels: [
        EMPTY_COPY(),
        EMPTY_COPY(),
        EMPTY_COPY(),
        EMPTY_COPY(),
        EMPTY_COPY(),
        { en: 'Before the first meal', ar: 'قبل أول وجبة' },
        { en: 'No fixed meal time', ar: 'معنديش ميعاد ثابت' },
      ],
      derivedOptions: {
        sourceQuestionId: parentId,
        fixedChoices: ['before-first', 'no-fixed-time'],
      },
    };
  }
  if (preset === 'imageChoice') {
    return { ...question, choices: [], optionLabels: [], assetReferences: [] };
  }
  if (preset === 'singleChoice' || preset === 'multiChoice') {
    return configureAnswerType(question, preset);
  }
  if (preset === 'slider' || preset === 'number') {
    return configureAnswerType(question, preset);
  }
  if (preset === 'displayOnly') return configureAnswerType(question, preset);
  if (preset === 'profileText' || preset === 'computedAge') {
    return configureAnswerType(question, preset);
  }
  return { ...question, charLimit: typeCharLimit(type) };
}

export type AddResult =
  | { ok: true; form: StaffFormDraft; questionId: string }
  | { ok: false; reason: 'limit' };

/** Inserts a question into a section at an optional position (index within the section). */
export function addQuestion(
  form: StaffFormDraft,
  sectionId: string,
  preset: QuestionPreset,
  position?: number,
): AddResult {
  if (!canAddQuestionTo(form.questions, sectionId)) {
    return { ok: false, reason: 'limit' };
  }
  const created = newQuestion(sectionId, form.questions, preset);
  return {
    ok: true,
    questionId: created.id,
    form: {
      ...form,
      questions: orderedQuestions({
        sections: form.sections,
        questions: insertInSection(form.questions, created, position),
      }),
    },
  };
}

function insertInSection(
  questions: readonly StaffFormQuestion[],
  created: StaffFormQuestion,
  position?: number,
): StaffFormQuestion[] {
  if (position === undefined) return [...questions, created];
  const siblings = questions
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.sectionId === created.sectionId);
  const anchor = siblings[position];
  const next = [...questions];
  if (!anchor) {
    const last = siblings[siblings.length - 1];
    next.splice(last ? last.index + 1 : next.length, 0, created);
    return next;
  }
  next.splice(anchor.index, 0, created);
  return next;
}

export function duplicateQuestion(
  form: StaffFormDraft,
  questionId: string,
): AddResult {
  const index = form.questions.findIndex((item) => item.id === questionId);
  const source = form.questions[index];
  if (!source) return { ok: false, reason: 'limit' };
  if (!canAddQuestionTo(form.questions, source.sectionId)) {
    return { ok: false, reason: 'limit' };
  }
  const id = uniqueId(`${source.id}-copy`, form.questions);
  const copy: StaffFormQuestion = JSON.parse(JSON.stringify(source));
  copy.id = id;
  // Reserved preset ids may exist once: a copied preset becomes a plain typed question.
  if (copy.type === 'mealCount' || copy.type === 'derivedChoice') {
    copy.type = 'singleChoice';
    delete copy.derivedOptions;
  }
  const next = [...form.questions];
  next.splice(index + 1, 0, copy);
  return { ok: true, form: { ...form, questions: next }, questionId: id };
}

export function moveQuestion(
  form: StaffFormDraft,
  questionId: string,
  offset: -1 | 1,
): StaffFormDraft {
  const index = form.questions.findIndex((item) => item.id === questionId);
  const question = form.questions[index];
  if (!question) return form;
  const siblings = form.questions
    .map((item, itemIndex) => ({ item, itemIndex }))
    .filter(({ item }) => item.sectionId === question.sectionId);
  const at = siblings.findIndex(({ itemIndex }) => itemIndex === index);
  const target = siblings[at + offset]?.itemIndex;
  if (target === undefined) return form;
  const questions = [...form.questions];
  [questions[index], questions[target]] = [
    questions[target]!,
    questions[index]!,
  ];
  return { ...form, questions };
}

/**
 * Moves a question to `position` inside `sectionId` (same or another section). Returns the same
 * form object when nothing can move: unknown question, full target section, or dropped on itself.
 */
export function dropQuestion(
  form: StaffFormDraft,
  questionId: string,
  sectionId: string,
  position: number,
): StaffFormDraft {
  const source = form.questions.find((item) => item.id === questionId);
  if (!source) return form;
  const siblings = questionsOf(form, sectionId);
  if (
    source.sectionId !== sectionId &&
    siblings.length >= APPROVED_FORM_BOUNDS.maxQuestionsPerSection
  )
    return form;
  const target = siblings[position];
  if (target?.id === questionId) return form;
  const reordered = form.questions.filter((item) => item.id !== questionId);
  const anchorIndex = target
    ? reordered.findIndex((item) => item.id === target.id)
    : -1;
  const lastIndex = reordered
    .map((item) => item.sectionId)
    .lastIndexOf(sectionId);
  reordered.splice(
    anchorIndex >= 0
      ? anchorIndex
      : lastIndex >= 0
        ? lastIndex + 1
        : reordered.length,
    0,
    { ...source, sectionId },
  );
  return {
    ...form,
    questions: form.sections.flatMap((section) =>
      reordered.filter((item) => item.sectionId === section.id),
    ),
  };
}

/**
 * One step up or down, continuing into the neighbouring section at either end (the keyboard and
 * touch equivalent of dragging across sections).
 */
export function stepQuestion(
  form: StaffFormDraft,
  questionId: string,
  offset: -1 | 1,
): StaffFormDraft {
  const moved = moveQuestion(form, questionId, offset);
  if (moved !== form) return moved;
  const source = form.questions.find((item) => item.id === questionId);
  if (!source) return form;
  const at = form.sections.findIndex((item) => item.id === source.sectionId);
  const next = form.sections[at + offset];
  if (at < 0 || !next) return form;
  return dropQuestion(
    form,
    questionId,
    next.id,
    offset === -1 ? questionsOf(form, next.id).length : 0,
  );
}

export function moveSection(
  form: StaffFormDraft,
  sectionId: string,
  offset: -1 | 1,
): StaffFormDraft {
  const index = form.sections.findIndex((item) => item.id === sectionId);
  const target = index + offset;
  if (index < 0 || target < 0 || target >= form.sections.length) return form;
  const sections = [...form.sections];
  const moved = sections[index]!;
  sections[index] = sections[target]!;
  sections[target] = moved;
  return {
    ...form,
    sections,
    questions: orderedQuestions({ sections, questions: form.questions }),
  };
}

export function addSection(form: StaffFormDraft): {
  form: StaffFormDraft;
  sectionId: string;
} {
  const id = uniqueSectionId(form.sections);
  return {
    sectionId: id,
    form: {
      ...form,
      sections: [...form.sections, { id, title: EMPTY_COPY() }],
    },
  };
}

function cleanRemovedReferences(
  questions: readonly StaffFormQuestion[],
  removedIds: ReadonlySet<string>,
): StaffFormQuestion[] {
  return questions.map((question) => {
    let next = question;
    if (next.when) {
      const cleaned = mapApplicability(next.when, (condition) =>
        removedIds.has(condition.questionId) ? null : condition,
      );
      if (cleaned !== next.when) next = { ...next, when: cleaned };
    }
    if (
      next.derivedOptions?.sourceQuestionId &&
      removedIds.has(next.derivedOptions.sourceQuestionId)
    ) {
      next = {
        ...next,
        derivedOptions: {
          ...next.derivedOptions,
          sourceQuestionId: '',
        },
      };
    }
    return next;
  });
}

export function removeQuestion(
  form: StaffFormDraft,
  questionId: string,
): StaffFormDraft {
  const removed = new Set([questionId]);
  return {
    ...form,
    questions: cleanRemovedReferences(
      form.questions.filter((question) => question.id !== questionId),
      removed,
    ),
  };
}

export function removeSection(
  form: StaffFormDraft,
  sectionId: string,
): StaffFormDraft {
  const removed = new Set(
    form.questions
      .filter((question) => question.sectionId === sectionId)
      .map((question) => question.id),
  );
  return {
    ...form,
    sections: form.sections.filter((section) => section.id !== sectionId),
    questions: cleanRemovedReferences(
      form.questions.filter((question) => question.sectionId !== sectionId),
      removed,
    ),
  };
}

/** Renames a question id, rewriting derived-option sources and condition references. */
export function renameQuestionId(
  form: StaffFormDraft,
  oldId: string,
  nextId: string,
): StaffFormDraft {
  return {
    ...form,
    questions: form.questions.map((item) => ({
      ...item,
      ...(item.id === oldId ? { id: nextId } : {}),
      ...(item.derivedOptions?.sourceQuestionId === oldId
        ? {
            derivedOptions: {
              ...item.derivedOptions,
              sourceQuestionId: nextId,
            },
          }
        : {}),
      ...(item.when
        ? {
            when: mapApplicability(item.when, (condition) =>
              condition.questionId === oldId
                ? { ...condition, questionId: nextId }
                : condition,
            ),
          }
        : {}),
    })),
  };
}

export function patchQuestion(
  form: StaffFormDraft,
  questionId: string,
  update: (question: StaffFormQuestion) => StaffFormQuestion,
): StaffFormDraft {
  return {
    ...form,
    questions: form.questions.map((question) =>
      question.id === questionId ? update(question) : question,
    ),
  };
}

export function clampDeadlineDays(value: number): number | null {
  return Number.isInteger(value) && value >= 1 && value <= 14 ? value : null;
}

export function questionsOf(
  form: StaffFormDraft,
  sectionId: string,
): readonly StaffFormQuestion[] {
  return form.questions.filter((question) => question.sectionId === sectionId);
}

export function titleIsValid(form: StaffFormDraft): boolean {
  return form.title.en.trim().length > 0;
}
