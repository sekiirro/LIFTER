import type { Actor } from '../../lib/auth/authorize';
import { roleHasCapability } from '../../lib/auth/capabilities';
import {
  loadPriority,
  ownerContext,
  type OwnerSearch,
} from '../../lib/owner-operations/read';
import { readWorkspacePaymentQueue } from '../../lib/registration-approval/read';
import { readStaffDisplayNames } from '../../lib/staff/display-names';
import {
  DIRECTORY_MAX_PAGE,
  isHomeExpiryRow,
} from '../../lib/client-directory/query';
import {
  loadClientDirectory,
  loadHomeExpiryRows,
} from '../../lib/client-directory/service';
import { createSessionClient } from '../../lib/supabase/server';
import { cairoDateAt } from '../../lib/time/cairo-calendar';
import { loadRevenueFacts } from '../../lib/owner-operations/revenue-facts';
import {
  activeClientsByPackage,
  revenueYears,
  windowTotal,
} from '../../lib/owner-operations/dashboard-data';
import { loadTeamRoster } from '../../lib/team/roster';
import { defaultTeamPeriod } from '../../lib/team/period';
import { packageLabels } from '../owner-operations/RevenueDetails';
import { OwnerHomeEmpty } from './OwnerHomeEmpty';
import { HomeView } from './HomeView';

async function loadHomePaymentQueue(workspaceId: string) {
  const items = [];
  let cursorId: string | null = null;
  for (let page = 0; page < 100; page += 1) {
    const result = await readWorkspacePaymentQueue({
      workspaceId,
      cursorId,
      pageSize: 100,
    });
    if (result.status !== 'ok') return result;
    items.push(...result.items);
    cursorId = result.next_cursor;
    if (!cursorId) return { ...result, items };
  }
  return { status: 'unavailable' as const };
}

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
  const [
    names,
    attention,
    packages,
    activeClientIds,
    expiryRows,
    paymentQueue,
    roster,
  ] = await Promise.all([
    client ? readStaffDisplayNames(client, [actor.userId]) : null,
    loadPriority(actor, workspace),
    client
      ?.from('packages')
      .select('id,market,type,created_at')
      .eq('workspace_id', workspace),
    client
      ? (async () => {
          const ids = new Set<string>();
          for (let page = 1; page <= DIRECTORY_MAX_PAGE; page += 1) {
            const result = await loadClientDirectory(client, actor, workspace, {
              search: null,
              approvalState: 'approved',
              subscriptionStatus: 'active',
              assignment: null,
              page,
            });
            if (result.status !== 'ok') return null;
            for (const row of result.rows) ids.add(row.clientId);
            if (!result.hasMore) return ids;
          }
          return null;
        })()
      : null,
    client
      ? (async () => {
          const result = await loadHomeExpiryRows(client, actor, workspace);
          if (result.status !== 'ok') return null;
          const rows = result.rows.filter(isHomeExpiryRow);
          return rows.length === result.rows.length ? rows : null;
        })()
      : null,
    actor.role && roleHasCapability(actor.role, 'record_payment')
      ? loadHomePaymentQueue(workspace)
      : { status: 'not_permitted' as const },
    loadTeamRoster(workspace, teamPeriod),
  ]);
  const firstName = names?.[actor.userId]?.trim().split(/\s+/u)[0];
  const activeClients = activeClientIds ? activeClientIds.size : null;
  const packageRows = packages?.data ?? [];
  const earliest =
    packageRows
      .map((row) => row.created_at as string | null)
      .filter((value): value is string => typeof value === 'string')
      .sort()[0] ?? null;
  // One authorized read of every recorded collection; all EGP figures derive from it.
  const facts = await loadRevenueFacts(workspace, earliest, now);

  const monthStart = `${today.slice(0, 7)}-01`;
  const month = facts ? windowTotal(facts, monthStart, today) : null;
  const monthly = month
    ? {
        amountMinor: month.amountMinor.toString(),
        pendingCount: month.pendingCount,
        hasCollections: month.count > 0,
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
  const years = facts ? revenueYears(facts) : null;

  const allTimeTotal = facts ? windowTotal(facts, '0000-01-01', today) : null;
  const perPackage =
    facts && activeClientIds
      ? activeClientsByPackage(facts, activeClientIds)
      : null;
  const labelsEn = packageLabels(packageRows, 'en');
  const labelsAr = packageLabels(packageRows, 'ar');
  const donut = {
    available: perPackage !== null && activeClients !== null,
    totalMinor: allTimeTotal ? allTimeTotal.amountMinor.toString() : null,
    pendingCount: allTimeTotal?.pendingCount ?? 0,
    segments: perPackage
      ? [...perPackage]
          .map(([id, value]) => ({
            id,
            value,
            label: labelsEn.get(id) ?? null,
            labelAr: labelsAr.get(id) ?? null,
          }))
          .sort((a, b) => b.value - a.value || a.id.localeCompare(b.id))
      : [],
  };

  const expiryItems = expiryRows
    ? expiryRows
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
      locale={locale}
      workspace={workspace}
      activeClients={activeClients}
      monthly={monthly}
      revenueYears={years}
      donut={donut}
      team={team}
      teamPeriod={teamPeriod}
      expiring={expiryItems}
      paymentItems={paymentQueue.status === 'ok' ? paymentQueue.items : null}
      canApproveRegistrations={
        actor.role !== null &&
        roleHasCapability(actor.role, 'approve_registration')
      }
    />
  );
}
