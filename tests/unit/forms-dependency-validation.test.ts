import { describe, expect, it, vi } from 'vitest';
const mockSession = vi.hoisted(() => ({ createSessionClient: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mockSession.createSessionClient,
}));
import {
  findInvalidDependencies,
  orderedQuestions,
} from '../../lib/forms/builder-model';
import { loadClientAssignment } from '../../lib/forms/client-assignment';
import { evaluateProgression } from '../../lib/forms/progression';
import type {
  StaffFormDraft,
  StaffFormQuestion,
} from '../../lib/forms/staff-contracts';
import {
  validateFormDefinition,
  type ApplicabilityRule,
} from '../../lib/forms/validation';
import { issuesOf } from '../../lib/forms-studio/check';

function eqRule(questionId: string, value: string): ApplicabilityRule {
  return {
    mode: 'all',
    conditions: [{ questionId, operator: 'equals', value }],
  };
}

function yesNo(
  id: string,
  sectionId: string,
  extra: Partial<StaffFormQuestion> = {},
): StaffFormQuestion {
  return {
    id,
    type: 'singleChoice',
    sectionId,
    required: false,
    choices: ['Yes', 'No'],
    label: { en: `Question ${id}`, ar: `سؤال ${id}` },
    optionLabels: [
      { en: 'Yes', ar: 'نعم' },
      { en: 'No', ar: 'لا' },
    ],
    ...extra,
  };
}

function multiSectionDraft(over: Partial<StaffFormDraft> = {}): StaffFormDraft {
  return {
    id: 'f-multi',
    title: { en: 'Intake Assessment', ar: 'تقييم القبول' },
    sections: [
      { id: 'sec-1', title: { en: 'Basics', ar: 'الأساسيات' } },
      { id: 'sec-2', title: { en: 'Follow-up', ar: 'المتابعة' } },
    ],
    questions: [
      yesNo('q1', 'sec-1'),
      {
        id: 'note1',
        type: 'displayOnly',
        sectionId: 'sec-1',
        required: false,
        label: { en: 'Read carefully', ar: 'اقرأ بعناية' },
      },
      yesNo('q2', 'sec-1'),
      yesNo('q3', 'sec-2'),
      yesNo('q4', 'sec-2'),
    ],
    deadlineDays: 5,
    status: 'draft',
    revision: 1,
    ...over,
  };
}

