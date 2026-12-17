'use client';

import { useMemo } from 'react';
import { FormsStudio } from '../../../../../components/tp/forms-studio/FormsStudio';
import type { StudioVersionHistory } from '../../../../../lib/forms/studio-versions';
import type { Locale } from '../../../../../lib/design/preferences';
import {
  createMockFormsStaffAdapter,
  createNeutralFormsBrandSource,
} from '../../../../../lib/forms/mock-staff-adapter';
import type { StaffFormDraft } from '../../../../../lib/forms/staff-contracts';
import type {
  FormsSendingPolicy,
  FormsSendingRulesResult,
} from '../../../../../lib/forms/sending-rules-reader';
import type { CheckinConfigurationResult } from '../../../../../lib/progress-coaching/checkins/configuration-types';
import type { DeliveryRuleInput } from '../../../../../lib/forms/studio-delivery';

const workspaceId = 'studio-fixture';
const workspaces = [{ id: workspaceId, name: 'Studio fixture' }];
const fixtureForm: StaffFormDraft = {
  id: 'studio-training',
  status: 'published',
  title: { ar: 'تقييم التمرين', en: 'Training assessment' },
  deadlineDays: 3,
  revision: 2,
  sections: [
    { id: 'training', title: { ar: 'التمرين', en: 'Training' } },
    { id: 'goals', title: { ar: 'الأهداف', en: 'Goals' } },
  ],
  questions: [
    {
      id: 'experience',
      sectionId: 'training',
      type: 'boolean',
      label: { ar: 'بتتمرّن حاليًا؟', en: 'Do you train right now?' },
      required: true,
    },
    {
      id: 'sessions',
      sectionId: 'training',
      type: 'number',
      label: {
        ar: 'كام تمرينة في الأسبوع؟',
        en: 'How many sessions per week?',
      },
      required: true,
      validation: { min: 1, max: 7, step: 1 },
      when: {
        mode: 'all',
        conditions: [
          { questionId: 'experience', operator: 'equals', value: true },
        ],
      },
    },
    {
      id: 'goal',
      sectionId: 'goals',
      type: 'longText',
      label: { ar: 'عايز توصل لإيه؟', en: 'What is your goal?' },
      required: true,
    },
  ],
};

