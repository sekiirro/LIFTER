import { cookies } from 'next/headers';
import { JourneyHeader } from '../../../../../components/cp/core/JourneyHeader';
import { KitchenExperience } from '../../../../../components/cp/kitchen/KitchenExperience';
import { PreviewFrame } from '../../../../../components/cp/preview/PreviewFrame';
import { ClientShell } from '../../../../../components/cp/shell/ClientShell';
import { PlansReadyMoment } from '../../../../../components/cp/today/PlansReadyMoment';
import { TodayUnavailable } from '../../../../../components/cp/today/TodayUnavailable';
import { TodayView } from '../../../../../components/cp/today/TodayView';
import type { SubscriptionSummary } from '../../../../../lib/client-access/portal-projection';
import type { ClientNotice } from '../../../../../lib/client-access/notices-projection';
import { cpCopy } from '../../../../../lib/client-portal/copy';
import {
  perDayMacros,
  progressHighlight,
  todayActions,
  todayBase,
  todayWorkout,
  unreadCount,
  type TodayModel,
} from '../../../../../lib/client-portal/today';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n';
import type { ComputedValues } from '../../../../../lib/plans/nutrition/macros';
import type { ProgressMeasurement } from '../../../../../lib/progress-coaching/types';
import type { WorkoutExportDay } from '../../../../../lib/workout-planner/export-payload';

export const dynamic = 'force-dynamic';

/*
 * Showcase only — synthetic inputs run through the real Today model
 * (lib/client-portal/today.ts). Never reachable by clients.
 */
const NOW = new Date('2026-12-13T07:30:00Z'); // Sunday 09:30 Cairo
const ACTIVE: SubscriptionSummary = {
  status: 'active',
  effectiveEndExclusive: '2027-01-10',
  overdue: false,
};
const ENDING: SubscriptionSummary = {
  status: 'active',
  effectiveEndExclusive: '2026-12-14',
  overdue: false,
};
const FROZEN: SubscriptionSummary = {
  status: 'frozen',
  effectiveEndExclusive: '2027-01-24',
  overdue: false,
};

const plan = (kind: 'workout' | 'nutrition', rev: number, at: string) => ({
  planId:
    kind === 'workout'
      ? '0b9c4b9e-8f6e-4a43-9a1e-1f2d3c4b5a61'
      : '6f1e2d3c-4b5a-4968-8776-5a4b3c2d1e0f',
  kind,
  revisionNumber: rev,
  publishedAt: at,
});
const session = (title: string): WorkoutExportDay => ({
  kind: 'session',
  title,
  items: [],
});
const rest: WorkoutExportDay = { kind: 'rest', items: [] };
const WEEK = [
  session('Push'),
  session('Pull'),
  rest,
  session('Legs'),
  session('Upper'),
  rest,
  rest,
];

const macros = (kcal: number, p: number, c: number, f: number) => ({
  kcal: String(kcal),
  protein: String(p),
  carbs: String(c),
  fat: String(f),
});
const SEVEN_DAY = {
  schemaVersion: 1,
  algorithmVersion: 1,
  items: {},
  meals: {},
  days: Object.fromEntries(
    Array.from({ length: 7 }, (_, i) => [`d${i}`, macros(2150, 160, 220, 70)]),
  ),
  totals: macros(15050, 1120, 1540, 490),
} as ComputedValues;
const SINGLE_DAY = {
  schemaVersion: 1,
  algorithmVersion: 1,
  items: {},
  meals: {},
  days: { d0: macros(1850, 140, 180, 62) },
  totals: macros(1850, 140, 180, 62),
} as ComputedValues;

const weight = (value: number, recordedOn: string): ProgressMeasurement => ({
  id: recordedOn,
  measurementType: 'weight',
  value,
  unitEn: 'kg',
  unitAr: 'كجم',
  recordedOn,
  sourceKind: 'checkin',
  updatedAt: `${recordedOn}T10:00:00Z`,
  label: { en: 'Body weight', ar: 'الوزن' },
});
const WEIGHTS = [
  weight(92.4, '2026-10-18'),
  weight(91.8, '2026-10-25'),
  weight(91.1, '2026-11-01'),
  weight(90.9, '2026-11-08'),
  weight(90.2, '2026-11-15'),
  weight(89.6, '2026-11-22'),
  weight(89.7, '2026-11-29'),
  weight(88.9, '2026-12-06'),
  weight(88.3, '2026-12-13'),
];

