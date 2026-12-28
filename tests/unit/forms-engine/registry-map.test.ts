import { describe, expect, it } from 'vitest';
import master from '../../../lib/forms/master-intake-definition.json';
import { KIND_ORDER, KINDS, kindOf } from '../../../lib/forms/engine/kinds';
import { resolveQuestionPresentation } from '../../../lib/forms/presentation';
import type { StaffFormQuestion } from '../../../lib/forms/staff-contracts';

const questions = master.questions as unknown as StaffFormQuestion[];
const get = (id: string) =>
  resolveQuestionPresentation(questions.find((q) => q.id === id)!);

describe('the approved intake keeps its controls', () => {
  it.each([
    ['B04', 'weightCounter'],
    ['T03', 'countScale'],
    ['N10', 'glassOptions'],
    ['T04', 'timeRuler'],
  ])('%s is drawn by %s', (id, renderer) =>
    expect(get(id).renderer).toBe(renderer),
  );
  it('liked and disliked exercises still take free text', () => {
    expect(get('T07.liked').freeEntry).toBe(true);
    expect(get('T07.disliked').freeEntry).toBe(true);
  });
  it('every intake question belongs to a known way of answering', () => {
    for (const q of questions) expect(KINDS[kindOf(q).id]).toBeDefined();
  });
});

describe('every way of answering', () => {
  it.each(KIND_ORDER.map((id) => [id]))(
    '%s makes a question that is recognised as itself',
    (id) => {
      const q = {
        id: 'x',
        sectionId: 's',
        label: { ar: 'س', en: 'q' },
        required: false,
        ...KINDS[id].shape(),
      } as StaffFormQuestion;
      expect(kindOf(q).id).toBe(id);
      expect(resolveQuestionPresentation(q).renderer).toBe(KINDS[id].renderer);
    },
  );
});
