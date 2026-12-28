import { describe, expect, it } from 'vitest';
import { fromReady, READY_BY_ID } from '../../../lib/forms/engine/ready';
import {
  duplicateMany,
  earlierSources,
  freshIdentities,
  insertQuestions,
  moveTo,
  nest,
  nudge,
  placeForm,
  readClauses,
  removeMany,
  ruleFor,
  settleFollowUps,
  triggerText,
  unnest,
  withFollowUps,
  writeClauses,
} from '../../../lib/forms/engine/tree';
import { validateFormDefinition } from '../../../lib/forms/validation';
import { findInvalidDependencies } from '../../../lib/forms/builder-model';
import type {
  StaffFormDraft,
  StaffFormQuestion,
} from '../../../lib/forms/staff-contracts';

const q = (
  id: string,
  s: string,
  ready: string,
  when?: StaffFormQuestion['when'],
) => ({
  ...fromReady(READY_BY_ID.get(ready)!, s, id),
  ...(when ? { when } : {}),
});
const yes = (id: string) => ({
  mode: 'all' as const,
  conditions: [{ questionId: id, operator: 'equals' as const, value: true }],
});
const form: StaffFormDraft = {
  id: 'f',
  title: { en: 'F', ar: 'ف' },
  deadlineDays: 3,
  status: 'draft',
  revision: 1,
  sections: [
    { id: 'a', title: { en: 'A', ar: 'أ' } },
    { id: 'b', title: { en: 'B', ar: 'ب' } },
  ],
  questions: [
    q('w', 'a', 'bodyWeight'),
    q('pain', 'a', 'pain'),
    q('where', 'a', 'energy', yes('pain')),
    q('low', 'a', 'askCoach', {
      mode: 'any',
      conditions: [0, 1, 2].map((value) => ({
        questionId: 'where',
        operator: 'equals' as const,
        value,
      })),
    }),
    q('sleep', 'a', 'sleepHours'),
    q('mood', 'b', 'mood'),
    q('note', 'b', 'askCoach', yes('pain')),
  ],
};
const ids = (f: StaffFormDraft) => f.questions.map((x) => x.id).join(' ');
const get = (r: ReturnType<typeof moveTo> | null) => {
  if (!r?.ok) throw new Error(JSON.stringify(r));
  return r.form;
};

