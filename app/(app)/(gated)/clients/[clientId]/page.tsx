import '../../../../../components/ds/ds.css';
import { FromList } from '../../../../../components/client-record/FromList';
import { loadClientFilterOptions } from '../../../../../lib/client-directory/filter-options';
import { backToList } from '../../../../../lib/client-directory/list-address';
import { Suspense } from 'react';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { clientRouteWorkspaceHref } from '../../../../../lib/workspaces/client-route-workspace';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getActor } from '../../../../../lib/auth/actor';
import { roleHasCapability } from '../../../../../lib/auth/capabilities';
import { createSessionClient } from '../../../../../lib/supabase/server';
import { readClientNotes } from '../../../../../lib/client-notes/service';
import { resolveStaffClientContext } from '../../../../../lib/client-notes/client-details-context';
import { readCachedStaffClientContext } from '../../../../../lib/route-gate/cached-reads';
import { isUuid } from '../../../../../lib/client-notes/validation';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n/index';
import { readClientGoal } from '../../../../../lib/leaderboard/client-goals';
import {
  readStaffReadings,
  type StaffReadings,
  readStaffClientProgress,
  type StaffProgressResult,
} from '../../../../../lib/progress-coaching/service';
import type { TimelineEvent } from '../../../../../lib/progress-coaching/types';
import type {
  DirectorySort,
  SortDirection,
} from '../../../../../lib/client-directory/directory-v2';
import {
  loadClientCheckins,
  loadCheckinForms,
  loadClientPlanSummaries,
  loadClientRecord,
  loadOwnerRecord,
} from '../../../../../lib/client-record/load';
import {
  buildSeries,
  displayName,
  expiryPhrase,
  lifecycleStatusKey,
  normalizeLifecycle,
  recordHref,
  resolveRecordTab,
  tierStatusKey,
  type RecordHrefOptions,
  type RecordLifecycle,
  type RecordTab,
} from '../../../../../lib/client-record/shape';
import { measurementFieldLabel } from '../../../../../components/progress-coaching/ProgressView';
import { MeasurementCorrection } from '../../../../../components/progress-coaching/MeasurementCorrection';
import { StaffMeasurementAdd } from '../../../../../components/progress-coaching/StaffMeasurementAdd';
import { ToastProvider } from '../../../../../components/ui/Toast';
import { StatusPill } from '../../../../../components/ds/StatusPill';
import { RecordSkeleton } from '../../../../../components/client-record/RecordSkeleton';
import { LabSkeleton } from '../../../../../components/plans/nutrition/nx/Skeleton';
import { WorkoutLabSkeleton } from '../../../../../components/workout-lab/Skeleton';
import { RecordTabs } from '../../../../../components/client-record/RecordTabs';
import {
  RecordRail,
  Pill,
  type RailGroup,
} from '../../../../../components/client-record/RecordRail';
import { FilePage } from '../../../../../components/po/clients/FilePage';
import { ClientHeader } from '../../../../../components/client-record/ClientHeader';
import { Overview } from '../../../../../components/client-record/Overview';
import {
  ExpiryStatus,
  type ExpiryStatusCopy,
} from '../../../../../components/client-record/ExpiryStatus';
import { GoalInlineEdit } from '../../../../../components/client-record/GoalInlineEdit';
import { CheckinsPanel } from '../../../../../components/client-record/CheckinsPanel';
import { ProgressPanel } from '../../../../../components/client-record/ProgressPanel';
import { ClientPlans } from '../../../clients/[clientId]/ClientPlans';
import { ClientDetailsTabs } from '../../../clients/[clientId]/ClientDetailsTabs';
import { readStaffDisplayNames } from '../../../../../lib/staff/display-names';
import { TpRecordVisit } from '../../../../../components/tp/clients/TpRecordVisit';
import { TrainerSubscriptionTab } from '../../../../../components/tp/subscription/TrainerSubscriptionTab';
import { FollowupButton } from '../../../clients/[clientId]/progress/FollowupButton';
import { isolatedDateFormat } from '../../../../../lib/i18n/isolated-date';
import {
  addMeasurementAction,
  correctMeasurementAction,
} from '../../../clients/[clientId]/progress/actions';
import { setClientGoalTypeAction } from '../../../clients/[clientId]/goal-actions';
import { selectIntakeFormAction } from '../../../clients/[clientId]/intake-actions';
import {
  IntakeSelection,
  type IntakeSelectionCopy,
} from '../../../../../components/client-record/IntakeSelection';
import { createPersistedFormsStaffAdapter } from '../../../../../lib/forms/persisted-staff-adapter';
import {
  readIntakeSelection,
  type IntakeFormOption,
} from '../../../../../lib/forms/intake-selection';

type Messages = ReturnType<typeof getMessages>;
type Locale = 'en' | 'ar';
type OkProgress = Extract<StaffProgressResult, { status: 'ok' }>;
type GoalResult = Awaited<ReturnType<typeof readClientGoal>>;

const ALLOWED_SORTS = new Set<DirectorySort>([
  'status',
  'package',
  'expiry',
  'urgency',
]);

function parseSortParam(
  rawSort?: string | string[],
  rawDir?: string | string[],
): { field: DirectorySort; direction: SortDirection; explicit: boolean } {
  const s = Array.isArray(rawSort) ? rawSort[0] : rawSort;
  const d = Array.isArray(rawDir) ? rawDir[0] : rawDir;
  if (s && ALLOWED_SORTS.has(s as DirectorySort)) {
    return {
      field: s as DirectorySort,
      direction: d === 'desc' ? 'desc' : 'asc',
      explicit: true,
    };
  }
  return { field: 'status', direction: 'asc', explicit: false };
}

function timelineLabel(e: TimelineEvent, m: Messages): string {
  if (e.eventType === 'firstDelivery') {
    if (e.planKind === 'workout')
      return m['s92.rec.overview.planDelivery.workout'];
    if (e.planKind === 'nutrition')
      return m['s92.rec.overview.planDelivery.nutrition'];
  }
  return m[`timeline.event.${e.eventType}`];
}

