'use client';

import type { Locale } from '../../lib/design/preferences';
import type { PriorityEvent } from '../../lib/owner-operations/read';
import type { WorkspacePaymentQueueItem } from '../../lib/registration-approval/read';
import type { CoachWorkloadRow } from '../../lib/owner-operations/team-workload';
import type { RevenueYear } from '../../lib/owner-operations/dashboard-data';
import { defaultTeamPeriod } from '../../lib/team/period';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import { homeCopy } from './home-copy';
import { HomeHeader } from './HomeHeader';
import { HomeInsights } from './HomeInsights';
import { PaymentsList } from './PaymentsList';
import { Renewals, type ExpiringItem } from './Renewals';
import { TeamWorkload } from './TeamWorkload';
import { SkiperCardFilter } from './SkiperCardFilter';
import './home.css';

export type HomeDonut = {
  available: boolean;
  totalMinor: string | null;
  pendingCount: number;
  segments: {
    id: string;
    value: number;
    label: string | null;
    labelAr: string | null;
  }[];
};

export type HomeViewProps = {
  firstName?: string;
  today: string;
  attention: {
    approvalCount: number | null;
    events: PriorityEvent[];
    partial: boolean;
  };
  /** Direct server-computed follow-ups count; falls back to `attention.events` when omitted. */
  followUpsCount?: number | null;
  locale: Locale;
  workspace: string;
  /** Kept for callers that still carry the former Dashboard selector URL state. */
  period?: 'month' | '7' | '30' | '90';
  activeClients: number | null;
  monthly: {
    amountMinor: string;
    pendingCount: number;
    hasCollections: boolean;
  } | null;
  revenueYears: RevenueYear[] | null;
  donut: HomeDonut;
  team: CoachWorkloadRow[] | null;
  teamPeriod?: { start: string; end: string };
  expiring: ExpiringItem[] | null;
  paymentItems: WorkspacePaymentQueueItem[] | null;
  /** Full-workspace payment row count for server-backed discovery in PaymentsList. */
  paymentTotalCount?: number;
  canApproveRegistrations?: boolean;
};

export function HomeView(props: HomeViewProps) {
  const current = useLocaleMessages(props.locale);
  const locale = current.locale;
  const copy = homeCopy(locale, current.messages);
  const { workspace, attention, donut } = props;
  const packages = donut.segments.map((segment) => ({
    id: segment.id,
    value: segment.value,
    // P03-04 (BIZ-01/02/03): market/type words render in the active locale (Egyptian Arabic in AR); only an actual package name stays Latin in <bdi>.
    label:
      locale === 'ar'
        ? (segment.labelAr ?? copy.t['wo.ops.unknownPackage'])
        : (segment.label ?? copy.t['wo.ops.unknownPackage']),
  }));
  const ownerUrl = (path: string) =>
    `${path}?workspace=${encodeURIComponent(workspace)}`;

  return (
    <main
      data-home-dashboard
      data-tour="wo-home-title"
      className="@container mx-auto w-full min-w-0 max-w-7xl space-y-6 px-[var(--margin-page)] pb-28 pt-5 lg:pb-14 lg:pt-7"
    >
      <HomeHeader
        firstName={props.firstName}
        today={props.today}
        locale={locale}
        t={copy.t}
      />
      <HomeInsights
        locale={locale}
        copy={copy}
        workspace={workspace}
        activeClients={props.activeClients}
        monthly={props.monthly}
        years={props.revenueYears}
        packages={packages}
        packagesAvailable={donut.available}
        allTimeTotalMinor={donut.totalMinor}
        allTimePending={donut.pendingCount}
        followUps={
          props.followUpsCount ??
          attention.events.filter((event) => event.kind === 'followup').length
        }
        followUpsUnavailable={attention.partial}
        approvals={attention.approvalCount}
        canApproveRegistrations={Boolean(props.canApproveRegistrations)}
      />
      <div className="relative">
        <SkiperCardFilter />
        <div className="grid grid-cols-1 items-stretch gap-x-6 gap-y-6 @xl:grid-cols-2">
          <TeamWorkload
            rows={props.team}
            period={props.teamPeriod ?? defaultTeamPeriod()}
            locale={locale}
            href={ownerUrl('/team')}
            copy={copy}
          />
          <Renewals
            items={props.expiring}
            locale={locale}
            workspace={workspace}
            copy={copy}
          />
        </div>
      </div>
      <PaymentsList
        key={workspace}
        items={props.paymentItems}
        totalCount={props.paymentTotalCount}
        workspaceId={workspace}
        locale={locale}
        copy={copy}
      />
    </main>
  );
}