describe('forms conditional dependency ordering and validation', () => {
  it('rejects forward same-section, forward cross-section, self-referencing, circular, non-answerable, and derived-forward dependencies', () => {
    const forwardSame = multiSectionDraft({
      questions: [
        yesNo('q1', 'sec-1', { when: eqRule('q2', 'Yes') }),
        yesNo('q2', 'sec-1'),
      ],
    });
    expect(findInvalidDependencies(forwardSame)).toEqual([
      { code: 'condition_order', questionId: 'q1', sourceId: 'q2' },
    ]);
    expect(issuesOf(forwardSame)).not.toEqual([]);
    expect(
      validateFormDefinition(orderedQuestions(forwardSame)).some(
        (i) => i.code === 'forward_condition_dependency',
      ),
    ).toBe(true);

    const forwardCross = multiSectionDraft({
      questions: [
        yesNo('q1', 'sec-1', { when: eqRule('q3', 'Yes') }),
        yesNo('q2', 'sec-1'),
        yesNo('q3', 'sec-2'),
      ],
    });
    expect(findInvalidDependencies(forwardCross)).toEqual([
      { code: 'condition_order', questionId: 'q1', sourceId: 'q3' },
    ]);
    expect(issuesOf(forwardCross)).not.toEqual([]);
    expect(
      validateFormDefinition(orderedQuestions(forwardCross)).some(
        (i) => i.code === 'forward_condition_dependency',
      ),
    ).toBe(true);

    const selfRef = multiSectionDraft({
      questions: [yesNo('q1', 'sec-1', { when: eqRule('q1', 'Yes') })],
    });
    expect(findInvalidDependencies(selfRef)).toEqual([
      { code: 'self_condition', questionId: 'q1', sourceId: 'q1' },
    ]);
    expect(
      validateFormDefinition(orderedQuestions(selfRef)).some(
        (i) => i.code === 'self_referencing_condition',
      ),
    ).toBe(true);
    expect(issuesOf(selfRef)).not.toEqual([]);

    const cyclic = multiSectionDraft({
      questions: [
        yesNo('q1', 'sec-1', { when: eqRule('q2', 'Yes') }),
        yesNo('q2', 'sec-1', { when: eqRule('q1', 'Yes') }),
      ],
    });
    expect(findInvalidDependencies(cyclic).map((d) => d.code)).toEqual([
      'condition_cycle',
      'condition_cycle',
    ]);
    expect(issuesOf(cyclic)).not.toEqual([]);

    const nonAnswerableRef = multiSectionDraft({
      questions: [
        {
          id: 'note1',
          type: 'displayOnly',
          sectionId: 'sec-1',
          required: false,
          label: { en: 'Banner', ar: 'عنوان' },
        },
        yesNo('q2', 'sec-1', {
          when: {
            mode: 'all',
            conditions: [{ questionId: 'note1', operator: 'isAnswered' }],
          },
        }),
      ],
    });
    expect(findInvalidDependencies(nonAnswerableRef)).toEqual([
      { code: 'condition_non_answerable', questionId: 'q2', sourceId: 'note1' },
    ]);
    expect(
      validateFormDefinition(orderedQuestions(nonAnswerableRef)).length,
    ).toBeGreaterThan(0);

    const derivedForward = multiSectionDraft({
      questions: [
        {
          id: 'd1',
          type: 'multiChoice',
          sectionId: 'sec-1',
          required: false,
          choices: ['A', 'B'],
          label: { en: 'Derived', ar: 'مشتق' },
          optionLabels: [
            { en: 'A', ar: 'أ' },
            { en: 'B', ar: 'ب' },
          ],
          derivedOptions: {
            sourceQuestionId: 'q2',
            fixedChoices: [],
            optionSets: { Yes: ['A'], No: ['B'] },
          },
        },
        yesNo('q2', 'sec-1'),
      ],
    });
    expect(findInvalidDependencies(derivedForward)).toEqual([
      { code: 'condition_order', questionId: 'd1', sourceId: 'q2' },
    ]);
    expect(
      validateFormDefinition(orderedQuestions(derivedForward)).some(
        (i) => i.code === 'forward_condition_dependency',
      ),
    ).toBe(true);
  });

  it('accepts a condition on an earlier section, and notices when the sections change places', () => {
    const valid = multiSectionDraft({
      questions: [
        yesNo('q1', 'sec-1'),
        yesNo('q2', 'sec-2', { when: eqRule('q1', 'Yes') }),
      ],
    });
    expect(findInvalidDependencies(valid)).toEqual([]);
    expect(issuesOf(valid)).toEqual([]);

    const swapped = { ...valid, sections: [...valid.sections].reverse() };
    expect(orderedQuestions(swapped).map((q) => q.id)).toEqual(['q2', 'q1']);
    expect(findInvalidDependencies(swapped)).toEqual([
      { code: 'condition_order', questionId: 'q2', sourceId: 'q1' },
    ]);
    expect(issuesOf(swapped)).toEqual([{ code: 'order', questionId: 'q2' }]);
  });

  it('evaluates Studio Preview and Client Portal identically across sectioned forms', async () => {
    // Raw snapshot questions deliberately out of section order vs Studio canonical section order
    const rawQuestions = [
      yesNo('q3', 'sec-2', { when: eqRule('q1', 'Yes') }),
      yesNo('q1', 'sec-1'),
      yesNo('q2', 'sec-1', { when: eqRule('q1', 'No') }),
    ];
    const sections = [
      { id: 'sec-1', title: { en: 'Section 1', ar: 'القسم 1' } },
      { id: 'sec-2', title: { en: 'Section 2', ar: 'القسم 2' } },
    ];
    const draft: StaffFormDraft = {
      id: 'f-parity',
      title: { en: 'Parity', ar: 'التطابق' },
      sections,
      questions: rawQuestions,
      deadlineDays: 7,
      status: 'published',
      revision: 1,
    };

    const previewOrdered = orderedQuestions(draft);
    const previewProg = evaluateProgression({
      questions: previewOrdered,
      answers: { q1: 'Yes' },
    });

    const fakeSupabase = {
      auth: {
        getUser: async () => ({
          data: { user: { id: 'user-1' } },
          error: null,
        }),
      },
      rpc: async (fn: string) => {
        if (fn === 'read_form_assignment_context') {
          return {
            data: {
              workspace_id: 'ws-1',
              relationship_active: true,
              version_snapshot: {
                sections: sections.map((s) => ({ id: s.id, title: s.title })),
                questions: rawQuestions.map((q) => ({
                  ...q,
                  title: q.label,
                  optionLabels: q.optionLabels,
                })),
              },
              signup_profile: null,
            },
            error: null,
          };
        }
        if (fn === 'read_client_form_draft') {
          return {
            data: { status: 'loaded', revision: 1, answers: { q1: 'Yes' } },
            error: null,
          };
        }
        if (fn === 'read_form_answer') {
          return { data: [], error: null };
        }
        return { data: null, error: null };
      },
    };
    mockSession.createSessionClient.mockResolvedValue(fakeSupabase);

    const loaded = await loadClientAssignment(
      '3f8e89d7-7c5b-42b0-976a-7ec70f0d71f8',
    );
    expect(loaded.status).toBe('loaded');
    if (loaded.status !== 'loaded') throw new Error('expected loaded');

    expect(loaded.questions.map((q) => q.id)).toEqual(
      previewOrdered.map((q) => q.id),
    );
    const clientProg = evaluateProgression({
      questions: loaded.questions,
      answers: { q1: 'Yes' },
    });
    expect([...clientProg.applicableQuestionIds]).toEqual([
      ...previewProg.applicableQuestionIds,
    ]);
    expect(loaded.initialAnswers).toEqual({ q1: 'Yes' });
  });
});
