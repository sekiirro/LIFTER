import { cookies } from 'next/headers';
import { Salad } from 'lucide-react';
import { PreviewFrame } from '../../../../../components/cp/preview/PreviewFrame';
import { ClientShell } from '../../../../../components/cp/shell/ClientShell';
import { NutritionReader } from '../../../../../components/cp/plans/NutritionReader';
import { PlanHeader } from '../../../../../components/cp/plans/PlanHeader';
import { PlanState } from '../../../../../components/cp/plans/PlanState';
import styles from '../../../../../components/cp/plans/PlanPage.module.css';
import { cpCopy } from '../../../../../lib/client-portal/copy';
import { nutritionView } from '../../../../../lib/client-portal/nutrition';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n';
import { PLAN_ID, showcaseProjection, showcaseRequests } from './fixture';

export const dynamic = 'force-dynamic';

const REVISIONS = [
  { revisionNumber: 1, publishedAt: '2026-11-22T10:00:00Z' },
  { revisionNumber: 2, publishedAt: '2026-12-06T09:00:00Z' },
];
const STATES = [
  'plan',
  'swapped',
  'request-open',
  'request-rejected',
  'older-version',
  'restricted',
  'error',
] as const;

/** Showcase only — demo mode: swaps and requests resolve locally, no network, no real data. */
export default async function NutritionShowcasePage({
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
  else {
    const projection = showcaseProjection(older ? 1 : 2, active === 'swapped');
    const requests = showcaseRequests(
      active === 'request-open'
        ? 'open'
        : active === 'request-rejected'
          ? 'rejected'
          : 'none',
    );
    const view = nutritionView(projection, requests);
    const rev = REVISIONS[older ? 0 : 1]!;
    body = (
      <div className={styles.page}>
        <PlanHeader
          locale={locale}
          basePath="/showcase/client/nutrition"
          eyebrow={t('today.nutrition.title')}
          title={locale === 'ar' ? view.title!.ar : view.title!.en}
          icon={<Salad size={16} />}
          planId={PLAN_ID}
          revisionNumber={rev.revisionNumber}
          publishedAt={rev.publishedAt}
          revisions={REVISIONS}
          notes={view.notes ? [view.notes] : []}
          labels={{
            pdf: m['client.portal.exportPdf'],
            excel: m['client.portal.exportExcel'],
          }}
        />
        <NutritionReader
          locale={locale}
          view={view}
          canEdit={!older}
          mode="demo"
        />
      </div>
    );
  }
  return (
    <PreviewFrame
      title="Nutrition"
      banner={t('preview.banner')}
      basePath="/showcase/client/nutrition"
      states={STATES.map((id) => ({ id, label: id }))}
      active={active}
      brand={brand}
    >
      <ClientShell
        locale={locale}
        active="nutrition"
        unread={2}
        workspaceName="Iron Temple Gym"
      >
        {body}
      </ClientShell>
    </PreviewFrame>
  );
}
