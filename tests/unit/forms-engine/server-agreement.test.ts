import { describe, expect, it } from 'vitest';
import master from '../../../lib/forms/master-intake-definition.json';
import { withKind } from '../../../lib/forms/engine/kinds';
import {
  duplicateMany,
  mayBeOptional,
  mayBeRequired,
  refuseChange,
  removeMany,
  settleFollowUps,
} from '../../../lib/forms/engine/tree';
import type {
  StaffFormDraft,
  StaffFormQuestion,
} from '../../../lib/forms/staff-contracts';
import { freshForm } from '../../../lib/forms-studio/make';

/* Edits that once made a draft the database would not keep. Found by writing thousands of random forms against it. */
const intake = {
  ...freshForm('f'),
  ...(structuredClone(master) as unknown as Partial<StaffFormDraft>),
} as StaffFormDraft;
const get = (f: StaffFormDraft, id: string) =>
  f.questions.find((q) => q.id === id)!;
const swap = (f: StaffFormDraft, q: StaffFormQuestion) =>
  settleFollowUps(
    { ...f, questions: f.questions.map((x) => (x.id === q.id ? q : x)) },
    q.id,
    get(f, q.id),
  ).form;

describe('edits the database agrees with', () => {
  it('a follow-up of a question that became words or a date waits for any answer', () => {
    for (const kind of ['long', 'date', 'tags'] as const) {
      const f = swap(intake, withKind(get(intake, 'T02'), kind));
      expect(get(f, 'T02.details').when!.conditions).toEqual([
        { questionId: 'T02', operator: 'isAnswered' },
      ]);
    }
  });
  it('the same inside a rule with several conditions, leaving the others alone', () => {
    const other = { questionId: 'B03', operator: 'equals', value: true };
    const f: StaffFormDraft = {
      ...intake,
      questions: intake.questions.map((q) =>
        q.id === 'T05'
          ? ({
              ...q,
              when: {
                mode: 'all',
                conditions: [other],
                groups: [
                  {
                    mode: 'any',
                    conditions: [
                      { questionId: 'T02', operator: 'equals', value: true },
                    ],
                  },
                ],
              },
            } as StaffFormQuestion)
          : q,
      ),
    };
    const when = get(swap(f, withKind(get(f, 'T02'), 'long')), 'T05').when!;
    expect(when.conditions).toEqual([other]);
    expect(when.groups![0]!.conditions).toEqual([
      { questionId: 'T02', operator: 'isAnswered' },
    ]);
  });
  it('a copy of an intake question is a plain question', () => {
    for (const [id, type] of [
      ['B06', 'singleChoice'],
      ['N07.meal_count', 'singleChoice'],
    ] as const) {
      const made = duplicateMany(intake, [id])!;
      const copy = get(made.form, made.ids[0]!);
      expect(copy.type).toBe(type);
      expect(copy.purpose).toBeUndefined();
      expect(get(made.form, id)).toEqual(get(intake, id));
    }
    const made = duplicateMany(intake, ['N07.training_timing'])!;
    const copy = get(made.form, made.ids[0]!);
    expect(copy.derivedOptions).toBeUndefined();
    expect(copy.optionLabels![0]!.en).toContain('1');
  });
  it('a question keeps its options when the one they came from is deleted', () => {
    const { form } = removeMany(intake, ['N07.meal_count']);
    const left = form.questions.find((q) => q.id === 'N07.training_timing');
    expect(left?.derivedOptions).toBeUndefined();
    expect(left ? left.type : 'gone').toMatch(/singleChoice|gone/);
  });
  it('refuses what other parts depend on, and says which', () => {
    const sex = get(intake, 'B06');
    expect(refuseChange(intake, sex, withKind(sex, 'yesNo'))).toBe('pictures');
    expect(
      refuseChange(intake, sex, { ...sex, choices: [...sex.choices!, 'x'] }),
    ).toBe('pictures');
    expect(
      refuseChange(intake, sex, { ...sex, label: { ar: 'ن', en: 'g' } }),
    ).toBeNull();
    const meals = get(intake, 'N07.meal_count');
    expect(refuseChange(intake, meals, withKind(meals, 'long'))).toBe('source');
  });
  it('knows what can be required', () => {
    expect(mayBeRequired(get(intake, 'B01'))).toBe(false);
    expect(mayBeRequired(get(intake, 'B02'))).toBe(false);
    expect(mayBeRequired(get(intake, 'B04'))).toBe(true);
    expect(mayBeOptional(get(intake, 'B06'))).toBe(false);
  });
});