function sortTimelineNewestFirst(
  events: readonly TimelineEvent[],
): TimelineEvent[] {
  return [...events].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
}

function buildExpiryCopy({
  m,
  lifecycle,
  effectiveExpiry,
  resumptionDate,
  remainingSeconds,
  elapsedSeconds,
  fmt,
}: {
  m: Messages;
  lifecycle: RecordLifecycle;
  effectiveExpiry: string | null;
  resumptionDate: string | null;
  remainingSeconds: number | null;
  elapsedSeconds: number | null;
  fmt: (iso: string | null) => string;
}): ExpiryStatusCopy | null {
  const fmtDuration = (secs: number | null) => {
    if (secs === null) return '—';
    const abs = Math.max(0, secs);
    if (abs < 86_400) {
      return m['s92.rec.exp.hoursUnit'].replace(
        '{n}',
        String(Math.max(1, Math.ceil(abs / 3_600))),
      );
    }
    return m['s92.rec.exp.daysUnit'].replace(
      '{n}',
      String(Math.max(1, Math.floor(abs / 86_400))),
    );
  };

  if (lifecycle === 'awaiting_activation') {
    return {
      summary: m['s92.rec.exp.awaitingTitle'],
      title: m['s92.rec.exp.awaitingTitle'],
      body: m['s92.rec.exp.awaitingBody'],
      ariaLabel: `${m['s92.rec.f.expiry']}: ${m['s92.rec.exp.awaitingTitle']}`,
    };
  }

  if (lifecycle === 'frozen') {
    const elapsed = fmtDuration(elapsedSeconds);
    const resume = resumptionDate ? fmt(resumptionDate) : null;
    const summary = resume
      ? m['s92.rec.exp.frozenShort'].replace('{date}', resume)
      : m['s92.rec.status.frozen'];
    const body = resume
      ? m['s92.rec.exp.frozenBody']
          .replace('{elapsed_time}', elapsed)
          .replace('{resumption_date}', resume)
      : m['s92.rec.exp.frozenNoDate'].replace('{elapsed_time}', elapsed);
    return {
      summary,
      title: m['s92.rec.exp.frozenTitle'],
      body,
      ariaLabel: `${m['s92.rec.f.status']}: ${summary}`,
    };
  }

  if (!effectiveExpiry) return null;
  const expDate = fmt(effectiveExpiry);

  if (lifecycle === 'expired') {
    const elapsed = fmtDuration(elapsedSeconds);
    return {
      summary: `${expDate} (${elapsed})`,
      title: m['s92.rec.exp.expiredTitle'],
      body: m['s92.rec.exp.expiredBody']
        .replace('{elapsed_time}', elapsed)
        .replace('{expiry_date}', expDate),
      ariaLabel: `${m['s92.rec.exp.expiredTitle']}: ${expDate}`,
    };
  }

  if (lifecycle === 'expiring') {
    const rem = fmtDuration(remainingSeconds);
    return {
      summary: `${expDate} (${rem})`,
      title: m['s92.rec.exp.expiringTitle'],
      body: m['s92.rec.exp.expiringBody'].replace('{remaining_time}', rem),
      ariaLabel: `${m['s92.rec.exp.expiringTitle']}: ${expDate}`,
    };
  }

  // Active (>72h)
  const days =
    remainingSeconds !== null
      ? Math.max(0, Math.floor(remainingSeconds / 86_400))
      : 0;
  const remLabel =
    remainingSeconds !== null
      ? m['s92.rec.daysLeft'].replace('{n}', String(days))
      : null;
  const summary = remLabel ? `${expDate} (${remLabel})` : expDate;
  return {
    summary,
    title: m['s92.rec.exp.activeTitle'],
    body: m['s92.rec.exp.activeBody']
      .replace('{remaining_days}', String(days))
      .replace('{expiry_date}', expDate),
    ariaLabel: `${m['s92.rec.exp.activeTitle']}: ${summary}`,
  };
}

