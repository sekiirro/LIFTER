import { describe, expect, it } from 'vitest';
import {
  addQuestion,
  addSection,
  blankDraft,
  clampDeadlineDays,
  compatibleOperators,
  configureAnswerType,
  dependentQuestionsFor,
  duplicateQuestion,
  findConditionCycles,
  formatWesternNumber,
  moveQuestion,
  newQuestion,
  nextUniqueChoiceValue,
  removeQuestion,
  removeSection,
  renameQuestionId,
  titleIsValid,
  validateQuestionId,
  wouldCreateConditionCycle,
} from '../../lib/forms/builder-model';

function withSection() {
  return addSection(blankDraft('f1'));
}

describe('P11W builder model (spec 015 FR-004/007/034/036)', () => {
  it('requires a non-blank English title and a 1..14 integer deadline', () => {
    expect(titleIsValid(blankDraft('x'))).toBe(false);
    expect(
      titleIsValid({ ...blankDraft('x'), title: { en: ' A ', ar: '' } }),
    ).toBe(true);
    expect([0, 1, 14, 15, 2.5].map(clampDeadlineDays)).toEqual([
      null,
      1,
      14,
      null,
      null,
    ]);
  });

  it('enforces 20 questions per section and 60 per form', () => {
    const first = withSection();
    let form = first.form;
    const sectionId = first.sectionId;
    for (let i = 0; i < 20; i += 1) {
      const r = addQuestion(form, sectionId, 'shortText');
      expect(r.ok).toBe(true);
      if (r.ok) form = r.form;
    }
    expect(addQuestion(form, sectionId, 'shortText')).toEqual({
      ok: false,
      reason: 'limit',
    });
    for (let s = 0; s < 2; s += 1) {
      const next = addSection(form);
      form = next.form;
      for (let i = 0; i < 20; i += 1) {
        const r = addQuestion(form, next.sectionId, 'shortText');
        if (r.ok) form = r.form;
      }
    }
    const extra = addSection(form);
    expect(addQuestion(extra.form, extra.sectionId, 'longText').ok).toBe(false);
  });

  it('inserts above/below inside the same section only and moves within it', () => {
    const first = withSection();
    let form = first.form;
    const sectionId = first.sectionId;
    const second = addSection(form);
    form = second.form;
    for (const [sec, preset] of [
      [sectionId, 'shortText'],
      [second.sectionId, 'number'],
      [sectionId, 'longText'],
    ] as const) {
      const r = addQuestion(form, sec, preset);
      if (r.ok) form = r.form;
    }
    const inFirst = form.questions.filter((q) => q.sectionId === sectionId);
    const above = addQuestion(form, sectionId, 'boolean', 0);
    expect(above.ok && above.form.questions[0]?.type).toBe('boolean');
    const moved = moveQuestion(form, inFirst[1]!.id, -1);
    expect(
      moved.questions.filter((q) => q.sectionId === sectionId)[0]!.id,
    ).toBe(inFirst[1]!.id);
    expect(moveQuestion(form, inFirst[0]!.id, -1)).toBe(form);
  });

  it('turns a question into another type, dropping settings that no longer apply', () => {
    const q = newQuestion('s', [], 'singleChoice');
    expect(q.choices).toEqual(['option-1', 'option-2']);
    const slider = configureAnswerType(q, 'slider');
    expect(slider.choices).toBeUndefined();
    expect(slider.validation).toEqual({ min: 0, max: 10, step: 1 });
    const display = configureAnswerType(
      { ...slider, required: true },
      'displayOnly',
    );
    expect(display.required).toBe(false);
    expect(display.displayText).toEqual({ en: '', ar: '' });
    expect(configureAnswerType(q, 'shortText').charLimit).toBe(150);
    expect(configureAnswerType(q, 'longText').charLimit).toBe(1000);
  });

  it('keeps preset ids reserved and unique', () => {
    const a = newQuestion('s', [], 'mealCount');
    expect(a.id).toBe('N07.meal_count');
    const b = newQuestion('s', [a], 'derivedChoice');
    expect(b.derivedOptions?.sourceQuestionId).toBe('N07.meal_count');
    expect(newQuestion('s', [a], 'mealCount').id).toBe('N07.meal_count-2');
  });

  it('rewrites condition and derived-option references when an id is renamed', () => {
    const first = withSection();
    let form = first.form;
    const sectionId = first.sectionId;
    for (const preset of ['mealCount', 'derivedChoice', 'shortText'] as const) {
      const r = addQuestion(form, sectionId, preset);
      if (r.ok) form = r.form;
    }
    form = {
      ...form,
      questions: form.questions.map((q) =>
        q.type === 'shortText'
          ? {
              ...q,
              when: {
                mode: 'all' as const,
                conditions: [
                  {
                    questionId: 'N07.meal_count',
                    operator: 'isAnswered' as const,
                  },
                ],
              },
            }
          : q,
      ),
    };
    const renamed = renameQuestionId(form, 'N07.meal_count', 'meals');
    expect(renamed.questions.some((q) => q.id === 'meals')).toBe(true);
    expect(
      renamed.questions.find((q) => q.derivedOptions)?.derivedOptions
        ?.sourceQuestionId,
    ).toBe('meals');
    expect(
      renamed.questions.find((q) => q.when)?.when?.conditions[0]?.questionId,
    ).toBe('meals');
  });

  it('duplicates with a unique id and removes a section with its questions', () => {
    const first = withSection();
    let form = first.form;
    const sectionId = first.sectionId;
    const r = addQuestion(form, sectionId, 'shortText');
    if (r.ok) form = r.form;
    const dup = duplicateQuestion(form, form.questions[0]!.id);
    expect(dup.ok && dup.form.questions.map((q) => q.id)).toEqual([
      'question-1',
      'question-1-copy',
    ]);
    expect(removeSection(form, sectionId).questions).toHaveLength(0);
  });

  it('converts duplicated reserved presets to plain singleChoice without derivedOptions (SOL-07)', () => {
    const first = withSection();
    let form = first.form;
    const added = addQuestion(form, first.sectionId, 'derivedChoice');
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    form = added.form;
    const dup = duplicateQuestion(form, added.questionId);
    expect(dup.ok).toBe(true);
    if (!dup.ok) return;
    const copy = dup.form.questions.find((q) => q.id === dup.questionId);
    expect(copy?.type).toBe('singleChoice');
    expect(copy?.derivedOptions).toBeUndefined();
  });

  it('validates question IDs, compatible operators, cycles, dependencies and unique choice values (SOL-04/07/12/18)', () => {
    const first = withSection();
    let form = first.form;
    const a = addQuestion(form, first.sectionId, 'shortText');
    if (a.ok) form = a.form;
    const b = addQuestion(form, first.sectionId, 'multiChoice');
    if (b.ok) form = b.form;
    const idA = form.questions[0]!.id;
    const idB = form.questions[1]!.id;

    expect(validateQuestionId(form, idA, '   ')).toEqual({
      ok: false,
      reason: 'blank',
    });
    expect(validateQuestionId(form, idA, 'bad id!')).toEqual({
      ok: false,
      reason: 'format',
    });
    expect(validateQuestionId(form, idA, idB)).toEqual({
      ok: false,
      reason: 'duplicate',
    });
    expect(validateQuestionId(form, idA, 'N07.meal_count')).toEqual({
      ok: false,
      reason: 'reserved',
    });
    expect(validateQuestionId(form, idA, 'custom_id.1')).toEqual({
      ok: true,
      id: 'custom_id.1',
    });

    expect(compatibleOperators('displayOnly')).toEqual([]);
    expect(compatibleOperators('multiChoice')).toEqual([
      'isAnswered',
      'contains',
    ]);
    expect(compatibleOperators('shortText')).toEqual([
      'isAnswered',
      'equals',
      'notEquals',
    ]);

    const withCond = {
      ...form,
      questions: form.questions.map((q) =>
        q.id === idB
          ? {
              ...q,
              when: {
                mode: 'all' as const,
                conditions: [
                  { questionId: idA, operator: 'isAnswered' as const },
                ],
              },
            }
          : q,
      ),
    };
    expect(wouldCreateConditionCycle(withCond, idA, idB)).toBe(true);
    expect(findConditionCycles(withCond)).toEqual([]);
    expect(
      dependentQuestionsFor(withCond, new Set([idA])).map((q) => q.id),
    ).toEqual([idB]);
    const cleaned = removeQuestion(withCond, idA);
    expect(cleaned.questions.find((q) => q.id === idB)?.when).toBeUndefined();

    expect(nextUniqueChoiceValue(['option-1', 'option-3'])).toBe('option-2');
    expect(formatWesternNumber(29)).toBe('29');
  });
});
