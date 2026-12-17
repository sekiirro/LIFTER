import { cookies } from 'next/headers';
import { MeasurementAdd } from '../../../../../components/progress-coaching/MeasurementAdd';
import { MeasurementCorrection } from '../../../../../components/progress-coaching/MeasurementCorrection';
import { measurementFieldLabel } from '../../../../../components/progress-coaching/ProgressView';
import {
  LeaderboardCard,
  ProgressView,
} from '../../../../../components/cp/progress/ProgressView';
import { PreviewFrame } from '../../../../../components/cp/preview/PreviewFrame';
import { ClientShell } from '../../../../../components/cp/shell/ClientShell';
import { ToastProvider } from '../../../../../components/ui/Toast';
import { cpCopy } from '../../../../../lib/client-portal/copy';
import { measurementTrends } from '../../../../../lib/client-portal/progress';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n';
import type {
  LeaderboardView,
  MyRankView,
} from '../../../../../lib/leaderboard/projection';
import type {
  MeasurementEntryType,
  ProgressMeasurement,
  TimelineEvent,
} from '../../../../../lib/progress-coaching/types';
import { demoRecordAction, demoUpdateAction } from './actions';

export const dynamic = 'force-dynamic';

/* Showcase only — synthetic client measurements, ranking and timeline. */
const WS = '8a9b0c1d-2e3f-4a5b-8c6d-7e8f9a0b1c2d';
const CLIENT = '9b0c1d2e-3f4a-4b5c-9d6e-8f9a0b1c2d3e';
const TODAY = '2026-12-13';
const ENTRY_TYPES: MeasurementEntryType[] = [
  {
    id: 'bodyWeight',
    label: { en: 'Body weight', ar: 'الوزن' },
    unitEn: 'kg',
    unitAr: 'كجم',
    min: 30,
    max: 300,
    step: 0.1,
  },
  {
    id: 'waist',
    label: { en: 'Waist', ar: 'مقاس الوسط' },
    unitEn: 'cm',
    unitAr: 'سم',
    min: 40,
    max: 200,
    step: 0.5,
  },
];
const WEIGHT = [92.5, 92.1, 91.6, 91.8, 90.9, 90.4, 90.6, 89.7, 89.1, 88.4];
const WAIST = [98, 97.5, 96.5, 96, 95];
function series(
  type: MeasurementEntryType,
  values: number[],
  everyDays: number,
): ProgressMeasurement[] {
  return values.map((value, i) => {
    const d = new Date(
      Date.UTC(2026, 11, 13 - (values.length - 1 - i) * everyDays),
    );
    const iso = d.toISOString().slice(0, 10);
    return {
      id: `${type.id}-${i}`,
      measurementType: type.id,
      value,
      unitEn: type.unitEn,
      unitAr: type.unitAr,
      recordedOn: iso,
      sourceKind: i % 3 === 1 ? 'checkin' : 'manual',
      updatedAt: `${iso}T09:00:00Z`,
      label: type.label,
    };
  });
}
const TIMELINE: TimelineEvent[] = [
  {
    eventType: 'replacementApproved',
    occurredAt: '2026-12-02T10:00:00Z',
    referenceId: 'r2',
    planKind: 'nutrition',
  },
  {
    eventType: 'renewal',
    occurredAt: '2026-11-12T09:00:00Z',
    referenceId: 'n1',
    planKind: null,
  },
  {
    eventType: 'firstDelivery',
    occurredAt: '2026-10-08T14:00:00Z',
    referenceId: 'p1',
    planKind: 'workout',
  },
  {
    eventType: 'registration',
    occurredAt: '2026-10-01T08:00:00Z',
    referenceId: 'c1',
    planKind: null,
  },
];
const BOARD = {
  status: 'available' as const,
  periodMonth: '2026-11-01',
  entries: [
    { rank: 1, username: 'nour.fit' },
    { rank: 2, username: 'omar_lifts' },
    { rank: 3, username: 'salma.k' },
    { rank: 4, username: 'youssef_92' },
    { rank: 5, username: 'mariam.runs' },
  ],
} satisfies LeaderboardView;
const MY_RANK: MyRankView = {
  status: 'ranked',
  periodMonth: '2026-11-01',
  rank: 12,
  total: 48,
};
const STATES = [
  'progress',
  'sparse',
  'empty',
  'restricted',
  'board-few',
  'board-empty',
  'board-error',
] as const;

