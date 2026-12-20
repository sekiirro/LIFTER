// @vitest-environment jsdom

import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
const mockSession = vi.hoisted(() => ({ createSessionClient: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mockSession.createSessionClient,
}));
import { RuleGroupBuilder } from '../../components/tp/forms-studio/RuleGroupBuilder';
import { StudioLogic } from '../../components/tp/forms-studio/StudioMetadata';
import {
  addQuestion,
  dropQuestion,
  duplicateQuestion,
  eligibleConditionSources,
  findInvalidDependencies,
  moveSection,
  orderedQuestions,
  removeQuestion,
  stepQuestion,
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
import {
  formIssues,
  publishReadiness,
} from '../../lib/trainer-portal/forms-readiness';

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
  it('filters eligibleConditionSources strictly to preceding answerable questions across sections', () => {
    const draft = multiSectionDraft();
    expect(eligibleConditionSources(draft, 'q1').map((q) => q.id)).toEqual([]);
    expect(eligibleConditionSources(draft, 'q2').map((q) => q.id)).toEqual([
      'q1',
    ]);
    expect(eligibleConditionSources(draft, 'q3').map((q) => q.id)).toEqual([
      'q1',
      'q2',
    ]);
    expect(eligibleConditionSources(draft, 'q4').map((q) => q.id)).toEqual([
      'q1',
      'q2',
      'q3',
    ]);
  });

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
    expect(formIssues(forwardSame).map((i) => i.code)).toContain(
      'condition_order',
    );
    expect(publishReadiness(forwardSame).ready).toBe(false);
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
    expect(publishReadiness(forwardCross).ready).toBe(false);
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
    expect(publishReadiness(selfRef).ready).toBe(false);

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
    expect(publishReadiness(cyclic).ready).toBe(false);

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

  it('allows valid preceding cross-section conditions and keeps questions canonicalized during edits', () => {
    let draft = multiSectionDraft({
      questions: [
        yesNo('q1', 'sec-1'),
        yesNo('q2', 'sec-1'),
        yesNo('q3', 'sec-2', { when: eqRule('q1', 'Yes') }),
      ],
    });
    expect(findInvalidDependencies(draft)).toEqual([]);
    expect(publishReadiness(draft).ready).toBe(true);

    // Adding into earlier section sec-1 keeps section grouping canonical in draft.questions
    const added = addQuestion(draft, 'sec-1', 'shortText');
    if (!added.ok) throw new Error('expected addQuestion to succeed');
    draft = added.form;
    expect(draft.questions.map((q) => q.id)).toEqual(
      orderedQuestions(draft).map((q) => q.id),
    );
    expect(draft.questions.at(-1)?.id).toBe('q3');

    const duped = duplicateQuestion(draft, 'q1');
    if (!duped.ok) throw new Error('expected duplicateQuestion to succeed');
    expect(duped.form.questions.map((q) => q.id)).toEqual(
      orderedQuestions(duped.form).map((q) => q.id),
    );
  });

  it('revalidates and surfaces invalid dependencies when reordering questions, moving sections, or deleting parents', () => {
    const valid = multiSectionDraft({
      questions: [
        yesNo('q1', 'sec-1'),
        yesNo('q2', 'sec-2', { when: eqRule('q1', 'Yes') }),
      ],
    });
    expect(findInvalidDependencies(valid)).toEqual([]);
    expect(publishReadiness(valid).ready).toBe(true);

    // 1. Move sec-2 above sec-1 -> q2 now precedes q1!
    const movedSections = moveSection(valid, 'sec-2', -1);
    expect(movedSections.questions.map((q) => q.id)).toEqual(['q2', 'q1']);
    expect(findInvalidDependencies(movedSections)).toEqual([
      { code: 'condition_order', questionId: 'q2', sourceId: 'q1' },
    ]);
    expect(publishReadiness(movedSections).ready).toBe(false);

    // 2. Move conditional question above its source within same section
    const sameSecValid = multiSectionDraft({
      sections: [{ id: 'sec-1', title: { en: 'S1', ar: 'ق1' } }],
      questions: [
        yesNo('q1', 'sec-1'),
        yesNo('q2', 'sec-1', { when: eqRule('q1', 'Yes') }),
      ],
    });
    const stepped = stepQuestion(sameSecValid, 'q2', -1);
    expect(stepped.questions.map((q) => q.id)).toEqual(['q2', 'q1']);
    expect(findInvalidDependencies(stepped)).toEqual([
      { code: 'condition_order', questionId: 'q2', sourceId: 'q1' },
    ]);
    expect(publishReadiness(stepped).ready).toBe(false);

    // Drag-drop q2 back to index 2 (after q1) in sec-1 -> recovers cleanly
    const droppedBack = dropQuestion(stepped, 'q2', 'sec-1', 2);
    expect(droppedBack.questions.map((q) => q.id)).toEqual(['q1', 'q2']);
    expect(findInvalidDependencies(droppedBack)).toEqual([]);
    expect(publishReadiness(droppedBack).ready).toBe(true);

    // 3. Remove source question -> clears dependent condition cleanly
    const afterRemove = removeQuestion(valid, 'q1');
    expect(
      afterRemove.questions.find((q) => q.id === 'q2')?.when,
    ).toBeUndefined();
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

describe('Forms Studio UI dependency guards', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    HTMLElement.prototype.scrollIntoView = () => {};
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    host?.remove();
    host = null;
  });

  it('shows only eligible preceding questions in RuleGroupBuilder dropdown and alerts on invalid existing conditions', async () => {
    const draft = multiSectionDraft({
      questions: [
        yesNo('q1', 'sec-1'),
        yesNo('q2', 'sec-1', { when: eqRule('q4', 'Yes') }),
        yesNo('q3', 'sec-2'),
        yesNo('q4', 'sec-2'),
      ],
    });
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);

    await act(async () => {
      root!.render(
        createElement(RuleGroupBuilder, {
          locale: 'en',
          form: draft,
          question: draft.questions[1]!,
          rule: eqRule('q4', 'Yes'),
          candidates: eligibleConditionSources(draft, 'q2'),
          onChange: () => {},
        }),
      );
    });

    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(host.querySelector('[data-invalid="true"]')).not.toBeNull();

    const triggers = Array.from(
      host.querySelectorAll<HTMLButtonElement>('button[role="combobox"]'),
    );
    expect(triggers[0]?.textContent).toContain('Invalid:');

    await act(async () => {
      triggers[0]?.click();
    });

    const optionTexts = Array.from(
      document.body.querySelectorAll('[role="option"]'),
    ).map((opt) => ({
      text: opt.textContent ?? '',
      disabled: opt.getAttribute('aria-disabled') === 'true',
    }));
    // Only Q1 precedes Q2; Q3 (later) is absent, and Q4 only appears disabled as Invalid sentinel
    expect(
      optionTexts.some((o) => o.text.includes('Question q1') && !o.disabled),
    ).toBe(true);
    expect(optionTexts.some((o) => o.text.includes('Question q3'))).toBe(false);
    expect(
      optionTexts.find((o) => o.text.includes('Question q4'))?.disabled,
    ).toBe(true);
  });

  it('highlights invalid cross-section rules and blocks publication messaging in StudioLogic', async () => {
    const broken = multiSectionDraft({
      questions: [
        yesNo('q1', 'sec-1', { when: eqRule('q3', 'Yes') }),
        yesNo('q2', 'sec-1'),
        yesNo('q3', 'sec-2'),
      ],
    });

    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);

    await act(async () => {
      root!.render(
        createElement(StudioLogic, {
          form: broken,
          locale: 'en',
          issues: formIssues(broken),
          editable: true,
          onEdit: () => {},
          onChange: () => {},
        }),
      );
    });

    const logicCard = host.querySelector(
      '.tfs-logic-card[data-invalid="true"]',
    );
    expect(logicCard).not.toBeNull();
    expect(host.textContent).toContain('Logic issues');
  });
});
