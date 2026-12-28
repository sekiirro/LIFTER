'use client';

/** The list's own thinking: searching it, and the ready forms to start from. */
import { useMemo, useState } from 'react';
import { blankDraft } from '../../../lib/forms/builder-model';
import type { StaffFormDraft } from '../../../lib/forms/staff-contracts';
import { fromReady, READY_BY_ID } from '../../../lib/forms/engine/ready';
import { ruleFor } from '../../../lib/forms/engine/tree';
import type { StudioForm } from '../../../lib/forms-studio/model';
import { useStudio } from './studio';

const pickReady = (sectionId: string, ids: string[]) =>
  ids.flatMap((id) => {
    const r = READY_BY_ID.get(id);
    if (!r) return [];
    const q = fromReady(r, sectionId);
    return r.followUp
      ? [
          q,
          {
            ...fromReady(
              {
                id: r.followUp.id,
                kind: r.followUp.kind,
                label: r.followUp.label,
              },
              sectionId,
            ),
            when: ruleFor(q, { type: 'values', values: [true] }),
          },
        ]
      : [q];
  });
export type Start = {
  id: string;
  ar: [string, string];
  en: [string, string];
  make: () => Partial<StaffFormDraft>;
};
export const STARTS: Start[] = [
  {
    id: 'week',
    ar: ['متابعة أسبوعية', 'الالتزام، الوزن، النوم، وأي وجع'],
    en: ['Weekly check-in', 'Commitment, weight, sleep and any pain'],
    make: () => ({
      title: { ar: 'متابعة الأسبوع', en: 'Weekly check-in' },
      sections: [{ id: 'section-1', title: { ar: 'أسبوعك', en: 'Your week' } }],
      questions: pickReady('section-1', [
        'workoutAdherence',
        'dietAdherence',
        'bodyWeight',
        'sleepHours',
        'pain',
        'askCoach',
      ]),
    }),
  },
  {
    id: 'first',
    ar: ['أول استمارة', 'اللي محتاج تعرفه قبل أول خطة'],
    en: ['First form', 'What you need before the first plan'],
    make: () => ({
      title: { ar: 'نتعرف عليك', en: 'Getting to know you' },
      sections: [
        {
          id: 'section-1',
          title: { ar: 'هدفك وجسمك', en: 'Your goal and body' },
        },
        {
          id: 'section-2',
          title: { ar: 'يومك وأكلك', en: 'Your day and food' },
        },
      ],
      questions: [
        ...pickReady('section-1', ['goal', 'height', 'bodyWeight', 'injuries']),
        ...pickReady('section-2', [
          'trainingDays',
          'typicalDay',
          'foodAllergy',
          'sleepHours',
        ]),
      ],
    }),
  },
  {
    id: 'photos',
    ar: ['صور ومقاسات', 'كل كام أسبوع'],
    en: ['Photos and measurements', 'Every few weeks'],
    make: () => ({
      title: { ar: 'صور ومقاسات', en: 'Photos and measurements' },
      sections: [
        { id: 'section-1', title: { ar: 'مقاساتك', en: 'Your measurements' } },
      ],
      questions: pickReady('section-1', ['bodyWeight', 'waist', 'hips', 'arm']),
    }),
  },
];
export const draftOf = (start: Start): StaffFormDraft => ({
  ...blankDraft(`start-${start.id}`),
  ...start.make(),
});

export function useLibrary() {
  const { forms, lang, entries } = useStudio();
  const [find, setFind] = useState('');
  const [old, setOld] = useState(false);
  const words = find.trim().toLowerCase();
  const list = useMemo(
    () =>
      forms.filter((f) => {
        if (Boolean(f.archived) !== old) return false;
        if (!words) return true;
        return [
          f.draft.title.ar,
          f.draft.title.en,
          ...f.draft.questions.flatMap((q) => [q.label.ar, q.label.en]),
        ].some((t) => t.toLowerCase().includes(words));
      }),
    [forms, words, old],
  );
  const inside = (f: StudioForm) =>
    words &&
    !`${f.draft.title.ar} ${f.draft.title.en}`.toLowerCase().includes(words)
      ? (f.draft.questions.find((q) =>
          `${q.label.ar} ${q.label.en}`.toLowerCase().includes(words),
        )?.label[lang] ?? null)
      : null;
  const news = (f: StudioForm) =>
    entries.filter((e) => e.formId === f.draft.id && e.state === 'new').length;
  return {
    find,
    setFind,
    old,
    setOld,
    list,
    inside,
    news,
    archivedCount: forms.filter((f) => f.archived).length,
  };
}
