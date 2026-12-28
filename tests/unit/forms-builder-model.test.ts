import { describe, expect, it } from 'vitest';
import {
  blankDraft,
  nextUniqueChoiceValue,
  questionsOf,
  uniqueId,
  uniqueSectionId,
} from '../../lib/forms/builder-model';

// Conditions and their order: forms-dependency-validation.test.ts. Everything the studio does to a form: forms-engine/.
describe('what every form is made of', () => {
  it('starts empty, as a draft with three days to answer', () => {
    expect(blankDraft('f1')).toMatchObject({
      id: 'f1',
      sections: [],
      questions: [],
      deadlineDays: 3,
      status: 'draft',
    });
  });

  it('never gives two choices the same stored value', () => {
    expect(nextUniqueChoiceValue(['option-1', 'option-3'])).not.toMatch(
      /^option-[13]$/,
    );
  });

  it('never gives two questions or two sections the same id', () => {
    const questions: { id: string }[] = [];
    for (let i = 0; i < 5; i++)
      questions.push({ id: uniqueId('q', questions) });
    expect(new Set(questions.map((q) => q.id)).size).toBe(5);
    const sections: { id: string }[] = [];
    for (let i = 0; i < 5; i++)
      sections.push({ id: uniqueSectionId(sections) });
    expect(new Set(sections.map((s) => s.id)).size).toBe(5);
  });

  it('finds the questions of one section, in their order', () => {
    const question = (id: string, sectionId: string) => ({
      id,
      sectionId,
      type: 'shortText' as const,
      required: false,
      label: { en: id, ar: id },
    });
    const form = {
      ...blankDraft('f'),
      questions: [
        question('a', 's1'),
        question('b', 's2'),
        question('c', 's1'),
      ],
    };
    expect(questionsOf(form, 's1').map((q) => q.id)).toEqual(['a', 'c']);
  });
});
