import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { requireActor } from '../../../../lib/auth/actor';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n/index';
import { createSessionClient } from '../../../../lib/supabase/server';
import { ensureRequestedWorkspace } from '../../../../lib/workspaces/switcher';
import {
  getPackageCommissionReport,
  getPackageInstallmentReport,
  getPackageMonthlyCollections,
  getPlatformAggregateReport,
  getWorkspaceDrilldownRows,
} from '../../../../lib/packages/reporting';
import { formatMinorUnits } from '../../../../lib/packages/money';
import { validateReportsPagerInput } from '../../../../lib/packages/report-pager';
import { PermissionDenied } from '../../../../components/shell/wo/states';
import { buttonVariants } from '../../../../components/ds/Button';
import { AlertNotification } from '../../../../components/ui/AlertNotification';
import { EmptyState } from '../../../../components/ui/States';
import {
  ReportsView,
  type ReportPackage,
  type ReportsData,
  type PlatformData,
  type DrilldownData,
} from '../../reports/ReportsView';
import { ReportsBoard } from '../../../../components/reports-wo/ReportsBoard';
import { loadOwnerBoard } from '../../../../components/reports-wo/load';
import { PlatformReports } from '../../../../components/po/reports/PlatformReports';
import { buildPlatformReport } from '../../../../lib/platform-owner/reports';

type Search = {
  workspace?: string | string[];
  month?: string | string[];
  breakdown?: string | string[];
  drilldown?: string | string[];
  cursor_recorded_at?: string | string[];
  cursor_event_id?: string | string[];
  cursor_history?: string | string[];
};

function cairoMonth() {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  return `${year}-${month}`;
}

