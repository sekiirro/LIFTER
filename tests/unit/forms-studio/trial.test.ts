import { describe, expect, it } from 'vitest';
import { trialOf } from '../../../lib/forms-studio/check';
import type { StaffFormDraft } from '../../../lib/forms/staff-contracts';

const draft = (questions: StaffFormDraft['questions']): StaffFormDraft => ({
  title: { ar: 'متابعة', en: 'Check-in' },
  sections: [{ id: 's', title: { ar: 'عام', en: 'General' } }],
  questions,
});
const words = (id: string) =>
  ({
    id,
    sectionId: 's',
    type: 'shortText',
    required: false,
    charLimit: 150,
    label: { ar: 'سؤال', en: 'Question' },
  }) as StaffFormDraft['questions'][number];
const choice = (id: string, choices: string[]) =>
  ({
    id,
    sectionId: 's',
    type: 'singleChoice',
    required: false,
    choices,
    optionLabels: choices.map((c) => ({ ar: c, en: c })),
    label: { ar: 'اختيار', en: 'Choice' },
  }) as StaffFormDraft['questions'][number];

describe('the part of a draft a client could answer today', () => {
  it('is the draft itself when every question is finished', () => {
    const form = draft([words('a'), choice('b', ['x', 'y'])]);
    expect(trialOf(form)).toEqual({ form, left: 0 });
  });

  it('leaves out the question that is still being written, and what depends on it', () => {
    const unfinished = choice('b', []);
    const after = {
      ...words('c'),
      when: {
        mode: 'all',
        conditions: [{ questionId: 'b', operator: 'equals', value: 'x' }],
      },
    } as StaffFormDraft['questions'][number];
    const trial = trialOf(draft([words('a'), unfinished, after]));
    expect(trial.form.questions.map((q) => q.id)).toEqual(['a']);
    expect(trial.left).toBe(2);
  });

  it('reads the questions section by section, as a client meets them', () => {
    const first = {
      ...words('early'),
      when: {
        mode: 'all',
        conditions: [{ questionId: 'late', operator: 'equals', value: 'x' }],
      },
    } as StaffFormDraft['questions'][number];
    const late = { ...choice('late', ['x', 'y']), sectionId: 't' };
    const form = {
      ...draft([late, first]),
      sections: [
        { id: 's', title: { ar: 'أول', en: 'First' } },
        { id: 't', title: { ar: 'تاني', en: 'Second' } },
      ],
    };
    // It depends on an answer that comes after it: the client's page would refuse the form.
    expect(trialOf(form).form.questions.map((q) => q.id)).toEqual(['late']);
  });

  it('ends when nothing is finished', () => {
    expect(trialOf(draft([choice('b', [])])).form.questions).toEqual([]);
  });
});