const notice = (
  kind: ClientNotice['kind'],
  createdAt: string,
  read = false,
): ClientNotice => ({
  noticeId: `${kind}-${createdAt}`,
  kind,
  createdAt,
  readAt: read ? createdAt : null,
  expiryDate: null,
  dismissedAt: null,
});
const NOTICES = [
  notice('checkin_reminder_day_of', '2026-12-13T08:00:00Z'),
  notice('food_replacement_resolved', '2026-12-12T15:20:00Z'),
  notice('workout_delivered', '2026-12-01T09:00:00Z', true),
];

type Entry =
  | { kind: 'today'; model: TodayModel; unread: number; ready?: boolean }
  | { kind: 'cooking' | 'partial' | 'unavailable' };

function today(
  sub: SubscriptionSummary,
  opts: { sparse?: boolean } = {},
): TodayModel {
  const base = todayBase(NOW, sub);
  const granted = base.access === 'granted';
  return {
    ...base,
    workout: granted
      ? todayWorkout(plan('workout', 2, '2026-12-08T12:00:00Z'), WEEK)
      : null,
    nutrition: granted
      ? {
          revision: 1,
          publishedAt: '2026-12-06T12:00:00Z',
          ...perDayMacros(opts.sparse ? SINGLE_DAY : SEVEN_DAY),
        }
      : null,
    progress: granted && !opts.sparse ? progressHighlight(WEIGHTS) : null,
    actions: opts.sparse ? [] : todayActions(NOTICES),
  };
}

const STATES: Record<string, Entry> = {
  today: { kind: 'today', model: today(ACTIVE), unread: unreadCount(NOTICES) },
  'plans-ready': {
    kind: 'today',
    model: today(ACTIVE),
    unread: unreadCount(NOTICES),
    ready: true,
  },
  sparse: { kind: 'today', model: today(ENDING, { sparse: true }), unread: 0 },
  restricted: { kind: 'today', model: today(FROZEN), unread: 0 },
  cooking: { kind: 'cooking' },
  partial: { kind: 'partial' },
  unavailable: { kind: 'unavailable' },
};

export default async function HomeShowcasePage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; brand?: string }>;
}) {
  const [{ state, brand }, store] = await Promise.all([
    searchParams,
    cookies(),
  ]);
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const active = state && state in STATES ? state : 'today';
  const entry = STATES[active]!;
  let body;
  if (entry.kind === 'today')
    body = (
      <>
        <ClientShell
          locale={locale}
          active="today"
          unread={entry.unread}
          workspaceName="Iron Temple Gym"
          plansAvailable={entry.model.access === 'granted'}
        >
          <TodayView
            locale={locale}
            model={entry.model}
            messages={getMessages(locale)}
          />
        </ClientShell>
        {entry.ready ? (
          <PlansReadyMoment locale={locale} seenKey="showcase" forceOpen />
        ) : null}
      </>
    );
  else if (entry.kind === 'unavailable')
    body = <TodayUnavailable locale={locale} />;
  else
    body = (
      <KitchenExperience
        locale={locale}
        now={NOW.toISOString()}
        status={
          entry.kind === 'partial'
            ? { kind: 'partial', ready: 'workout' }
            : { kind: 'cooking' }
        }
        header={<JourneyHeader workspaceName="Iron Temple Gym" />}
        workoutHref="#workout"
        nutritionHref="#nutrition"
      />
    );
  return (
    <PreviewFrame
      title="Today"
      banner={cpCopy(locale)('preview.banner')}
      basePath="/showcase/client/home"
      states={Object.keys(STATES).map((id) => ({ id, label: id }))}
      active={active}
      brand={brand}
    >
      {body}
    </PreviewFrame>
  );
}