export default async function ClientDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string }>;
  searchParams?: Promise<{
    tab?: string | string[];
    plan?: string | string[];
    workspace?: string | string[];
    sort?: string | string[];
    dir?: string | string[];
    __state?: string;
    [key: string]: string | string[] | undefined;
  }>;
}) {
  const { clientId } = await params;
  if (!isUuid(clientId)) notFound();

  const actor = await getActor();
  if (!actor?.role || !roleHasCapability(actor.role, 'coaching_work'))
    notFound();

  const session = await createSessionClient();
  if (!session) notFound();
  const contextResult = await readCachedStaffClientContext(clientId);
  if (!contextResult) notFound();
  if (contextResult.error) throw new Error('Client context unavailable');
  const clientContext = resolveStaffClientContext(
    actor,
    clientId,
    contextResult.data,
  );
  if (!clientContext) notFound();

  const store = await cookies();
  const locale: Locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  const isOwner =
    actor.role === 'workspace_owner' || actor.role === 'platform_owner';
  // Trainer Portal (T5-2): trainers coach every authorized workspace client (Decision A), so they
  // get Check-ins and the Labs like owners; owner-only data (trainer identities, approvals) stays owner-only.
  const isTrainer = actor.role === 'trainer';
  const canCoach = isOwner || isTrainer;
  const query = await searchParams;
  const { workspaceId } = clientContext;
  // D01-002: the client's own (already authorized) workspace wins over a stale shell selection.
  if (isOwner) {
    const href = clientRouteWorkspaceHref(
      `/clients/${clientId}`,
      query,
      workspaceId,
    );
    if (href) redirect(href);
  }
  if (actor.role === 'platform_owner')
    return (
      <FilePage
        session={session}
        ws={workspaceId}
        id={clientId}
        query={query ?? {}}
        locale={locale}
        label={m['clientNotes.loading']}
      />
    );

  const labSkeleton = (workout: boolean) =>
    workout ? (
      <WorkoutLabSkeleton label={m['clientNotes.loading']} locale={locale} />
    ) : (
      <LabSkeleton label={m['clientNotes.loading']} />
    );

  // Dev-only state harness for evidence captures (never active in production builds).
  if (process.env.NODE_ENV !== 'production') {
    if (query?.__state === 'error') throw new Error('P05 forced fetch error');
    if (query?.__state === 'loading')
      return resolveRecordTab(query?.tab) === 'nutrition' ||
        resolveRecordTab(query?.tab) === 'workout' ? (
        labSkeleton(resolveRecordTab(query?.tab) === 'workout')
      ) : (
        <RecordSkeleton label={m['clientNotes.loading']} />
      );
    if (query?.__state === 'denied')
      return (
        <PermissionDeniedState
          m={m}
          locale={locale}
          workspaceId={workspaceId}
        />
      );
  }

  const requested = resolveRecordTab(query?.tab);
  // S01 / R5: Coaching staff preserve direct Progress access alongside Overview & Notes;
  // Check-ins and Nutrition/Workout Labs remain Workspace Owner scoped.
  const tab: RecordTab =
    requested === 'subscription' && !canCoach
      ? 'overview'
      : canCoach ||
          requested === 'overview' ||
          requested === 'notes' ||
          requested === 'progress'
        ? requested
        : 'notes';

  const sortSpec = parseSortParam(query?.sort, query?.dir);
  /* The owner's list travels with the client and comes back as it went (W02-B-list, CONTRACT.md). */
  const list =
    isOwner && typeof query?.list === 'string' ? query.list.slice(0, 4000) : '';
  const hrefOpts: RecordHrefOptions = {
    workspaceId,
    ...(sortSpec.explicit
      ? { sort: sortSpec.field, dir: sortSpec.direction }
      : {}),
    ...(list ? { list } : {}),
  };

  const needsProgress =
    tab === 'progress' ||
    tab === 'overview' ||
    (canCoach && tab === 'checkins');

  const [record, progress, checkins, goal, notes, plans] = await Promise.all([
    isOwner
      ? loadOwnerRecord(
          session,
          actor,
          workspaceId,
          clientId,
          list,
          async () => {
            const packs = await loadClientFilterOptions({ workspaceId });
            return packs.status === 'ok'
              ? Object.fromEntries(
                  packs.packages.map((g) => [g.key, g.versionIds]),
                )
              : {};
          },
        )
      : loadClientRecord(session, actor, workspaceId, clientId, 12, {
          field: sortSpec.field,
          direction: sortSpec.direction,
        }),
    needsProgress
      ? readStaffClientProgress(clientContext)
      : Promise.resolve(null),
    canCoach && (tab === 'checkins' || tab === 'overview')
      ? loadClientCheckins(
          session,
          clientContext,
          undefined,
          isTrainer ? 'trainer' : 'owner',
        )
      : Promise.resolve(null),
    readClientGoal(actor, workspaceId, clientId),
    tab === 'notes' ? readClientNotes(clientContext) : Promise.resolve(null),
    canCoach && tab === 'overview'
      ? loadClientPlanSummaries(session, clientContext)
      : Promise.resolve(null),
  ]);

  // S05 (ERR-02): In-scope client already verified via clientContext; distinguish permission denial
  // from privacy-safe 404 and retryable fetch failure.
  if (progress && progress.status === 'not_found') notFound();
  if (
    (progress && progress.status === 'denied') ||
    (notes && notes.status === 'denied') ||
    record.status === 'denied'
  ) {
    return (
      <PermissionDeniedState m={m} locale={locale} workspaceId={workspaceId} />
    );
  }
  if (progress && progress.status !== 'ok')
    throw new Error('Progress unavailable');
  if (notes && notes.status === 'invalid_input') notFound();

  const row = record.status === 'ok' ? record.row : null;
  const selfName = isTrainer
    ? ((await readStaffDisplayNames(session, [actor.userId]))?.[actor.userId] ??
      null)
    : null;
  const name = row ? displayName(row) : null;
  const lifecycle = row ? normalizeLifecycle(row.lifecycleState) : null;
  const okProgress = progress && progress.status === 'ok' ? progress : null;

  const tabs: { id: RecordTab; label: string }[] = [
    { id: 'overview', label: m['s92.rec.tab.overview'] },
    { id: 'notes', label: m['clientNotes.tab'] },
    { id: 'progress', label: m['progress.title'] },
    ...(canCoach
      ? [
          { id: 'checkins' as const, label: m['s92.rec.tab.checkins'] },
          {
            id: 'nutrition' as const,
            label: m['staff.clientDetails.nutrition'],
          },
          { id: 'workout' as const, label: m['staff.clientDetails.workout'] },
        ]
      : []),
    ...(canCoach
      ? [
          {
            id: 'subscription' as const,
            label: locale === 'ar' ? 'الاشتراك' : 'Subscription',
          },
        ]
      : []),
  ];

  const posLabel =
    record.status === 'ok'
      ? m['s92.rec.navPosition']
          .replace('{pos}', String(record.position))
          .replace(
            '{total}',
            `${record.total}${record.hasMoreTotal ? '+' : ''}`,
          )
      : null;

  const phrase = row
    ? expiryPhrase(
        {
          lifecycle: lifecycle!,
          remainingSeconds: row.remainingSeconds,
          elapsedSeconds: row.elapsedSeconds,
        },
        locale,
        {
          expiresIn: m['s100.cl.expiresIn'],
          expiredAgo: m['s100.cl.expiredAgo'],
          expiresToday: m['s100.cl.expiresToday'],
          expiredToday: m['s100.cl.expiredToday'],
        },
      )
    : null;

  const groups =
    record.status === 'ok' && lifecycle
      ? buildGroups({
          m,
          locale,
          record,
          lifecycle,
          goal,
          workspaceId,
          clientId,
          isOwner,
          trainerDisplay: isTrainer
            ? trainerSelfLabel(
                record.row.responsibleTrainerName,
                selfName,
                locale,
              )
            : undefined,
        })
      : null;
  const details = groups ? (
    <RecordRail label={m['s92.rec.details']} groups={groups} />
  ) : (
    <p role="status" className="m-0 text-subheadline text-label-secondary">
      {m['wo.unavailable']}
    </p>
  );

  const neighbour = (dir: 'prev' | 'next') => {
    const target = record.status === 'ok' ? record[dir] : null;
    return target
      ? {
          href: recordHref(target.clientId, tab, hrefOpts),
          label: m[dir === 'prev' ? 's92.rec.prev' : 's92.rec.next'],
        }
      : null;
  };

  const inLab = tab === 'nutrition' || tab === 'workout';
  const header = (
    <>
      {isOwner && <FromList client={clientId} />}
      <ClientHeader
        key={`head-${clientId}`}
        rtl={locale === 'ar'}
        back={{
          href: isOwner
            ? backToList(list, workspaceId, clientId)
            : `/clients?workspace=${encodeURIComponent(workspaceId)}`,
          label: m['s92.rec.back'],
        }}
        name={
          [row?.firstName, row?.lastName].filter(Boolean).join(' ') ||
          (name ?? m['staff.clientDetails.title'])
        }
        username={row?.platformUsername ?? null}
        packageName={row?.packageName ?? null}
        expiry={phrase}
        status={
          lifecycle && lifecycleStatusKey(lifecycle) ? (
            <Pill status={lifecycleStatusKey(lifecycle)}>
              {m[`s92.rec.status.${lifecycle}` as keyof Messages]}
            </Pill>
          ) : null
        }
        action={
          isOwner && lifecycle === 'pending_approval' ? (
            <Link
              href={`/registration-approvals/${clientId}?workspace=${encodeURIComponent(workspaceId)}&from=client`}
              className="inline-flex min-h-[var(--hit-min)] items-center rounded-lg bg-tint-fill px-4 text-subheadline font-semibold text-on-tint no-underline focus-visible:outline-2 focus-visible:outline-ring"
            >
              {m['registrationApproval.review']}
            </Link>
          ) : null
        }
        card={details}
        cardLabel={m['s100.cl.details']}
        prev={neighbour('prev')}
        next={neighbour('next')}
        position={posLabel}
        orderLabel={m['s92.rec.navOrderDefault']}
        compact={
          inLab
            ? {
                active: tab,
                tabsLabel: m['s92.rec.tabs'],
                tabs: tabs.map((t) => ({
                  id: t.id,
                  label: t.label,
                  href: recordHref(clientId, t.id, hrefOpts),
                })),
              }
            : undefined
        }
        tabs={
          <RecordTabs
            label={m['s92.rec.tabs']}
            active={tab}
            items={tabs.map((t) => ({
              id: t.id,
              label: t.label,
              href: recordHref(clientId, t.id, hrefOpts),
            }))}
          />
        }
      />
    </>
  );

  let body: React.ReactNode;
  if (inLab) {
    body = (
      <Suspense fallback={labSkeleton(tab === 'workout')}>
        <ClientPlans
          target={clientContext}
          kind={tab}
          selected={typeof query?.plan === 'string' ? query.plan : undefined}
          request={
            typeof query?.request === 'string' ? query.request : undefined
          }
          locale={locale}
          clientName={
            [row?.firstName, row?.lastName].filter(Boolean).join(' ') ||
            (name ?? '')
          }
        />
      </Suspense>
    );
  } else if (tab === 'notes' && notes) {
    body = (
      <ClientDetailsTabs
        embedded
        clientId={clientId}
        workspaceId={workspaceId}
        actorId={actor.userId}
        role={actor.role}
        locale={locale}
        messages={m}
        notes={notes.status === 'ok' ? notes.notes : []}
        hasMore={notes.status === 'ok' ? notes.hasMore : false}
        status={notes.status === 'ok' ? 'ready' : 'error'}
      />
    );
  } else if (tab === 'progress' && okProgress) {
    body = (
      <ToastProvider dismissLabel={m['toast.dismiss']}>
        <ProgressSection
          m={m}
          locale={locale}
          progress={okProgress}
          readings={await readStaffReadings(clientContext)}
          target={clientContext}
        />
      </ToastProvider>
    );
  } else if (tab === 'subscription' && canCoach) {
    body = (
      <Suspense fallback={<RecordSkeleton label={m['clientNotes.loading']} />}>
        <TrainerSubscriptionTab
          audience={isTrainer ? 'trainer' : 'owner'}
          workspaceId={workspaceId}
          clientId={clientId}
          locale={locale}
          row={row}
          statusLabel={
            lifecycle ? m[`s92.rec.status.${lifecycle}` as keyof Messages] : ''
          }
        />
      </Suspense>
    );
  } else if (tab === 'checkins') {
    body = (
      <>
        {roleHasCapability(actor.role, 'assign_intake_form') ? (
          <IntakeBlock
            session={session}
            m={m}
            locale={locale}
            workspaceId={clientContext.workspaceId}
            clientId={clientId}
          />
        ) : null}
        <CheckinsSection
          session={session}
          m={m}
          locale={locale}
          result={checkins}
          progress={okProgress}
          target={clientContext}
          clientId={clientId}
          hrefOpts={hrefOpts}
        />
      </>
    );
  } else {
    const day = isolatedDateFormat(
      new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'Africa/Cairo',
      }),
      locale,
    );
    const near = goal && goal.status === 'ok' ? goal.nearTermGoal : null;
    body = (
      <Overview
        m={m}
        locale={locale}
        clientId={clientId}
        hrefOpts={hrefOpts}
        isOwner={isOwner}
        subscription={
          row
            ? {
                phrase,
                packageName: row.packageName,
                totalDays: row.purchasedDuration,
                remainingSeconds: row.remainingSeconds,
                expiryDate: row.effectiveExpiry
                  ? day.format(new Date(row.effectiveExpiry))
                  : null,
              }
            : null
        }
        trainerMissing={!!row && !row.responsibleTrainerName}
        trainerName={
          isTrainer
            ? trainerSelfLabel(
                row?.responsibleTrainerName ?? null,
                selfName,
                locale,
              )
            : (row?.responsibleTrainerName ?? null)
        }
        goalLabel={
          goal?.status === 'ok' && goal.goalType
            ? ({
                fat_loss: m['clientGoals.goalType.fatLoss'],
                muscle_gain: m['clientGoals.goalType.muscleGain'],
                maintenance: m['clientGoals.goalType.maintenance'],
              }[goal.goalType as 'fat_loss' | 'muscle_gain' | 'maintenance'] ??
              null)
            : null
        }
        nearGoalText={near && near.status === 'answered' ? near.text : null}
        goalMissing={goal?.status === 'ok' && !goal.goalType}
        plans={plans}
        checkins={checkins?.status === 'ok' ? checkins.rows : null}
        measurements={okProgress?.measurements ?? null}
        activity={
          okProgress
            ? sortTimelineNewestFirst(okProgress.timeline)
                .slice(0, 8)
                .map((e) => ({
                  id: `${e.eventType}:${e.planKind ?? ''}:${e.referenceId}`,
                  label: timelineLabel(e, m),
                  eventType: e.eventType,
                  planKind: e.planKind,
                  iso: e.occurredAt,
                  date: day.format(new Date(e.occurredAt)),
                }))
            : null
        }
        details={details}
      />
    );
  }

  return (
    <main
      className={`mx-auto grid w-full min-w-0 grid-rows-[auto_1fr] ${
        inLab ? '' : 'min-h-[calc(100dvh-var(--record-shell-offset,49px))]'
      }`}
      data-client-record={clientId}
    >
      {isTrainer && row ? (
        <TpRecordVisit
          userId={actor.userId}
          workspaceId={workspaceId}
          clientId={clientId}
          name={
            [row.firstName, row.lastName].filter(Boolean).join(' ') ||
            (name ?? '')
          }
        />
      ) : null}
      <div
        data-client-record-header
        className={
          inLab
            ? 'min-w-0'
            : 'min-w-0 bg-[var(--workspace-canvas,var(--bg-grouped))] px-4 py-[7px] md:px-5'
        }
      >
        {header}
      </div>
      <div
        className={
          tab === 'progress' || tab === 'overview'
            ? 'mx-auto w-full min-w-0 max-w-[1720px] px-4 pb-10 pt-5 md:px-6'
            : 'min-w-0'
        }
        key={clientId}
      >
        {body}
      </div>
    </main>
  );
}