describe('placement', () => {
  it('reads nesting out of the stored rules', () => {
    const [a, b] = placeForm(form);
    expect(a!.items.map((i) => [i.question.id, i.depth, i.parentId])).toEqual([
      ['w', 0, null],
      ['pain', 0, null],
      ['where', 1, 'pain'],
      ['low', 2, 'where'],
      ['sleep', 0, null],
    ]);
    expect(a!.items[1]!.descendants).toEqual(['where', 'low']);
    // Same condition but in another section: a sentence, not a place.
    expect(b!.items[1]).toMatchObject({ depth: 0, custom: true });
  });
  it('says conditions the way a coach would', () => {
    const [a] = placeForm(form);
    expect(triggerText(form.questions[1]!, a!.items[2]!.trigger!, 'ar')).toBe(
      'لو نعم',
    );
    expect(triggerText(form.questions[2]!, a!.items[3]!.trigger!, 'en')).toBe(
      'if 0 to 2',
    );
  });
  it('moves a question with everything inside it', () => {
    expect(withFollowUps(form, ['pain'])).toEqual(['pain', 'where', 'low']);
    const next = get(
      moveTo(form, ['pain'], { sectionId: 'a', beforeId: 'w', parentId: null }),
    );
    expect(ids(next)).toBe('pain where low w sleep mood note');
    expect(findInvalidDependencies(next)).toEqual([]);
  });
  it('refuses a move that would ask before the answer exists, and names both questions', () => {
    const r = moveTo(form, ['pain'], {
      sectionId: 'b',
      beforeId: null,
      parentId: null,
    });
    expect(r).toEqual({
      ok: false,
      refusal: {
        reason: 'needs-earlier',
        questionId: 'note',
        sourceId: 'pain',
      },
    });
    expect(
      moveTo(form, ['pain'], {
        sectionId: 'a',
        beforeId: 'low',
        parentId: null,
      }),
    ).toMatchObject({ ok: false, refusal: { reason: 'inside-itself' } });
  });
  it('dropping inside an answer writes the rule; taking it out clears it', () => {
    const into = get(
      moveTo(form, ['sleep'], {
        sectionId: 'a',
        beforeId: null,
        parentId: 'pain',
      }),
    );
    expect(into.questions.find((x) => x.id === 'sleep')!.when).toEqual(
      yes('pain'),
    );
    const out = get(unnest(into, 'sleep'));
    expect(out.questions.find((x) => x.id === 'sleep')!.when).toBeUndefined();
  });
  it('Tab nests under the question above, Shift+Tab leaves the family', () => {
    const nested = get(nest(form, 'sleep'));
    expect(placeForm(nested)[0]!.items.at(-1)).toMatchObject({
      depth: 1,
      parentId: 'pain',
    });
    const out = get(unnest(form, 'where'));
    expect(ids(out)).toBe('w pain where low sleep mood note');
    expect(placeForm(out)[0]!.items.map((i) => i.depth)).toEqual([
      0, 0, 0, 1, 0,
    ]);
    expect(nest(form, 'w')).toBeNull();
  });
  it('steps past whole families and into the next section', () => {
    expect(ids(get(nudge(form, ['w'], 1)))).toBe(
      'pain where low w sleep mood note',
    );
    expect(ids(get(nudge(form, ['sleep'], -1)))).toBe(
      'w sleep pain where low mood note',
    );
    const over = get(nudge(form, ['sleep'], 1));
    expect(over.questions.find((x) => x.id === 'sleep')!.sectionId).toBe('b');
    expect(ids(over)).toBe('w pain where low sleep mood note');
  });
  it('duplicates a family with its own links and unique ids', () => {
    const r = duplicateMany(form, ['pain'])!;
    expect(r.ids).toEqual(['pain-2', 'where-2', 'low-2']);
    expect(r.form.questions.find((x) => x.id === 'where-2')!.when).toEqual(
      yes('pain-2'),
    );
    expect(findInvalidDependencies(r.form)).toEqual([]);
  });
  it('removes a family and loosens rules elsewhere', () => {
    const r = removeMany(form, ['pain']);
    expect(r.removed).toEqual(['pain', 'where', 'low']);
    expect(r.loosened).toEqual(['note']);
    expect(findInvalidDependencies(r.form)).toEqual([]);
  });
  it('inserting inside a rating opens on its low end', () => {
    const r = insertQuestions(form, [q('x', 'b', 'askCoach')], {
      sectionId: 'b',
      beforeId: 'note',
      parentId: 'mood',
    })!;
    expect(r.form.questions.find((x) => x.id === 'x')!.when).toEqual(
      ruleFor(form.questions[5]!, { type: 'values', values: [0, 1, 2, 3, 4] }),
    );
  });
});

describe('follow-ups after the source changes', () => {
  const base = (over: object) =>
    ({
      id: 'f',
      title: { ar: '', en: '' },
      revision: 1,
      sections: [{ id: 's', title: { ar: '', en: '' } }],
      questions: [
        {
          id: 'a',
          sectionId: 's',
          label: { ar: 'أ', en: 'a' },
          required: false,
          type: 'boolean',
          ...over,
        },
        {
          id: 'b',
          sectionId: 's',
          label: { ar: 'ب', en: 'b' },
          required: false,
          type: 'shortText',
          when: {
            mode: 'all',
            conditions: [{ questionId: 'a', operator: 'equals', value: true }],
          },
        },
      ],
    }) as unknown as StaffFormDraft;
  it('a rule that still fits is left alone', () => {
    const form = base({});
    expect(settleFollowUps(form, 'a')).toEqual({ form, changed: [] });
  });
  it('yes/no turned into a rating opens on the low end of the rating', () => {
    const r = settleFollowUps(
      base({ type: 'slider', validation: { min: 0, max: 10, step: 1 } }),
      'a',
    );
    expect(r.changed).toEqual(['b']);
    expect(
      r.form.questions[1]!.when!.conditions.every(
        (c) => 'value' in c && typeof c.value === 'number',
      ),
    ).toBe(true);
  });
  it('a removed option leaves the rule, the rest stay', () => {
    const form = base({ type: 'singleChoice', choices: ['x', 'y'] });
    form.questions[1]!.when = {
      mode: 'any',
      conditions: [
        { questionId: 'a', operator: 'equals', value: 'x' },
        { questionId: 'a', operator: 'equals', value: 'gone' },
      ],
    };
    expect(settleFollowUps(form, 'a').form.questions[1]!.when).toEqual({
      mode: 'all',
      conditions: [{ questionId: 'a', operator: 'equals', value: 'x' }],
    });
  });
});

