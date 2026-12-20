import { describe, expect, it } from 'vitest';
import masterDef from '../../lib/forms/master-intake-definition.json';
import {
  answersForBudgetSelection,
  answersForGenderSelection,
  answersForMealCountSelection,
  applicableClientAnswers,
} from '../../lib/forms/client-answer-state';
import {
  deriveMealTimingOptions,
  evaluateProgression,
} from '../../lib/forms/progression';
import { resolveQuestionPresentation } from '../../lib/forms/presentation';
import {
  encodeCatalogTag,
  formatTagEntryLabel,
  hasTagConflict,
  parseTagEntry,
} from '../../lib/forms/tag-entries';
import {
  isAnswered,
  validateAnswerSet,
  validateFormDefinition,
  type FormQuestion,
} from '../../lib/forms/validation';

const questions = masterDef.questions.map((q) => {
  const { label, ...rest } = q;
  void label;
  return rest;
}) as unknown as FormQuestion[];

describe('Master Intake v3 schema & approved rules', () => {
  it('validates cleanly with zero issues and matches the 35-question structure', () => {
    expect(validateFormDefinition(questions)).toEqual([]);
    expect(questions).toHaveLength(35);
    expect(questions.some((q) => q.id === 'N01')).toBe(false);
    expect(questions.some((q) => q.id === 'T08.system')).toBe(false);

    const training = questions.filter((q) => q.sectionId === 'training');
    expect(training[0]?.id).toBe('T02');

    const nutrition = questions.filter((q) => q.sectionId === 'nutrition');
    expect(nutrition[0]?.id).toBe('T01');
    expect(nutrition.at(-1)?.id).toBe('N12');

    const t08 = questions.find((q) => q.id === 'T08');
    expect(t08?.required).toBe(false);
    expect(t08?.choices).toHaveLength(15);
    expect(t08?.optionDescriptions).toHaveLength(15);
  });

  it('treats paired questions as single visible steps', () => {
    const result = evaluateProgression({ questions, answers: {} });
    expect(result.errors).toEqual([]);
    expect(result.stepQuestionIds).toContain('T07.liked');
    expect(result.stepQuestionIds).not.toContain('T07.disliked');
    expect(result.stepQuestionIds).toContain('N09.liked');
    expect(result.stepQuestionIds).not.toContain('N09.disliked');
    expect(result.stepQuestionIds).toContain('N08');
    expect(result.stepQuestionIds).not.toContain('N08.foods');
  });

  it('evaluates Yes/No branches mutually exclusively and drops hidden values', () => {
    const yesFlow = evaluateProgression({
      questions,
      answers: { B03: true, T02: true, T05: true, N04: true, N05: true },
    });
    expect(yesFlow.applicableQuestionIds).toContain('B03.details');
    expect(yesFlow.applicableQuestionIds).toContain('T02.details');
    expect(yesFlow.applicableQuestionIds).toContain('T05.sport');
    expect(yesFlow.applicableQuestionIds).toContain('N04.details');
    expect(yesFlow.applicableQuestionIds).toContain('N05.medications');
    expect(yesFlow.applicableQuestionIds).not.toContain(
      'N05.supplement_suggestion',
    );

    const noFlow = evaluateProgression({
      questions,
      answers: { B03: false, T02: false, T05: false, N04: false, N05: false },
    });
    expect(noFlow.applicableQuestionIds).not.toContain('B03.details');
    expect(noFlow.applicableQuestionIds).not.toContain('N05.medications');
    expect(noFlow.applicableQuestionIds).toContain('N05.supplement_suggestion');

    const cleaned = applicableClientAnswers(questions, {
      N05: false,
      'N05.medications': 'Should be dropped',
    });
    expect(cleaned['N05.medications']).toBeUndefined();
    expect(cleaned.N05).toBe(false);
  });

  it('treats false and 0 as valid answered values', () => {
    expect(isAnswered(false)).toBe(true);
    expect(isAnswered(0)).toBe(true);
    const issues = validateAnswerSet(questions, {
      B03: false,
      N11: 0,
    });
    expect(issues).toEqual([]);
  });

  it('derives N07 timing options and cleans invalid derived/budget/gender values', () => {
    expect(deriveMealTimingOptions('4')).toEqual([
      'before-first',
      'meal-1',
      'meal-2',
      'meal-3',
      'meal-4',
      'no-fixed-time',
    ]);
    expect(
      answersForMealCountSelection(
        { 'N07.meal_count': '2', 'N07.training_timing': 'meal-5' },
        '2',
      )['N07.training_timing'],
    ).toBeUndefined();
    expect(
      answersForBudgetSelection(
        { N08: 'medium', 'N08.foods': ['low:eggs', 'medium:chicken'] },
        'medium',
      )['N08.foods'],
    ).toEqual(['medium:chicken']);
    expect(
      answersForGenderSelection({ B06: 'female', N12: 'male-12' }, 'female')
        .N12,
    ).toBeUndefined();
  });

  it('accepts custom and catalog-referenced tagInput entries and prevents conflicts', () => {
    const encoded = encodeCatalogTag(
      '165d43d6-6f2c-4329-8085-95f9ac70da59',
      'Bench Press',
    );
    expect(formatTagEntryLabel(encoded)).toBe('Bench Press');
    expect(parseTagEntry(encoded).id).toBe(
      '165d43d6-6f2c-4329-8085-95f9ac70da59',
    );
    expect(hasTagConflict(encoded, ['bench press'])).toBe(true);
    expect(
      validateAnswerSet(questions, {
        'T07.liked': [encoded, 'Weighted Dips'],
        'N09.liked': ['Rice'],
      }),
    ).toEqual([]);
  });

  it('resolves Studio defaults and preserves legacy renderer compatibility', () => {
    expect(
      resolveQuestionPresentation({
        id: 'custom_bool',
        type: 'boolean',
      }).renderer,
    ).toBe('statusPicker');
    expect(
      resolveQuestionPresentation({
        id: 'custom_choice',
        type: 'singleChoice',
        presentation: { renderer: 'segmented' },
      }).renderer,
    ).toBe('segmented');
    expect(
      resolveQuestionPresentation({
        id: 'T04',
        type: 'singleChoice',
      }).renderer,
    ).toBe('chips');
    expect(
      resolveQuestionPresentation({
        id: 'T04',
        type: 'number',
      }).renderer,
    ).toBe('timeRuler');
  });
});