function PermissionDeniedState({
  m,
  locale,
  workspaceId,
}: {
  m: Messages;
  locale: Locale;
  workspaceId: string;
}) {
  return (
    <main className="mx-auto grid w-full min-w-0 max-w-[var(--readable-width)] gap-3 px-4 py-12 md:px-5">
      <h1 className="m-0 text-title-2 font-bold text-label">
        {m['s92.rec.err.permTitle']}
      </h1>
      <p role="alert" className="m-0 text-body text-label-secondary">
        {m['s92.rec.err.perm']}
      </p>
      <div className="pt-2">
        <Link
          href={`/clients?workspace=${encodeURIComponent(workspaceId)}`}
          className="inline-flex min-h-[var(--hit-min)] items-center gap-1 rounded-lg bg-fill-tertiary px-4 text-subheadline font-semibold text-label no-underline hover:bg-fill-secondary focus-visible:outline-2 focus-visible:outline-ring"
        >
          {locale === 'ar' ? (
            <ChevronRight aria-hidden size={14} />
          ) : (
            <ChevronLeft aria-hidden size={14} />
          )}
          {m['s92.rec.back']}
        </Link>
      </div>
    </main>
  );
}

function buildGroups({
  m,
  locale,
  record,
  lifecycle,
  goal,
  workspaceId,
  clientId,
  isOwner,
  trainerDisplay,
}: {
  m: Messages;
  locale: Locale;
  record: Extract<
    Awaited<ReturnType<typeof loadClientRecord>>,
    { status: 'ok' }
  >;
  lifecycle: RecordLifecycle;
  goal: GoalResult | null;
  workspaceId: string;
  clientId: string;
  isOwner: boolean;
  /** Trainer view: self → You, other → anonymous (Decision A). undefined = unchanged. */
  trainerDisplay?: string | null;
}): RailGroup[] {
  const { row, clientCode } = record;
  const none = m['s92.rec.none'];
  const dateFmt = isolatedDateFormat(
    new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Africa/Cairo',
    }),
    locale,
  );
  const fmt = (iso: string | null) =>
    iso ? dateFmt.format(new Date(iso)) : none;
  const copy = (value: string, fieldLabel: string) => ({
    value,
    field: fieldLabel,
    copyLabel: m['s92.rec.copy'],
    copiedLabel: m['s92.rec.copied'],
    failedLabel: m['s92.rec.copyFailed'],
    actionLabel: m['s92.rec.copyLabel'].replace('{field}', fieldLabel),
  });
  const expiryCopy = buildExpiryCopy({
    m,
    lifecycle,
    effectiveExpiry: row.effectiveExpiry,
    resumptionDate: row.resumptionDate,
    remainingSeconds: row.remainingSeconds,
    elapsedSeconds: row.elapsedSeconds,
    fmt,
  });
  const tier = tierStatusKey(row.packageTierRank);
  const goalRow =
    goal && goal.status === 'ok'
      ? {
          key: 'goal',
          label: m['s92.rec.f.goal'],
          value: (
            <GoalInlineEdit
              action={setClientGoalTypeAction}
              workspaceId={workspaceId}
              clientId={clientId}
              goalType={goal.goalType}
              rtl={locale === 'ar'}
              messages={{
                goalType: m['clientGoals.goalType'],
                goalTypes: {
                  fat_loss: m['clientGoals.goalType.fatLoss'],
                  muscle_gain: m['clientGoals.goalType.muscleGain'],
                  maintenance: m['clientGoals.goalType.maintenance'],
                },
                notSet: m['clientGoals.notSet'],
                edit: m['s92.rec.edit'],
                save: m['s92.rec.save'],
                saving: m['s92.rec.saving'],
                saved: m['clientGoals.saved'],
                failed: m['states.error.description'],
              }}
            />
          ),
        }
      : null;
  const fullName = [row.firstName, row.lastName].filter(Boolean).join(' ');
  return [
    {
      id: 'general',
      title: m['s92.rec.group.general'],
      rows: [
        {
          key: 'name',
          label: m['s92.rec.f.name'],
          value: fullName || none,
          muted: !fullName,
        },
        {
          key: 'platform',
          label: m['s92.rec.f.platform'],
          value: row.platformUsername ? (
            <bdi dir="ltr">@{row.platformUsername}</bdi>
          ) : (
            none
          ),
          muted: !row.platformUsername,
          copy: row.platformUsername
            ? copy(row.platformUsername, m['s92.rec.f.platform'])
            : undefined,
        },
        {
          key: 'telegram',
          label: m['s92.rec.f.telegram'],
          value: row.telegramUsername ? (
            <bdi dir="ltr">@{row.telegramUsername}</bdi>
          ) : (
            none
          ),
          muted: !row.telegramUsername,
          copy: row.telegramUsername
            ? copy(row.telegramUsername, m['s92.rec.f.telegram'])
            : undefined,
        },
        {
          key: 'status',
          label: m['s92.rec.f.status'],
          value: (
            <Pill status={lifecycleStatusKey(lifecycle)}>
              {m[`s92.rec.status.${lifecycle}` as keyof Messages]}
            </Pill>
          ),
        },
        ...(goalRow ? [goalRow] : []),
      ],
    },
    {
      id: 'package',
      title: m['s92.rec.group.package'],
      rows: [
        {
          key: 'package',
          label: m['s92.rec.f.package'],
          value: row.packageName ? (
            tier ? (
              <StatusPill status={tier}>
                <bdi dir="ltr">{row.packageName}</bdi>
              </StatusPill>
            ) : (
              <bdi dir="ltr">{row.packageName}</bdi>
            )
          ) : (
            none
          ),
          muted: !row.packageName,
        },
        {
          key: 'duration',
          label: m['s92.rec.f.duration'],
          value: row.purchasedDuration
            ? m['s92.rec.durationDays'].replace(
                '{n}',
                String(row.purchasedDuration),
              )
            : none,
          muted: !row.purchasedDuration,
        },
        {
          key: 'expiry',
          label: m['s92.rec.f.expiry'],
          value: expiryCopy ? (
            <ExpiryStatus
              lifecycle={lifecycle}
              copy={expiryCopy}
              rtl={locale === 'ar'}
            />
          ) : (
            none
          ),
          muted: !expiryCopy,
        },
      ],
    },
    {
      id: 'trainer',
      title: m['s92.rec.group.trainer'],
      rows: [
        {
          key: 'trainer',
          label: m['s92.rec.f.trainer'],
          value:
            (trainerDisplay === undefined
              ? row.responsibleTrainerName
              : trainerDisplay) ?? none,
          muted: !row.responsibleTrainerName,
        },
      ],
    },
    {
      id: 'system',
      title: m['s92.rec.group.system'],
      rows: [
        ...(isOwner
          ? [
              {
                key: 'code',
                label: m['s92.rec.f.code'],
                value: clientCode ? <bdi dir="ltr">{clientCode}</bdi> : none,
                muted: !clientCode,
                copy: clientCode
                  ? copy(clientCode, m['s92.rec.f.code'])
                  : undefined,
              },
            ]
          : []),
        {
          key: 'joined',
          label: m['s92.rec.f.joined'],
          value: <bdi dir="ltr">{fmt(row.joinedAt)}</bdi>,
        },
      ],
    },
  ];
}