function createStudioFixture(state?: string) {
  const mock = createMockFormsStaffAdapter();
  let delivery: FormsSendingPolicy[] = [];
  let publishedForm = fixtureForm;
  let weekly: CheckinConfigurationResult = {
    status: 'ok',
    current: null,
    forms: [],
  };
  return {
    adapter: {
      ...mock,
      async load() {
        if (state === 'loading')
          return new Promise<Awaited<ReturnType<typeof mock.load>>>(() => {});
        if (state === 'load-error') {
          throw new Error('Fixture load failure');
        }
        if (state === 'empty')
          return {
            forms: [],
            assignments: [],
            defaultOnboardingFormId: null,
          };
        const snapshot = await mock.load();
        if (state === 'onboarding') {
          return {
            ...snapshot,
            forms: [fixtureForm],
            defaultOnboardingFormId: fixtureForm.id,
          };
        }
        if (state === 'all-types') {
          const starter = snapshot.forms.find(
            ({ id }) => id === 'your-first-step',
          );
          if (!starter) throw new Error('Starter fixture unavailable');
          const seen = new Set<string>();
          const questions = starter.questions.flatMap((question) => {
            if (seen.has(question.type)) return [];
            seen.add(question.type);
            const { when, ...representative } = question;
            void when;
            return [
              {
                ...representative,
                sectionId: 'controls',
                id: question.id === 'N08.foods' ? 'fixture-multi' : question.id,
              },
            ];
          });
          const controls: StaffFormDraft = {
            ...fixtureForm,
            status: 'draft',
            sections: [
              {
                id: 'controls',
                title: { en: 'Sample controls', ar: 'نماذج الإجابات' },
              },
            ],
            questions: [
              ...questions,
              {
                id: 'fixture-date',
                sectionId: 'controls',
                type: 'date',
                required: false,
                label: { en: 'Sample date', ar: 'تاريخ تجريبي' },
              },
              {
                id: 'fixture-display',
                sectionId: 'controls',
                type: 'displayOnly',
                required: false,
                label: { en: 'Sample notice', ar: 'ملاحظة تجريبية' },
                displayText: {
                  en: 'Example notice text.',
                  ar: 'نص تجريبي للملاحظة.',
                },
              },
            ],
          };
          return {
            ...snapshot,
            forms: [controls],
            defaultOnboardingFormId: null,
          };
        }
        const form: StaffFormDraft =
          state === 'retired'
            ? { ...publishedForm, status: 'retired' }
            : ['draft', 'draft-over-live', 'save-error', 'conflict'].includes(
                  state ?? '',
                )
              ? { ...publishedForm, status: 'draft' }
              : publishedForm;
        return {
          ...snapshot,
          forms: [form, ...snapshot.forms],
          defaultOnboardingFormId: null,
        };
      },
      async saveDraft(...args: Parameters<typeof mock.saveDraft>) {
        if (state === 'save-error') return { status: 'invalid' as const };
        if (state === 'conflict') return { status: 'conflict' as const };
        if (args[1].id === fixtureForm.id) {
          publishedForm = {
            ...args[1],
            status: 'draft',
            revision: args[1].revision + 1,
          };
          return { status: 'ok' as const, form: publishedForm };
        }
        return mock.saveDraft(...args);
      },
    },
    brand: createNeutralFormsBrandSource(),
    readRules: async (): Promise<FormsSendingRulesResult> => ({
      status: 'ok',
      rules: {
        policies: delivery,
        approvedClients: [{ id: 'fixture-client', name: 'Studio test client' }],
        schedulerActive: false,
      },
    }),
    configureDelivery: async (input: DeliveryRuleInput) => {
      if (state === 'delivery-error') return 'unavailable' as const;
      delivery = [
        {
          formId: input.formId,
          versionNumber: input.versionNumber,
          audienceKind: input.audience,
          specificClientIds: input.clientIds,
          triggerKind: input.trigger,
          timing: {
            client_deadline_days: input.deadlineDays,
            recurrence_interval_days: input.intervalDays,
            recurrence_starts_on: input.startsOn,
          },
          stopConditions: { frozen: true, inactive: true },
          configuredAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z',
        },
      ];
      return 'configured' as const;
    },
    readWeekly: async () => weekly,
    readVersions: async (
      id: string,
      version?: number,
    ): Promise<StudioVersionHistory> => {
      if (id !== fixtureForm.id) return { status: 'unavailable' };
      const draft =
        state === 'draft-over-live' || publishedForm.status === 'draft';
      return {
        status: 'ok',
        versions: [
          ...(draft
            ? [
                {
                  number: Math.max(3, publishedForm.revision),
                  status: 'draft' as const,
                  createdAt: '2026-12-02T12:00:00Z',
                  publishedAt: null,
                },
              ]
            : []),
          {
            number: 2,
            status: 'published',
            createdAt: '2026-12-01T12:00:00Z',
            publishedAt: '2026-12-01T12:00:00Z',
          },
          {
            number: 1,
            status: 'published',
            createdAt: '2026-11-30T12:00:00Z',
            publishedAt: '2026-11-30T12:00:00Z',
          },
        ],
        snapshot:
          version === 1 || version === 2
            ? { ...fixtureForm, revision: version }
            : null,
      };
    },
    configureWeekly: async (input: {
      formId: string;
      versionNumber: number;
    }) => {
      weekly = {
        status: 'ok',
        current: { formId: input.formId, versionNumber: input.versionNumber },
        forms: [],
      };
      return { status: 'configured' as const };
    },
  };
}

export function StudioFixture({
  locale,
  state,
}: {
  locale: Locale;
  state?: string;
}) {
  const fixture = useMemo(() => createStudioFixture(state), [state]);

  return (
    <FormsStudio
      locale={locale}
      adapter={fixture.adapter}
      brandSource={fixture.brand}
      workspaceId={workspaceId}
      workspaces={workspaces}
      basePath="/showcase/forms/studio"
      role="wo"
      readSendingRules={fixture.readRules}
      configureDelivery={fixture.configureDelivery}
      readWeekly={fixture.readWeekly}
      configureWeekly={fixture.configureWeekly}
      readVersions={fixture.readVersions}
    />
  );
}
