import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { Salad } from 'lucide-react';
import { requireActor } from '../../../../lib/auth/actor';
import {
  readClientNutritionPlan,
  readClientPortalOverview,
  readClientPortalPlan,
} from '../../../../lib/client-access/portal';
import { readClientNotices } from '../../../../lib/client-access/notices';
import { parseRevisionParam } from '../../../../lib/client-access/portal-projection';
import { resolveClientBrand } from '../../../../lib/client-portal/brand';
import { cpCopy } from '../../../../lib/client-portal/copy';
import { nutritionView } from '../../../../lib/client-portal/nutrition';
import {
  latestPlan,
  NUTRITION_HREF,
  unreadCount,
} from '../../../../lib/client-portal/today';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n';
import { listOwnFoodReplacementRequests } from '../../../../lib/progress-coaching/food-replacement/lifecycle';
import { BrandScope } from '../../../../components/ui/BrandScope';
import { CpRoot } from '../../../../components/cp/core/CpRoot';
import { ClientShell } from '../../../../components/cp/shell/ClientShell';
import { NutritionReader } from '../../../../components/cp/plans/NutritionReader';
import { PlanHeader } from '../../../../components/cp/plans/PlanHeader';
import { PlanState } from '../../../../components/cp/plans/PlanState';
import styles from '../../../../components/cp/plans/PlanPage.module.css';

export const dynamic = 'force-dynamic';

/**
 * P7-4 — the client's current nutrition plan (Plan-mode tab) with inline food
 * alternatives. Reads through the same client-wall RPCs as /plans/[planId]
 * (kept for links/exports); swaps and requests go through the existing F18/F23
 * routes, which re-check client, subscription and plan ownership.
 */
export default async function ClientNutritionPage({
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
        <ClientShell locale={locale} active="nutrition" unread={unread}>
          {body}
        </ClientShell>
      </CpRoot>
    </BrandScope>
  );
  const restricted = () =>
    frame(
      <PlanState
        locale={locale}
        kind="restricted"
        restrictedMessage={m['client.portal.restricted']}
      />,
    );

  if (overview.status === 'restricted') return restricted();
  const nutrition = latestPlan(overview.plans, 'nutrition');
  // Not delivered yet: Today owns the kitchen hand-off.
  if (!nutrition) redirect('/home');

  const result = await readClientPortalPlan(nutrition.planId, revision);
  if (result.status === 'not_found') notFound();
  if (result.status === 'restricted') return restricted();
  if (result.status === 'denied')
    return frame(<PlanState locale={locale} kind="error" />);

  const [plan, requests] = await Promise.all([
    readClientNutritionPlan(nutrition.planId, result.plan.revisionNumber),
    listOwnFoodReplacementRequests(),
  ]);
  if (plan.status === 'restricted') return restricted();
  if (plan.status !== 'ok')
    return frame(<PlanState locale={locale} kind="error" />);

  const view = nutritionView(
    plan.projection,
    requests.status === 'ok' ? requests.requests : [],
  );
  const latest = Math.max(
    result.plan.revisionNumber,
    ...result.revisions.map((r) => r.revisionNumber),
  );
  const isLatest = result.plan.revisionNumber === latest;
  const title = view.title
    ? locale === 'ar'
      ? view.title.ar
      : view.title.en
    : '';
  return frame(
    <div className={styles.page} data-testid="client-nutrition-plan">
      <PlanHeader
        locale={locale}
        basePath={NUTRITION_HREF}
        eyebrow={t('today.nutrition.title')}
        title={title.trim() || t('today.nutrition.title')}
        icon={<Salad size={16} />}
        planId={nutrition.planId}
        revisionNumber={result.plan.revisionNumber}
        publishedAt={result.plan.publishedAt}
        revisions={result.revisions}
        notes={view.days.length === 0 && view.notes?.trim() ? [view.notes] : []}
        labels={{
          pdf: m['client.portal.exportPdf'],
          excel: m['client.portal.exportExcel'],
        }}
      />
      <NutritionReader locale={locale} view={view} canEdit={isLatest} />
    </div>,
  );
}