function ProgressSection({
  m,
  locale,
  progress,
  readings,
  target,
}: {
  m: Messages;
  locale: Locale;
  progress: OkProgress;
  /** Null: it could not be read. The readings themselves are there all the same. */
  readings: StaffReadings | null;
  target: { workspaceId: string; clientId: string };
}) {
  const correctionLabels = {
    edit: m['progress.measurement.edit'],
    confirm: m['dialog.confirm'],
    cancel: m['dialog.cancel'],
    saved: m['toast.success'],
    failed: m['states.error.description'],
  };
  const byId = new Map(progress.measurements.map((x) => [x.id, x]));
  const series = buildSeries(progress.measurements).map((s) => {
    const sample = byId.get(s.points[0]!.id)!;
    return {
      key: s.key,
      type: s.type,
      points: s.points,
      name: sample.label ? sample.label[locale] : sample.measurementType,
      unit: locale === 'en' ? s.unitEn : s.unitAr,
    };
  });
  const rowActions: Record<string, React.ReactNode> = {};
  for (const x of progress.measurements) {
    rowActions[x.id] = (
      <MeasurementCorrection
        workspaceId={target.workspaceId}
        clientId={target.clientId}
        measurementId={x.id}
        value={x.value}
        updatedAt={x.updatedAt}
        fieldLabel={measurementFieldLabel(x, locale)}
        labels={correctionLabels}
        variant="record"
        correct={correctMeasurementAction}
      />
    );
  }
  const loc = locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en';
  const monthFmt = new Intl.DateTimeFormat(loc, {
    month: 'short',
    timeZone: 'UTC',
  });
  const dateFmt = isolatedDateFormat(
    new Intl.DateTimeFormat(loc, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Africa/Cairo',
    }),
    locale,
  );
  const story: Record<string, string[]> = {};
  for (const x of readings?.story ?? []) {
    const by = x.client
      ? m['s92.rec.progress.byClient']
      : (x.by ?? m['s92.rec.progress.bySomeone']);
    (story[x.id] ??= []).push(
      m[
        x.kind === 'added'
          ? 's92.rec.progress.added'
          : 's92.rec.progress.changed'
      ]
        .replace('{n}', () => String(x.was ?? ''))
        .replace('{who}', () => `\u2068${by}\u2069`)
        .replace('{date}', () => dateFmt.format(new Date(x.at))),
    );
  }
  const sortedTimeline = sortTimelineNewestFirst(progress.timeline).slice(0, 8);
  return (
    <ProgressPanel
      series={series}
      allEntries={progress.measurements}
      locale={locale}
      nowIso={new Date().toISOString()}
      rowActions={rowActions}
      story={story}
      addAction={
        readings?.asked.length ? (
          <StaffMeasurementAdd
            workspaceId={target.workspaceId}
            clientId={target.clientId}
            today={readings.today}
            types={readings.asked.map((x) => ({
              id: x.id,
              name: x.label ? x.label[locale] : x.id,
              unit: locale === 'en' ? x.unitEn : x.unitAr,
              min: x.min,
              max: x.max,
            }))}
            labels={{
              add: m['progress.measurement.add'],
              what: m['s92.rec.progress.metric'],
              range: m['s92.rec.progress.between'],
              value: m['progress.measurement.value'],
              date: m['progress.measurement.date'],
              save: m['progress.measurement.save'],
              cancel: m['dialog.cancel'],
              saved: m['progress.measurement.saved'],
              duplicate: m['progress.measurement.duplicateSameDay'],
              failed: m['states.error.description'],
            }}
            record={addMeasurementAction}
          />
        ) : null
      }
      timeline={sortedTimeline.map((e) => ({
        id: `${e.eventType}:${e.planKind ?? ''}:${e.referenceId}`,
        label: timelineLabel(e, m),
        date: dateFmt.format(new Date(e.occurredAt)),
      }))}
      copy={{
        title: m['timeline.title'],
        range: m['s92.rec.progress.range'],
        from: m['s92.rec.progress.from'],
        to: m['s92.rec.progress.to'],
        clearDates: m['s92.rec.progress.clearDates'],
        prevMonth: m['s92.rec.progress.prevMonth'],
        nextMonth: m['s92.rec.progress.nextMonth'],
        ranges: {
          '7': m['s92.rec.progress.range.7'],
          '30': m['s92.rec.progress.range.30'],
          '90': m['s92.rec.progress.range.90'],
          all: m['s92.rec.progress.range.all'],
        },
        metric: m['s92.rec.progress.metric'],
        latest: m['s92.rec.progress.latest'],
        change: m['s92.rec.progress.change'],
        noChange: m['s92.rec.progress.noChange'],
        entries: m['s92.rec.progress.entries'],
        changeSub: m['s100.cl.pr.changeSub'],
        entriesSub: m['s100.cl.pr.entriesSub'],
        vsPrev: m['s100.cl.pr.vsPrev'],
        last12: m['s100.cl.pr.last12'],
        perMonth: m['s100.cl.pr.perMonth'],
        scopeMonthly: m['s92.rec.progress.scopeMonthly'],
        scopeLatest: m['s92.rec.progress.scopeLatest'],
        colDate: m['s92.rec.progress.colDate'],
        colValue: m['s92.rec.progress.colValue'],
        colSource: m['s100.cl.pr.source'],
        sources: {
          checkin: m['s100.cl.pr.sourceCheckin'],
          manual: m['s100.cl.pr.sourceManual'],
        },
        colUnit: m['s92.rec.progress.colUnit'],
        chart: m['s92.rec.progress.chart'],
        empty: m['s92.rec.progress.empty'],
        emptyRange: m['s92.rec.progress.emptyRange'],
        measurements: m['s100.cl.pr.history'],
        heroCopy: m['s92.rec.progress.heroCopy'],
        months: Array.from({ length: 12 }, (_, i) =>
          monthFmt.format(new Date(Date.UTC(2026, i, 1))),
        ),
      }}
    />
  );
}