function validMonth(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

function formatConvertedTotal(value: string, locale: 'ar' | 'en') {
  if (value === '0') {
    const amount = new Intl.NumberFormat(
      locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en',
      {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      },
    ).format(0);
    const text = `${amount} EGP`;
    return locale === 'ar' ? `\u2068${text}\u2069` : text;
  }
  return formatMinorUnits(value, 'EGP', locale);
}

function denied(locale: 'ar' | 'en', message: string) {
  return (
    <main
      className="mx-auto grid w-full max-w-5xl gap-4 px-4 pt-6 sm:px-6"
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
    >
      <PermissionDenied title={message} />
    </main>
  );
}

function loadFailure(
  locale: 'ar' | 'en',
  title: string,
  message: string,
  retry: string,
) {
  return (
    <main
      className="mx-auto grid w-full max-w-5xl justify-items-start gap-4 px-4 pt-6 sm:px-6"
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
    >
      <h1 className="m-0 text-title-1 text-label">{title}</h1>
      <AlertNotification tone="error" title={message} dismissible={false} />
      <a
        href="/reports"
        className={buttonVariants({
          variant: 'gray',
          size: 'lg',
          className: 'max-lg:min-h-11',
        })}
      >
        {retry}
      </a>
    </main>
  );
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const actor = await requireActor();
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);

  // This wall precedes workspace reads, package reads, and every reporting RPC.
  if (actor.role !== 'platform_owner' && actor.role !== 'workspace_owner')
    return denied(locale, m['reports.denied']);

  const params = await searchParams;
  const isPlatformOwner = actor.role === 'platform_owner';
  const target = params.workspace;

  // WO cannot request all workspaces or drilldown into foreign workspace
  if (
    !isPlatformOwner &&
    (target === 'all' ||
      params.drilldown !== undefined ||
      actor.activeWorkspaceIds.length === 0 ||
      (target !== undefined &&
        (typeof target !== 'string' ||
          !actor.activeWorkspaceIds.includes(target))))
  ) {
    notFound();
  }

  if (isPlatformOwner && target !== undefined && typeof target !== 'string') {
    notFound();
  }

  const month = validMonth(params.month) ? params.month : cairoMonth();
  const client = await createSessionClient();
  if (!client) return denied(locale, m['reports.denied']);

  let workspaceQuery = client
    .from('workspaces')
    .select('id,name')
    .order('name');
  if (actor.role === 'workspace_owner')
    workspaceQuery = workspaceQuery.in('id', actor.activeWorkspaceIds);
  const workspaceResult = await workspaceQuery;
  if (workspaceResult.error)
    return loadFailure(
      locale,
      m['reports.title'],
      m['reports.collections.loadError'],
      m['packages.retry'],
    );
  const listedWorkspaces = await ensureRequestedWorkspace(
    client,
    actor,
    workspaceResult.data ?? [],
    target,
  );
  const workspaces = await ensureRequestedWorkspace(
    client,
    actor,
    listedWorkspaces,
    isPlatformOwner ? params.drilldown : undefined,
  );
  if (workspaces.length === 0 && actor.role === 'workspace_owner') notFound();
  if (workspaces.length === 0)
    return (
      <main
        className="mx-auto grid w-full max-w-5xl gap-4 px-4 pt-6 sm:px-6"
        lang={locale}
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
      >
        <h1 className="m-0 text-title-1 text-label">{m['reports.title']}</h1>
        <EmptyState title={m['packages.noWorkspace']} headingLevel="h2" />
      </main>
    );

  // P9-3: with no ?workspace= the PO shell is on "All workspaces", so the report is too.
  const isAll = isPlatformOwner && (target === 'all' || target === undefined);
  const workspaceId = isAll
    ? 'all'
    : typeof target === 'string'
      ? target
      : workspaces[0]!.id;

  if (
    (!isAll && !workspaces.some((workspace) => workspace.id === workspaceId)) ||
    (actor.role === 'workspace_owner' &&
      !actor.activeWorkspaceIds.includes(workspaceId))
  )
    notFound();

  if (actor.role === 'workspace_owner') {
    const board = await loadOwnerBoard(client, workspaceId, month);
    if (!board)
      return loadFailure(
        locale,
        m['reports.title'],
        m['reports.collections.loadError'],
        m['packages.retry'],
      );
    return (
      <ReportsBoard
        data={board}
        workspaces={workspaces.map(({ id, name }) => ({ id, name }))}
        locale={locale}
      />
    );
  }

  // P9-3: the Platform Owner's rebuilt reports. One workspace → that workspace's own
  // report board (same records the owner sees); all workspaces → the platform month report.
  // `?drilldown=` keeps the existing per-workspace payment rows (keyset pager) below.
  if (isPlatformOwner && params.drilldown === undefined) {
    if (!isAll) {
      const board = await loadOwnerBoard(client, workspaceId, month);
      if (!board)
        return loadFailure(
          locale,
          m['reports.title'],
          m['reports.collections.loadError'],
          m['packages.retry'],
        );
      const scoped = workspaces.filter(({ id }) => id === workspaceId);
      return (
        <ReportsBoard
          data={board}
          workspaces={scoped.map(({ id, name }) => ({ id, name }))}
          locale={locale}
        />
      );
    }
    const platform = await getPlatformAggregateReport({
      monthStart: `${month}-01`,
      breakdown: 'package',
    });
    return (
      <PlatformReports
        month={month}
        current={cairoMonth()}
        failed={platform.status !== 'ok'}
        report={
          platform.status === 'ok'
            ? buildPlatformReport(platform, month, cairoMonth())
            : null
        }
      />
    );
  }

  // PO Platform Aggregate Report
  const breakdown: 'month' | 'package' =
    params.breakdown === 'package' ? 'package' : 'month';
  let platformData: PlatformData | null = null;

  if (isPlatformOwner) {
    const platformResult = await getPlatformAggregateReport({
      monthStart: `${month}-01`,
      breakdown,
      workspaceId: workspaceId === 'all' ? undefined : workspaceId,
    });
    if (platformResult.status === 'ok') {
      platformData = {
        status:
          platformResult.workspaceAggregates.length === 0 ? 'empty' : 'ok',
        period: platformResult.period,
        breakdown: platformResult.breakdown,
        totals: platformResult.totals,
        workspaceAggregates: platformResult.workspaceAggregates,
        breakdowns: platformResult.breakdowns.map((b) => ({
          ...b,
          package: b.package
            ? {
                id: b.package.id,
                market: b.package.market,
                type: b.package.type,
              }
            : null,
        })),
      };
    } else if (platformResult.status === 'unavailable') {
      platformData = {
        status: 'error',
        period: month,
        breakdown,
        totals: {
          revenueConvertedEgpMinor: '0',
          subscriptionCount: 0,
          clientCount: 0,
        },
        workspaceAggregates: [],
        breakdowns: [],
      };
    }
  }

  // PO Drilldown Source Rows
  let drilldownData: DrilldownData | null = null;
  if (
    isPlatformOwner &&
    typeof params.drilldown === 'string' &&
    params.drilldown.length > 0
  ) {
    const drilldownId = params.drilldown;
    if (!workspaces.some((w) => w.id === drilldownId)) {
      notFound();
    }
    const { cursor, cursorHistory } = validateReportsPagerInput(params);

    const drillResult = await getWorkspaceDrilldownRows({
      workspaceId: drilldownId,
      monthStart: `${month}-01`,
      cursor,
    });
    if (drillResult.status === 'ok') {
      drilldownData = {
        status: drillResult.rows.length === 0 ? 'empty' : 'ok',
        workspaceId: drillResult.workspaceId,
        workspaceName: drillResult.workspaceName,
        rows: drillResult.rows,
        totals: drillResult.totals,
        hasMore: drillResult.hasMore,
        nextCursor: drillResult.nextCursor,
        currentCursor: cursor,
        cursorHistory,
      };
    } else if (drillResult.status === 'unavailable') {
      drilldownData = {
        status: 'error',
        workspaceId: drilldownId,
        workspaceName:
          workspaces.find((w) => w.id === drilldownId)?.name ?? drilldownId,
        rows: [],
        totals: {
          revenueConvertedEgpMinor: '0',
          subscriptionCount: 0,
          clientCount: 0,
        },
        hasMore: false,
        nextCursor: null,
        currentCursor: null,
        cursorHistory: [],
      };
    }
  }

  // Workspace-specific reports (collections, commissions, installments)
  const targetWorkspaceForDetails =
    workspaceId === 'all' ? (workspaces[0]?.id ?? '') : workspaceId;

  let data: ReportsData = {
    collections: {
      status: 'ok',
      rows: [],
      totalConvertedEgpMinor: '0',
      pendingEventIds: [],
    },
    commissions: { status: 'ok', rows: [] },
    installments: { status: 'ok', rows: [] },
  };

  let totalConvertedEgp: string | null = null;

  if (targetWorkspaceForDetails && !isAll) {
    const [
      collectionsResult,
      commissionResult,
      installmentResult,
      packagesResult,
    ] = await Promise.all([
      getPackageMonthlyCollections(targetWorkspaceForDetails, `${month}-01`),
      getPackageCommissionReport(targetWorkspaceForDetails, `${month}-01`),
      getPackageInstallmentReport(targetWorkspaceForDetails),
      client
        .from('packages')
        .select('id,market,type')
        .eq('workspace_id', targetWorkspaceForDetails),
    ]);
    if (packagesResult.error)
      return loadFailure(
        locale,
        m['reports.title'],
        m['reports.collections.loadError'],
        m['packages.retry'],
      );

    const packages: ReportPackage[] = (packagesResult.data ?? []).map(
      (row) => ({
        id: row.id,
        market: row.market,
        type: row.type,
      }),
    );
    const packageById = new Map(packages.map((item) => [item.id, item]));

    data = {
      collections:
        collectionsResult?.status === 'ok'
          ? {
              status: 'ok',
              rows: collectionsResult.collections.map((row) => ({
                id: row.event_id,
                package: packageById.get(row.package_id) ?? null,
                clientName: row.client_name,
                recordedAt: row.recorded_at,
                amountMinor: row.amount_minor,
                currency: row.currency,
                convertedEgpExact: row.converted_egp_exact,
              })),
              totalConvertedEgpMinor: collectionsResult.converted_egp_minor,
              pendingEventIds: collectionsResult.pending_event_ids,
            }
          : { status: 'error' },
      commissions:
        commissionResult?.status === 'ok'
          ? {
              status: 'ok',
              rows: commissionResult.commissions.map((row) => ({
                package: packageById.get(row.package_id) ?? null,
                byCurrency: row.original_commission_by_currency,
                convertedEgpExact: row.converted_egp_exact,
                pendingRateCount: row.pending_event_count,
              })),
            }
          : { status: 'error' },
      installments:
        installmentResult?.status === 'ok'
          ? {
              status: 'ok',
              rows: installmentResult.installments.map((row) => ({
                id: row.installment_id,
                package: packageById.get(row.package_id) ?? null,
                clientName: row.client_name,
                dueOn: row.due_on,
                amountMinor: row.amount_minor,
                paidMinor: row.paid_minor,
                remainingMinor: row.remaining_minor,
                currency: row.currency,
                isInstallmentClient: row.is_installment_client,
              })),
            }
          : { status: 'error' },
    };

    totalConvertedEgp =
      data.collections.status === 'ok'
        ? formatConvertedTotal(data.collections.totalConvertedEgpMinor, locale)
        : null;
  }

  return (
    <ReportsView
      locale={locale}
      month={month}
      workspaceId={workspaceId}
      workspaces={workspaces.map(({ id, name }) => ({ id, name }))}
      data={data}
      totalConvertedEgp={totalConvertedEgp}
      role={actor.role}
      messages={m}
      breakdown={breakdown}
      platformData={platformData}
      drilldownData={drilldownData}
    />
  );
}
