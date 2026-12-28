import type { Actor } from '../../lib/auth/authorize';
import { roleHasCapability } from '../../lib/auth/capabilities';
import {
  ownerContext,
  type OwnerSearch,
} from '../../lib/owner-operations/read';
import { readStaffDisplayNames } from '../../lib/staff/display-names';
import { createSessionClient } from '../../lib/supabase/server';
import { cairoDateAt } from '../../lib/time/cairo-calendar';
import {
  loadWoHomeSummary,
  revenueYearsFromMonthly,
} from '../../lib/owner-operations/home-summary';
import { loadTeamRoster } from '../../lib/team/roster';
import { defaultTeamPeriod } from '../../lib/team/period';
import { packageLabels } from '../owner-operations/RevenueDetails';
import { OwnerHomeEmpty } from './OwnerHomeEmpty';
import { HomeView } from './HomeView';

export async function OwnerHome({
  actor,
  query,
}: {
  actor: Actor;
  query: OwnerSearch;
}) {
  const { workspace, locale } = await ownerContext(query.workspace, actor);
  if (!workspace) {
    return <OwnerHomeEmpty />;
  }

  const client = await createSessionClient();
  const now = new Date();
  const today = cairoDateAt(now);
  const teamPeriod = defaultTeamPeriod(now);
  // Zero full-dataset loops: 4 bounded parallel calls (F16 optimization).
  const [names, homeSummary, packages, roster] = await Promise.all([
    client ? readStaffDisplayNames(client, [actor.userId]) : null,
    client ? loadWoHomeSummary(client, actor, workspace) : null,
    client
      ?.from('packages')
      .select('id,market,type,created_at')
      .eq('workspace_id', workspace),
    loadTeamRoster(workspace, teamPeriod),
  ]);

  const firstName = names?.[actor.userId]?.trim().split(/\s+/u)[0];
  const activeClients = homeSummary ? homeSummary.activeClientsCount : null;
  const packageRows = packages?.data ?? [];

  // Direct count contract (no synthetic event arrays).
  const attention = {
    approvalCount: homeSummary ? homeSummary.pendingApprovalsCount : null,
    events: [],
    partial: homeSummary === null,
  };

  const monthly = homeSummary
    ? {
        amountMinor: homeSummary.monthlyRevenue.amountMinor,
        pendingCount: homeSummary.monthlyRevenue.pendingCount,
        hasCollections: homeSummary.monthlyRevenue.hasCollections,
      }
    : null;
  const periodRows = new Map(
    (roster?.periodWorkload?.rows ?? []).map((row) => [row.trainerUserId, row]),
  );
  const team = roster?.periodWorkload
    ? roster.members
        .filter((member) => member.role === 'trainer')
        .map((member) => {
          const periodRow = periodRows.get(member.id);
          return {
            id: member.id,
            name: member.name,
            assignedClients: member.assignedClients,
            completedPlans: periodRow?.completedPlans ?? 0,
            completedFollowUps: periodRow?.completedFollowups ?? 0,
            latePlans: periodRow?.latePlans ?? 0,
            lateFollowUps: periodRow?.lateFollowups ?? 0,
            periodStart: teamPeriod.start,
            periodEnd: teamPeriod.end,
          };
        })
    : null;
  const years = homeSummary
    ? revenueYearsFromMonthly(homeSummary.revenueByMonth)
    : null;

  const labelsEn = packageLabels(packageRows, 'en');
  const labelsAr = packageLabels(packageRows, 'ar');
  const donut = {
    available: homeSummary !== null && activeClients !== null,
    totalMinor: homeSummary ? homeSummary.allTimeRevenue.amountMinor : null,
    pendingCount: homeSummary?.allTimeRevenue.pendingCount ?? 0,
    segments: homeSummary
      ? homeSummary.activeByPackage
          .map(({ packageId, count }) => ({
            id: packageId,
            value: count,
            label: labelsEn.get(packageId) ?? null,
            labelAr: labelsAr.get(packageId) ?? null,
          }))
          .sort((a, b) => b.value - a.value || a.id.localeCompare(b.id))
      : [],
  };

  const expiryItems = homeSummary
    ? homeSummary.expiring
        .map((row) => ({
          subscriptionId: row.subscriptionId,
          clientId: row.clientId,
          name: row.name,
          expiresAt: row.effectiveExpiry,
          state: row.expiryState,
        }))
        .sort((a, b) =>
          a.state === b.state
            ? a.state === 'expiring'
              ? Date.parse(a.expiresAt) - Date.parse(b.expiresAt)
              : Date.parse(b.expiresAt) - Date.parse(a.expiresAt)
            : a.state === 'expiring'
              ? -1
              : 1,
        )
    : null;

  return (
    <HomeView
      firstName={firstName}
      today={today}
      attention={attention}
      followUpsCount={homeSummary ? homeSummary.pendingFollowupsCount : null}
      locale={locale}
      workspace={workspace}
      activeClients={activeClients}
      monthly={monthly}
      revenueYears={years}
      donut={donut}
      team={team}
      teamPeriod={teamPeriod}
      expiring={expiryItems}
      paymentItems={
        actor.role && roleHasCapability(actor.role, 'record_payment')
          ? (homeSummary?.paymentItems ?? null)
          : null
      }
      paymentTotalCount={
        actor.role && roleHasCapability(actor.role, 'record_payment')
          ? homeSummary?.paymentSummary?.totalCount
          : undefined
      }
      canApproveRegistrations={
        actor.role !== null &&
        roleHasCapability(actor.role, 'approve_registration')
      }
    />
  );
}
