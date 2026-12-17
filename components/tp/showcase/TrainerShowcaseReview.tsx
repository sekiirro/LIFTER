'use client';

import { useSearchParams } from 'next/navigation';
import { useClock } from '../../../lib/trainer-portal/hooks';
import type { ReviewRow } from '../../../lib/trainer-portal/review-load';
import { TodaySkeleton } from '../today/TodayStates';
import { ReviewView } from '../review/ReviewView';

const WS = '00000000-0000-4000-8000-0000000000a1';
const H = 3_600_000;

// One synthetic form version (configurable questions), keyed '*' for every preview check-in.
const SNAPSHOT = {
  questions: [
    { id: 'weight', label: { en: 'Body weight (kg)', ar: 'الوزن (كجم)' } },
    { id: 'waist', label: { en: 'Waist (cm)', ar: 'الوسط (سم)' } },
    {
      id: 'adherence',
      label: {
        en: 'How closely did you follow the plan?',
        ar: 'التزمت بالخطة قد إيه؟',
      },
      options: [
        { id: 'full', label: { en: 'Fully', ar: 'بالكامل' } },
        { id: 'mostly', label: { en: 'Mostly', ar: 'أغلب الوقت' } },
        { id: 'some', label: { en: 'Some days', ar: 'كام يوم' } },
      ],
    },
    {
      id: 'sleep',
      label: { en: 'Average sleep (hours)', ar: 'متوسط النوم (ساعات)' },
    },
    {
      id: 'notes',
      label: {
        en: 'Anything you want your coach to know?',
        ar: 'عايز المدرب يعرف حاجة؟',
      },
    },
  ],
};

function fixtures(now: number): ReviewRow[] {
  const at = (h: number) => new Date(now + h * H).toISOString();
  const row = (
    p: Partial<ReviewRow> &
      Pick<ReviewRow, 'assignmentId' | 'clientId' | 'clientName'>,
  ): ReviewRow => ({
    telegram: 'coach_demo_client',
    scheduledAt: at(-30),
    submittedAt: null,
    followupDueAt: null,
    followupAt: null,
    formStatus: 'Scheduled',
    followupStatus: 'Pending',
    answers: null,
    ...p,
  });
  return [
    row({
      assignmentId: 'a-1',
      clientId: 'c-1',
      clientName: 'Mariam Adel',
      scheduledAt: at(-20),
      submittedAt: at(-18),
      followupDueAt: at(6),
      formStatus: 'Submitted',
      answers: {
        weight: '68.4',
        waist: '74',
        adherence: 'mostly',
        sleep: '6.5',
        notes: 'Knee felt better on squats this week.',
      },
    }),
    row({
      assignmentId: 'a-0',
      clientId: 'c-1',
      clientName: 'Mariam Adel',
      scheduledAt: at(-188),
      submittedAt: at(-186),
      followupDueAt: at(-162),
      followupAt: at(-170),
      formStatus: 'Submitted',
      followupStatus: 'Followed Up',
      answers: {
        weight: '69.1',
        waist: '75',
        adherence: 'some',
        sleep: '6',
        notes: '',
      },
    }),
    row({
      assignmentId: 'a-2',
      clientId: 'c-2',
      clientName: 'Omar Khaled',
      scheduledAt: at(-40),
      submittedAt: at(-30),
      followupDueAt: at(-6),
      formStatus: 'Submitted',
      followupStatus: 'Late',
      telegram: null,
      answers: {
        weight: '91',
        waist: '98',
        adherence: 'full',
        sleep: '7',
        notes: 'Travelling next week.',
      },
    }),
    row({
      assignmentId: 'a-3',
      clientId: 'c-3',
      clientName: 'Nour El Sayed',
      scheduledAt: at(-5),
      formStatus: 'Awaiting Client',
    }),
    row({
      assignmentId: 'a-4',
      clientId: 'c-4',
      clientName: 'Youssef Hany',
      scheduledAt: at(-50),
      formStatus: 'Client Overdue',
    }),
    row({
      assignmentId: 'a-5',
      clientId: 'c-5',
      clientName: 'Salma Fathy',
      scheduledAt: at(-120),
      submittedAt: at(-118),
      followupDueAt: at(-94),
      formStatus: 'Submitted',
      followupStatus: 'Disputed',
      answers: {
        weight: '57',
        waist: '66',
        adherence: 'full',
        sleep: '8',
        notes: '',
      },
    }),
  ];
}

export function TrainerShowcaseReview() {
  const scenario = useSearchParams().get('scenario') ?? 'busy';
  const now = useClock(0);
  if (!now) return <TodaySkeleton />;
  return (
    <ReviewView
      workspaceId={WS}
      rows={scenario === 'empty' ? [] : fixtures(now)}
      serverNow={now}
      failed={scenario === 'error'}
      previewSnapshots={{ '*': SNAPSHOT }}
    />
  );
}
