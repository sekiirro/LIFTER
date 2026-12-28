import { cookies } from 'next/headers';
import { Dumbbell } from 'lucide-react';
import { PreviewFrame } from '../../../../../components/cp/preview/PreviewFrame';
import { ClientShell } from '../../../../../components/cp/shell/ClientShell';
import { PlanHeader } from '../../../../../components/cp/plans/PlanHeader';
import { PlanState } from '../../../../../components/cp/plans/PlanState';
import { WorkoutReader } from '../../../../../components/cp/plans/WorkoutReader';
import { workoutLabels } from '../../../../../components/cp/plans/labels';
import styles from '../../../../../components/cp/plans/PlanPage.module.css';
import { cpCopy } from '../../../../../lib/client-portal/copy';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n';
import type {
  WorkoutExportItem,
  WorkoutExportPayload,
  WorkoutExportSet,
} from '../../../../../lib/workout-planner/export-payload';

export const dynamic = 'force-dynamic';

/* Showcase only — synthetic coach-authored plan in the real F17 payload shape. */
const kg = (
  value: string,
  type: WorkoutExportSet['type'] = 'working',
): WorkoutExportSet => ({
  type,
  load: { mode: 'added_weight', value, unit: 'kg' },
});
const bw: WorkoutExportSet = { type: 'working', load: { mode: 'bodyweight' } };
const ex = (
  name: string,
  extra: Partial<WorkoutExportItem> = {},
): WorkoutExportItem => ({
  name,
  alternatives: [],
  sets: [],
  ...extra,
});

const PAYLOAD: WorkoutExportPayload = {
  planTitle: 'Hypertrophy block — weeks 1–4',
  planIdentity: '2',
  planNotes:
    'Warm up 10 minutes before every session. If a set feels painful, stop and message me.',
  days: [
    {
      kind: 'session',
      title: 'Push',
      notes: 'Keep 1–2 reps in reserve on every working set this week.',
      items: [
        ex('Barbell Bench Press', {
          reps: { min: 6, max: 8 },
          restSec: 150,
          rir: 2,
          description:
            'Shoulder blades pinned, bar to lower chest, controlled descent.',
          notes: 'Last week you rushed the negative — 3 seconds down.',
          videoUrl: 'https://example.com/videos/bench-press',
          alternatives: [
            {
              name: 'Dumbbell Bench Press',
              videoUrl: 'https://example.com/videos/db-bench',
            },
            { name: 'Machine Chest Press' },
          ],
          sets: [
            kg('40', 'warmup'),
            kg('60', 'warmup'),
            kg('80'),
            kg('80'),
            kg('80'),
          ],
        }),
        ex('Seated Dumbbell Shoulder Press', {
          reps: { min: 8, max: 10 },
          restSec: 120,
          rir: 2,
          sets: [kg('20'), kg('20'), kg('20')],
          alternatives: [{ name: 'Machine Shoulder Press' }],
        }),
        ex('Cable Lateral Raise', {
          reps: { value: 15 },
          restSec: 60,
          sets: [kg('7.5'), kg('7.5'), kg('7.5')],
        }),
        ex('Dips', {
          reps: { min: 8, max: 12 },
          restSec: 90,
          sets: [
            bw,
            bw,
            {
              type: 'working',
              load: { mode: 'assisted', value: '15', unit: 'kg' },
            },
          ],
        }),
        ex('Overhead Cable Triceps Extension', {
          reps: { value: 12 },
          restSec: 60,
          sets: [kg('25'), kg('25')],
        }),
      ],
    },
    {
      kind: 'session',
      title: 'Pull',
      items: [
        ex('Pull-up', {
          reps: { min: 5, max: 8 },
          restSec: 150,
          rir: 1,
          sets: [bw, bw, bw],
        }),
        ex('Chest-Supported Row', {
          reps: { min: 8, max: 10 },
          restSec: 120,
          sets: [kg('30'), kg('30'), kg('30')],
        }),
        ex('Face Pull', {
          reps: { value: 15 },
          restSec: 60,
          sets: [kg('15'), kg('15')],
        }),
        ex('Incline Dumbbell Curl', {
          reps: { value: 12 },
          restSec: 60,
          sets: [kg('10'), kg('10')],
        }),
      ],
    },
    { kind: 'rest', items: [], notes: 'Light walk, 30–40 minutes.' },
    {
      kind: 'session',
      title: 'Legs',
      items: [
        ex('Back Squat', {
          reps: { min: 5, max: 7 },
          restSec: 180,
          rir: 2,
          sets: [kg('60', 'warmup'), kg('100'), kg('100'), kg('100')],
        }),
        ex('Romanian Deadlift', {
          reps: { value: 8 },
          restSec: 150,
          sets: [kg('80'), kg('80'), kg('80')],
        }),
        ex('Walking Lunge', { reps: { value: 12 }, restSec: 90 }),
      ],
    },
    {
      kind: 'session',
      title: 'Upper',
      items: [
        ex('Incline Bench Press', {
          reps: { value: 8 },
          sets: [kg('60'), kg('60'), kg('60')],
        }),
      ],
    },
    { kind: 'rest', items: [] },
    { kind: 'rest', items: [] },
  ],
};

const REVISIONS = [
  { revisionNumber: 1, publishedAt: '2026-11-20T10:00:00Z' },
  { revisionNumber: 2, publishedAt: '2026-12-08T12:00:00Z' },
];

const STATES = [
  'plan',
  'older-version',
  'single-version',
  'restricted',
  'error',
] as const;

export default async function WorkoutShowcasePage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; brand?: string }>;
}) {
  const [{ state, brand }, store] = await Promise.all([
    searchParams,
    cookies(),
  ]);
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  const t = cpCopy(locale);
  const active = (STATES as readonly string[]).includes(state ?? '')
    ? state!
    : 'plan';
  const older = active === 'older-version';
  let body;
  if (active === 'restricted')
    body = (
      <PlanState
        locale={locale}
        kind="restricted"
        restrictedMessage={m['client.portal.restricted']}
      />
    );
  else if (active === 'error')
    body = <PlanState locale={locale} kind="error" />;
  else
    body = (
      <div className={styles.page}>
        <PlanHeader
          locale={locale}
          basePath="/showcase/client/workout"
          eyebrow={t('today.workout.title')}
          title={PAYLOAD.planTitle ?? t('today.workout.title')}
          icon={<Dumbbell size={16} />}
          planId="0b9c4b9e-8f6e-4a43-9a1e-1f2d3c4b5a61"
          revisionNumber={older ? 1 : 2}
          publishedAt={
            older ? REVISIONS[0]!.publishedAt : REVISIONS[1]!.publishedAt
          }
          revisions={active === 'single-version' ? [REVISIONS[1]!] : REVISIONS}
          notes={PAYLOAD.planNotes ? [PAYLOAD.planNotes] : []}
          labels={{
            pdf: m['client.portal.exportPdf'],
            excel: m['client.portal.exportExcel'],
          }}
        />
        <WorkoutReader
          locale={locale}
          payload={PAYLOAD}
          labels={workoutLabels(m)}
        />
      </div>
    );
  return (
    <PreviewFrame
      title="Workout"
      banner={t('preview.banner')}
      basePath="/showcase/client/workout"
      states={STATES.map((id) => ({ id, label: id }))}
      active={active}
      brand={brand}
    >
      <ClientShell
        locale={locale}
        active="workout"
        unread={2}
        workspaceName="Iron Temple Gym"
      >
        {body}
      </ClientShell>
    </PreviewFrame>
  );
}