/** ARCH-003: staff select this client's intake form (approved clients awaiting activation included). */
async function IntakeBlock({
  session,
  m,
  locale,
  workspaceId,
  clientId,
}: {
  session: NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;
  m: Messages;
  locale: Locale;
  workspaceId: string;
  clientId: string;
}) {
  let forms: IntakeFormOption[] = [];
  let hasPublishedForms = false;
  const [snapshot, intake] = await Promise.all([
    createPersistedFormsStaffAdapter(session, workspaceId)
      .load()
      .catch(() => null),
    readIntakeSelection(session, workspaceId, clientId),
  ]);
  if (snapshot && intake.status === 'ok') {
    hasPublishedForms = snapshot.forms.some(
      (form) => form.status === 'published',
    );
    forms = snapshot.forms.flatMap((form) => {
      const version = intake.assignable.find(
        (candidate) =>
          candidate.formId === form.id &&
          candidate.versionNumber === form.revision,
      );
      return form.status === 'published' && version
        ? [{ id: form.id, title: form.title, revision: version.versionNumber }]
        : [];
    });
  }
  const states = [
    'none',
    'assigned',
    'waiting_for_approval',
    'conflict',
    'not_found',
    'unavailable',
  ] as const;
  return (
    <IntakeSelection
      workspaceId={workspaceId}
      clientId={clientId}
      forms={forms}
      hasPublishedForms={hasPublishedForms}
      initialSelection={intake.status === 'ok' ? intake.selection : null}
      locale={locale}
      select={selectIntakeFormAction}
      copy={{
        title: m['intake.sel.title'],
        hint: m['intake.sel.hint'],
        label: m['intake.sel.label'],
        placeholder: m['intake.sel.placeholder'],
        close: m['intake.sel.close'],
        submit: m['intake.sel.submit'],
        pending: m['intake.sel.pending'],
        noForms: m['intake.sel.noForms'],
        staleTerms: m['intake.sel.staleTerms'],
        state: Object.fromEntries(
          states.map((s) => [s, m[`intake.sel.state.${s}`]]),
        ) as IntakeSelectionCopy['state'],
      }}
    />
  );
}