describe('identity over time', () => {
  const scale = (max: number, extra: object = {}) => ({
    ...fromReady(READY_BY_ID.get('energy')!, 'a', 'e'),
    validation: { min: 0, max, step: 1 },
    ...extra,
  });
  const follow = {
    ...q('f1', 'a', 'askCoach'),
    when: {
      mode: 'any' as const,
      conditions: [0, 1, 2, 3, 4, 5].map((value) => ({
        questionId: 'e',
        operator: 'equals' as const,
        value,
      })),
    },
  };
  const make = (e: StaffFormQuestion): StaffFormDraft => ({
    ...form,
    questions: [e, follow],
  });
  it('a follow-up keeps its share of a rating when the scale changes', () => {
    const next = {
      ...scale(10),
      validation: { min: 1, max: 5, step: 1 },
    } as StaffFormQuestion;
    const r = settleFollowUps(make(next), 'e', scale(10) as StaffFormQuestion);
    expect(
      r.form.questions[1]!.when!.conditions.map((c) =>
        'value' in c ? c.value : null,
      ),
    ).toEqual([1, 2, 3]);
    expect(r.changed).toEqual(['f1']);
  });
  it('a published rating with a new scale starts a new history, and its follow-ups follow', () => {
    const r = freshIdentities(
      make(scale(10) as StaffFormQuestion),
      make(scale(5) as StaffFormQuestion),
    );
    expect(r.renamed.get('e')).toBeTruthy();
    expect(
      r.form.questions[1]!.when!.conditions.every(
        (c) => c.questionId === r.renamed.get('e'),
      ),
    ).toBe(true);
  });
  it('new words, a new order or a new place keep the history', () => {
    const e = {
      ...scale(10),
      label: { ar: 'كلام تاني', en: 'Other words' },
      required: true,
    } as StaffFormQuestion;
    const draft = { ...make(e), questions: [follow, e] };
    expect(
      freshIdentities(make(scale(10) as StaffFormQuestion), draft).renamed.size,
    ).toBe(0);
  });
});

describe('several conditions together', () => {
  const yesTo = (id: string) => ({
    sourceId: id,
    trigger: { type: 'values' as const, values: [true] },
  });
  const low = {
    sourceId: 'where',
    trigger: { type: 'values' as const, values: [0, 1, 2] },
  };
  it('"any" stays flat, "all" groups only a question with several answers', () => {
    expect(writeClauses(form, 'any', [yesTo('pain'), low])).toEqual({
      mode: 'any',
      conditions: [
        ...yes('pain').conditions,
        ...[0, 1, 2].map((value) => ({
          questionId: 'where',
          operator: 'equals',
          value,
        })),
      ],
    });
    const all = writeClauses(form, 'all', [yesTo('pain'), low])!;
    expect(all.conditions).toHaveLength(1);
    expect(all.groups).toHaveLength(1);
  });
  it('what is written reads back the same, and the server rules accept it', () => {
    for (const mode of ['all', 'any'] as const) {
      const rule = writeClauses(form, mode, [yesTo('pain'), low])!;
      expect(readClauses(rule)).toEqual({
        mode,
        clauses: [yesTo('pain'), low],
      });
      const next = {
        ...form,
        questions: form.questions.map((x) =>
          x.id === 'note' ? { ...x, when: rule } : x,
        ),
      };
      expect(
        validateFormDefinition(
          next.questions.map(({ label, ...x }) => {
            void label;
            return x;
          }),
        ),
      ).toEqual([]);
    }
  });
  it('taking conditions away ends in one, then in none', () => {
    expect(writeClauses(form, 'all', [yesTo('pain')])).toEqual(yes('pain'));
    expect(writeClauses(form, 'all', [])).toBeUndefined();
  });
  it('only earlier questions are offered, so a loop cannot be made', () => {
    expect(earlierSources(form, 'where').map((x) => x.id)).toEqual([
      'w',
      'pain',
    ]);
    expect(earlierSources(form, 'w')).toEqual([]);
  });
});
