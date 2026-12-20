import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { Dumbbell } from 'lucide-react';
import { requireActor } from '../../../../lib/auth/actor';
import {
  readClientPortalOverview,
  readClientPortalPlan,
} from '../../../../lib/client-access/portal';
import { readClientNotices } from '../../../../lib/client-access/notices';
import { parseRevisionParam } from '../../../../lib/client-access/portal-projection';
import { resolveClientBrand } from '../../../../lib/client-portal/brand';
import { cpCopy } from '../../../../lib/client-portal/copy';
import {
  latestPlan,
  unreadCount,
  WORKOUT_HREF,
} from '../../../../lib/client-portal/today';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n';
import { createSessionClient } from '../../../../lib/supabase/server';
import { readClientWorkoutView } from '../../../../lib/workout-planner/client-export';
import { BrandScope } from '../../../../components/ui/BrandScope';
import { CpRoot } from '../../../../components/cp/core/CpRoot';
import { ClientShell } from '../../../../components/cp/shell/ClientShell';
import { PlanHeader } from '../../../../components/cp/plans/PlanHeader';
import { PlanState } from '../../../../components/cp/plans/PlanState';
import { WorkoutReader } from '../../../../components/cp/plans/WorkoutReader';
import { workoutLabels } from '../../../../components/cp/plans/labels';
import styles from '../../../../components/cp/plans/PlanPage.module.css';

export const dynamic = 'force-dynamic';

/**
 * P7-3 — the client's current workout plan (Plan-mode tab). Resolves the
 * newest delivered workout plan from the overview, then reads it through the
 * same client-wall RPCs as /plans/[planId] (which stays for links/exports).
 */
export default async function ClientWorkoutPage({
  searchParams,
}: {
  searchParams: Promise<{ revision?: string | string[] }>;
}) {
  const actor = await requireActor();
  if (actor.role !== null) notFound();
  const [query, store, overview, notices, brand] = await Promise.all([
    searchParams,
    cookies(),
    readClientPortalOverview(),
    readClientNotices(),
    resolveClientBrand(),
  ]);
  const revision = parseRevisionParam(query.revision);
  if (revision === 'invalid') notFound();
  if (overview.status === 'denied') redirect('/home');
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  const t = cpCopy(locale);
  const unread = notices.status === 'ok' ? unreadCount(notices.notices) : 0;
  const frame = (body: ReactNode) => (
    <BrandScope
      color={brand.color}
      cornerStyle={brand.cornerStyle}
      backgroundTone={brand.backgroundTone}
    >
      <CpRoot>
        <ClientShell locale={locale} active="workout" unread={unread}>
          {body}
        </ClientShell>
      </CpRoot>
    </BrandScope>
  );

  if (overview.status === 'restricted')
    return frame(
      <PlanState
        locale={locale}
        kind="restricted"
        restrictedMessage={m['client.portal.restricted']}
      />,
    );
  const workout = latestPlan(overview.plans, 'workout');
  // Not delivered yet: Today owns the kitchen hand-off.
  if (!workout) redirect('/home');

  const result = await readClientPortalPlan(workout.planId, revision);
  if (result.status === 'not_found') notFound();
  if (result.status === 'restricted')
    return frame(
      <PlanState
        locale={locale}
        kind="restricted"
        restrictedMessage={m['client.portal.restricted']}
      />,
    );
  if (result.status === 'denied')
    return frame(<PlanState locale={locale} kind="error" />);

  const client = await createSessionClient();
  const view = client
    ? await readClientWorkoutView(client, {
        planId: workout.planId,
        revisionNumber: result.plan.revisionNumber,
        locale,
      })
    : ({ status: 'denied' } as const);
  if (view.status !== 'ok')
    return frame(<PlanState locale={locale} kind="error" />);

  const { payload } = view;
  const title =
    payload.planTitle && payload.planTitle !== m['workout.export.plan']
      ? payload.planTitle
      : t('today.workout.title');
  const notes = [payload.planNotes, payload.documentNotes].filter(
    (n): n is string => Boolean(n && n.trim()),
  );
  return frame(
    <div className={styles.page} data-testid="client-workout-plan">
      <PlanHeader
        locale={locale}
        basePath={WORKOUT_HREF}
        eyebrow={t('today.workout.title')}
        title={title}
        icon={<Dumbbell size={16} />}
        planId={workout.planId}
        revisionNumber={result.plan.revisionNumber}
        publishedAt={result.plan.publishedAt}
        revisions={result.revisions}
        notes={notes}
        labels={{
          pdf: m['client.portal.exportPdf'],
          excel: m['client.portal.exportExcel'],
        }}
      />
      <WorkoutReader
        locale={locale}
        payload={payload}
        labels={workoutLabels(m)}
      />
    </div>,
  );
}
