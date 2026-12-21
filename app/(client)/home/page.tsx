import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { requireActor } from '../../../lib/auth/actor';
import {
  readClientPortalOverview,
  readClientNutritionPlan,
} from '../../../lib/client-access/portal';
import { readClientNotices } from '../../../lib/client-access/notices';
import { getClientSelfStatus } from '../../../lib/client-access/status';
import { approvedAssignmentDestination } from '../../../lib/client-access/routes';
import { readPendingIntakeAssignmentId } from '../../../lib/client-portal/intake';
import { resolveClientBrand } from '../../../lib/client-portal/brand';
import { kitchenStatusFromPreparation } from '../../../lib/client-portal/projections';
import {
  readPlanPreparationStatus,
  readSupportContact,
} from '../../../lib/client-portal/reads';
import {
  journeyState,
  latestPlan,
  perDayMacros,
  progressHighlight,
  todayActions,
  todayBase,
  todayWorkout,
  unreadCount,
  NUTRITION_HREF,
  WORKOUT_HREF,
  type TodayModel,
} from '../../../lib/client-portal/today';
import { LOCALE_COOKIE, parseLocale } from '../../../lib/design/preferences';
import { getMessages } from '../../../lib/i18n';
import { readClientSelfProgress } from '../../../lib/progress-coaching/service';
import { createSessionClient } from '../../../lib/supabase/server';
import { readClientWorkoutView } from '../../../lib/workout-planner/client-export';
import { BrandScope } from '../../../components/ui/BrandScope';
import { CpRoot } from '../../../components/cp/core/CpRoot';
import { JourneyHeader } from '../../../components/cp/core/JourneyHeader';
import { KitchenExperience } from '../../../components/cp/kitchen/KitchenExperience';
import { AccountMenu } from '../../../components/cp/shell/AccountMenu';
import {
  ClientShell,
  accountMenuLabels,
} from '../../../components/cp/shell/ClientShell';
import { PlansReadyMoment } from '../../../components/cp/today/PlansReadyMoment';
import { TodayUnavailable } from '../../../components/cp/today/TodayUnavailable';
import { TodayView } from '../../../components/cp/today/TodayView';

export const dynamic = 'force-dynamic';

/**
 * P7-2 — client "Today" (D-TODAY-1). Journey hand-off first: a pending intake
 * goes to its form; no plans → the kitchen; one plan → the partial kitchen.
 * With both plans (or restricted access) the client lands in Plan mode.
 */
export default async function ClientHomePage() {
  const actor = await requireActor();
  if (actor.role !== null) notFound();
  const [store, overview, notices, brand, pendingIntake] = await Promise.all([
    cookies(),
    readClientPortalOverview(),
    readClientNotices(),
    resolveClientBrand(),
    readPendingIntakeAssignmentId(),
  ]);
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const destination = approvedAssignmentDestination(pendingIntake);
  if (destination) redirect(destination);

  if (overview.status === 'denied') {
    // A registrant still awaiting (or refused) approval belongs on the status page.
    const self = await getClientSelfStatus();
    if (self.status === 'workspace_suspended') redirect('/account/status');
    if (self.status === 'ok' && self.approval_state !== 'approved')
      redirect('/account/status');
    return (
      <BrandScope
        color={brand.color}
        cornerStyle={brand.cornerStyle}
        backgroundTone={brand.backgroundTone}
      >
        <CpRoot>
          <TodayUnavailable locale={locale} />
        </CpRoot>
      </BrandScope>
    );
  }

  const now = new Date();
  const base = todayBase(now, overview.subscription);
  const plans = overview.status === 'ok' ? overview.plans : [];
  const journey = journeyState(base.access, plans, overview.subscription);

  if (journey.kind !== 'plan') {
    // CP-BG-01..03: server-owned preparation status + coach contact (null → honest fallback).
    const [preparation, contact] = await Promise.all([
      readPlanPreparationStatus(),
      readSupportContact(),
    ]);
    return (
      <BrandScope
        color={brand.color}
        cornerStyle={brand.cornerStyle}
        backgroundTone={brand.backgroundTone}
      >
        <CpRoot>
          <KitchenExperience
            locale={locale}
            now={now.toISOString()}
            status={kitchenStatusFromPreparation(preparation, plans)}
            contact={contact}
            header={
              <JourneyHeader
                end={<AccountMenu labels={accountMenuLabels(locale)} />}
              />
            }
            workoutHref={WORKOUT_HREF}
            nutritionHref={NUTRITION_HREF}
          />
        </CpRoot>
      </BrandScope>
    );
  }

  const workoutPlan =
    base.access === 'granted' ? latestPlan(plans, 'workout') : null;
  const nutritionPlan =
    base.access === 'granted' ? latestPlan(plans, 'nutrition') : null;
  const sessionClient = workoutPlan ? await createSessionClient() : null;
  const [workoutView, nutritionView, progress] = await Promise.all([
    workoutPlan && sessionClient
      ? readClientWorkoutView(sessionClient, {
          planId: workoutPlan.planId,
          revisionNumber: null,
          locale,
        })
      : null,
    nutritionPlan ? readClientNutritionPlan(nutritionPlan.planId, null) : null,
    base.access === 'granted' ? readClientSelfProgress() : null,
  ]);

  const macros =
    nutritionView?.status === 'ok'
      ? perDayMacros(
          nutritionView.projection.selectedValues ??
            nutritionView.projection.content.computedValues,
        )
      : { perDay: null, dayCount: 0 };
  const milestones = overview.status === 'ok' ? overview.milestones : {};
  const plansReadyKey =
    workoutPlan && nutritionPlan
      ? `${workoutPlan.planId}:${nutritionPlan.planId}`
      : '';
  const noticeList = notices.status === 'ok' ? notices.notices : [];
  const model: TodayModel = {
    ...base,
    displayName: overview.status === 'ok' ? overview.displayName : null,
    workout: workoutPlan
      ? todayWorkout(
          workoutPlan,
          workoutView?.status === 'ok' ? workoutView.payload.days : null,
        )
      : null,
    nutrition: nutritionPlan
      ? {
          revision: nutritionPlan.revisionNumber,
          publishedAt: nutritionPlan.publishedAt,
          ...macros,
        }
      : null,
    progress:
      progress?.status === 'ok' && progress.measurementsVisible
        ? progressHighlight(progress.measurements)
        : null,
    actions: todayActions(noticeList, 3, base.subscription),
  };

  return (
    <BrandScope
      color={brand.color}
      cornerStyle={brand.cornerStyle}
      backgroundTone={brand.backgroundTone}
    >
      <CpRoot>
        <ClientShell
          locale={locale}
          active="today"
          unread={unreadCount(noticeList)}
          tour="auto"
          tourSeen={milestones.tour_v1?.value === 'done'}
          plansAvailable={base.access === 'granted'}
        >
          <TodayView
            locale={locale}
            model={model}
            messages={getMessages(locale)}
          />
        </ClientShell>
        {workoutPlan && nutritionPlan ? (
          <PlansReadyMoment
            locale={locale}
            seenKey={plansReadyKey}
            serverSeen={milestones.plans_ready?.value === plansReadyKey}
          />
        ) : null}
      </CpRoot>
    </BrandScope>
  );
}