export default async function ProgressShowcasePage({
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
    : 'progress';
  const measurements =
    active === 'empty'
      ? []
      : active === 'sparse'
        ? series(ENTRY_TYPES[0]!, [92.5], 7)
        : [
            ...series(ENTRY_TYPES[0]!, WEIGHT, 7),
            ...series(ENTRY_TYPES[1]!, WAIST, 14),
          ];
  const board: LeaderboardView =
    active === 'board-empty'
      ? { status: 'empty' }
      : active === 'board-error'
        ? { status: 'unavailable' }
        : active === 'board-few'
          ? { ...BOARD, entries: BOARD.entries.slice(0, 3) }
          : BOARD;
  const myRank: MyRankView =
    active === 'board-empty' || active === 'board-error'
      ? { status: 'none' }
      : active === 'board-few'
        ? { status: 'ranked', periodMonth: '2026-11-01', rank: 2, total: 3 }
        : MY_RANK;
  const failed = m['states.error.description'];
  return (
    <PreviewFrame
      title="Progress"
      banner={t('preview.banner')}
      basePath="/showcase/client/progress"
      states={STATES.map((id) => ({ id, label: id }))}
      active={active}
      brand={brand}
    >
      <ClientShell
        locale={locale}
        active="progress"
        unread={2}
        workspaceName="Iron Temple Gym"
      >
        <ToastProvider dismissLabel={m['toast.dismiss']}>
          <ProgressView
            locale={locale}
            messages={m}
            measurementsVisible={active !== 'restricted'}
            trends={measurementTrends(
              measurements,
              active === 'sparse' ? ENTRY_TYPES.slice(0, 1) : ENTRY_TYPES,
            )}
            addFor={(trend) =>
              trend.entryType ? (
                <MeasurementAdd
                  workspaceId={WS}
                  clientId={CLIENT}
                  measurementType={trend.entryType.id}
                  typeLabel={
                    trend.entryType.label
                      ? trend.entryType.label[locale]
                      : trend.entryType.id
                  }
                  unit={
                    locale === 'en'
                      ? trend.entryType.unitEn
                      : trend.entryType.unitAr
                  }
                  today={TODAY}
                  labels={{
                    add: m['progress.measurement.add'],
                    value: m['progress.measurement.value'],
                    date: m['progress.measurement.date'],
                    save: m['progress.measurement.save'],
                    cancel: m['dialog.cancel'],
                    saved: m['progress.measurement.saved'],
                    duplicate: m['progress.measurement.duplicateSameDay'],
                    failed,
                  }}
                  record={demoRecordAction}
                />
              ) : null
            }
            editFor={(row) =>
              row.sourceKind === 'manual' ? (
                <MeasurementCorrection
                  workspaceId={WS}
                  clientId={CLIENT}
                  measurementId={row.id}
                  value={row.value}
                  updatedAt={row.updatedAt}
                  fieldLabel={measurementFieldLabel(row, locale)}
                  labels={{
                    edit: m['progress.measurement.edit'],
                    confirm: m['progress.measurement.save'],
                    cancel: m['dialog.cancel'],
                    saved: m['progress.measurement.saved'],
                    failed,
                  }}
                  correct={demoUpdateAction}
                />
              ) : null
            }
            leaderboard={
              <LeaderboardCard
                view={board}
                myRank={myRank}
                locale={locale}
                messages={m}
              />
            }
            timeline={active === 'empty' ? [] : TIMELINE}
          />
        </ToastProvider>
      </ClientShell>
    </PreviewFrame>
  );
}
