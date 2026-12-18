import { cookies } from 'next/headers';
import Link from 'next/link';
import { requireActor } from '../../../../../lib/auth/actor';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n/index';
import { createSessionClient } from '../../../../../lib/supabase/server';
import {
  cairoCurrentMonth,
  isValidMonth,
  fetchWorkforceReport,
  fetchSalesFunnel,
} from '../../../../../lib/workforce/report';
import { WorkforceReportView } from '../../../../../components/workforce/WorkforceReportView';
import {
  postPointAdjustmentAction,
  reattributePointEntryAction,
  openWorkforceCheckinDisputeAction,
} from '../../../workforce/report/actions';
import strikeNavStyles from '../../../../../components/workforce/StrikeNav.module.css';
import { readStaffDisplayNames } from '../../../../../lib/staff/display-names';

type Search = { workspace?: string | string[]; month?: string | string[] };

export default async function WorkforceReportPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const actor = await requireActor();
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);

  // Platform PO only. All others denied without existence disclosure.
  if (actor.role !== 'platform_owner') {
    return (
      <WorkforceReportView
        report={null}
        status="denied"
        locale={locale}
        messages={m}
        currentMonth={cairoCurrentMonth()}
      />
    );
  }

  const params = await searchParams;
  const target = params.workspace;
  if (target !== undefined && typeof target !== 'string') {
    return (
      <WorkforceReportView
        report={null}
        status="denied"
        locale={locale}
        messages={m}
        currentMonth={cairoCurrentMonth()}
      />
    );
  }

  const month = isValidMonth(params.month) ? params.month : cairoCurrentMonth();
  const client = await createSessionClient();
  if (!client) {
    return (
      <WorkforceReportView
        report={null}
        status="denied"
        locale={locale}
        messages={m}
        currentMonth={month}
      />
    );
  }

  const workspaceResult = await client
    .from('workspaces')
    .select('id,name')
    .order('name');

  let workspaces = workspaceResult.data ?? [];
  if (workspaces.length === 0 && typeof target !== 'string') {
    return (
      <WorkforceReportView
        report={null}
        status="ok"
        locale={locale}
        messages={m}
        currentMonth={month}
      />
    );
  }

  let workspaceId = workspaces[0]?.id;
  if (typeof target === 'string') {
    workspaceId = workspaces.find((workspace) => workspace.id === target)?.id;
    if (!workspaceId) {
      const { data: requestedWorkspace, error: requestedWorkspaceError } =
        await client
          .from('workspaces')
          .select('id,name')
          .eq('id', target)
          .maybeSingle();
      if (requestedWorkspaceError || !requestedWorkspace) {
        return (
          <WorkforceReportView
            report={null}
            status="denied"
            locale={locale}
            messages={m}
            currentMonth={month}
          />
        );
      }
      workspaceId = requestedWorkspace.id;
      workspaces = [...workspaces, requestedWorkspace];
    }
  }
  if (!workspaceId) {
    return (
      <WorkforceReportView
        report={null}
        status="denied"
        locale={locale}
        messages={m}
        currentMonth={month}
      />
    );
  }

  const [reportRes, salesFunnel] = await Promise.all([
    fetchWorkforceReport(client, workspaceId, month),
    fetchSalesFunnel(client, workspaceId, month),
  ]);

  if (reportRes.status === 'denied') {
    return (
      <WorkforceReportView
        report={null}
        status="denied"
        locale={locale}
        messages={m}
        currentMonth={month}
      />
    );
  }

  if (reportRes.status === 'error') {
    return (
      <WorkforceReportView
        report={null}
        status="error"
        locale={locale}
        messages={m}
        currentMonth={month}
      />
    );
  }

  let salesFunnelWithNames = salesFunnel;
  if (salesFunnel.status === 'ok') {
    const knownNames = new Map(
      reportRes.data.totals.map((staff) => [
        staff.staff_user_id,
        staff.display_name,
      ]),
    );
    const names = await readStaffDisplayNames(
      client,
      salesFunnel.rows
        .filter((row) => !knownNames.has(row.sales_user_id))
        .map((row) => row.sales_user_id),
    );
    salesFunnelWithNames = {
      ...salesFunnel,
      rows: salesFunnel.rows.map((row) => ({
        ...row,
        display_name:
          knownNames.get(row.sales_user_id) ?? names[row.sales_user_id] ?? null,
      })),
    };
  }

  return (
    <>
      <nav
        className={strikeNavStyles.navigation}
        aria-label={m['workforce.report.title']}
      >
        <Link href="/workforce/strikes">
          {m['workforce.report.strikes.title']}
        </Link>
      </nav>
      <WorkforceReportView
        report={reportRes.data}
        status="ok"
        locale={locale}
        messages={m}
        currentMonth={month}
        salesFunnel={salesFunnelWithNames}
        postPointAdjustment={postPointAdjustmentAction}
        reattributePointEntry={reattributePointEntryAction}
        openWorkforceCheckinDispute={openWorkforceCheckinDisputeAction}
      />
    </>
  );
}