async function CheckinsSection({
  session,
  m,
  locale,
  result,
  progress,
  target,
  clientId,
  hrefOpts,
}: {
  session: NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;
  m: Messages;
  locale: Locale;
  result: Awaited<ReturnType<typeof loadClientCheckins>> | null;
  progress: OkProgress | null;
  target: { workspaceId: string; clientId: string };
  clientId: string;
  hrefOpts: RecordHrefOptions;
}) {
  const href = recordHref(clientId, 'checkins', hrefOpts);
  if (!result || result.status !== 'ok')
    return (
      <div role="alert" className="grid gap-2 py-4">
        <p className="m-0 text-body text-label">
          {
            m[
              result?.status === 'denied'
                ? 'workforce.checkin.denied'
                : 'workforce.checkin.loadError'
            ]
          }
        </p>
        <Link
          href={href}
          className="inline-flex min-h-[var(--hit-min)] w-fit items-center rounded-lg bg-fill-tertiary px-4 text-subheadline font-semibold text-label no-underline focus-visible:outline-2 focus-visible:outline-ring"
        >
          {m['states.retry']}
        </Link>
      </div>
    );
  const numFmt = new Intl.NumberFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en',
    { maximumFractionDigits: 2 },
  );
  const measurements = (progress?.measurements ?? []).map((x) => ({
    id: x.id,
    label: x.label ? x.label[locale] : x.measurementType,
    value: numFmt.format(x.value),
    unit: locale === 'en' ? x.unitEn : x.unitAr,
    recordedOn: x.recordedOn,
  }));
  const forms = await loadCheckinForms(
    session,
    target.workspaceId,
    result.rows.map((row) => row.assignmentId),
    locale,
  );
  const renderAction: Record<string, React.ReactNode> = {};
  for (const row of result.rows)
    renderAction[row.assignmentId] = (
      <FollowupButton
        workspaceId={target.workspaceId}
        assignmentId={row.assignmentId}
        status={row.followupStatus}
        locale={locale}
      />
    );
  return (
    <CheckinsPanel
      rows={result.rows}
      measurements={measurements}
      locale={locale}
      capped={result.capped}
      renderAction={renderAction}
      forms={forms}
      formsLink={
        <Link
          href={`/forms?workspace=${encodeURIComponent(target.workspaceId)}`}
          className="text-tint-text underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
        >
          {m['wo.forms']}
        </Link>
      }
      formsNote={m['s92.rec.checkins.formsNote']}
      copy={{
        compare: {
          on: m['s100.cl.compare'],
          off: m['s100.cl.compareOff'],
          none: m['s100.cl.compareNone'],
          differentForm: m['s100.cl.compareDifferentForm'],
          version: m['s100.cl.compareVersion'],
          changed: m['s100.cl.stateChanged'],
          unchanged: m['s100.cl.stateUnchanged'],
          new: m['s100.cl.stateNew'],
          removed: m['s100.cl.stateRemoved'],
          missing: m['s100.cl.stateMissing'],
          thisCheckin: m['s100.cl.thisCheckin'],
          previous: m['s100.cl.previousCheckin'],
          noAnswer: m['s100.cl.noAnswer'],
          typeChanged: m['s100.cl.typeChanged'],
        },
        title: m['s92.rec.checkins.title'],
        period: m['s92.rec.checkins.period'],
        needsAction: m['s100.cl.ci.needsAction'],
        history: m['s100.cl.ci.history'],
        fieldLabels: {
          bodyWeight: m['s100.cl.ci.f.bodyWeight'],
          waist: m['s100.cl.ci.f.waist'],
          dietAdherence: m['s100.cl.ci.f.dietAdherence'],
          workoutAdherence: m['s100.cl.ci.f.workoutAdherence'],
        },
        list: m['s92.rec.checkins.list'],
        pick: m['s92.rec.checkins.pick'],
        scheduled: m['s92.rec.checkins.scheduled'],
        submitted: m['s92.rec.checkins.submitted'],
        due: m['s92.rec.checkins.due'],
        reviewedAt: m['workforce.checkin.column.followedUpAt'],
        answers: m['s92.rec.checkins.answers'],
        notSubmitted: m['s92.rec.checkins.notSubmitted'],
        measurements: m['s92.rec.checkins.measurements'],
        noMeasurements: m['s92.rec.checkins.noMeasurements'],
        capped: m['s92.rec.checkins.capped'],
        empty: m['s92.rec.checkins.emptyTitle'],
        emptyDescription: m['s92.rec.checkins.emptyDescription'],
        review: m['s92.rec.checkins.review'],
        reviewedLate: m['s95.ci.st.late'],
        state: {
          reviewed: m['workforce.checkin.followStatus.followedUp'],
          pending: m['workforce.checkin.followStatus.pending'],
          late: m['workforce.checkin.followStatus.late'],
          disputed: m['workforce.checkin.followStatus.disputed'],
          none: '',
        },
        form: {
          Scheduled: m['workforce.checkin.formStatus.scheduled'],
          'Awaiting Client': m['workforce.checkin.formStatus.awaitingClient'],
          'Client Overdue': m['workforce.checkin.formStatus.clientOverdue'],
          Submitted: m['workforce.checkin.formStatus.submitted'],
        },
      }}
    />
  );
}

/** Trainer view of the responsible trainer: self → "You", someone else → anonymous (Decision A). */
function trainerSelfLabel(
  responsible: string | null,
  selfName: string | null,
  locale: Locale,
): string | null {
  if (!responsible) return null;
  if (selfName && responsible.trim() === selfName.trim())
    return locale === 'ar' ? 'إنت' : 'You';
  return locale === 'ar' ? 'مدرب تاني' : 'Another trainer';
}
