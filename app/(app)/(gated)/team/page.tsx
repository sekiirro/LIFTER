import { EmptyState } from '../../../../components/ui/States';
import { TeamView } from '../../../../components/team/TeamView';
import {
  ownerContext,
  type OwnerSearch,
} from '../../../../lib/owner-operations/read';
import { pageCount, parseTeamPageParam } from '../../../../lib/team/model';
import {
  defaultTeamPeriod,
  isCurrentOrFuture,
  resolveTeamPeriod,
  shiftMonth,
  type TeamPeriod,
} from '../../../../lib/team/period';
import { loadTeamRoster } from '../../../../lib/team/roster';
import { createSessionClient } from '../../../../lib/supabase/server';
import { requireActor } from '../../../../lib/auth/actor';
import { loadTrainerClientsAction } from './actions';
import { getActor } from '../../../../lib/auth/actor';
import { LiveTeam } from '../../../../components/po/people/LiveTeam';
import { spotFrom } from '../../../../lib/platform-owner/performance';
import { readPerformance } from '../../../../lib/platform-owner/performance.server';
import { readTeam } from '../../../../lib/platform-owner/people.server';

function periodHref(workspace: string, period: TeamPeriod) {
  return `/team?${new URLSearchParams({
    workspace,
    periodStart: period.start,
    periodEnd: period.end,
  }).toString()}`;
}

/** WO Team: read-only roster of all active staff in the selected workspace with coach workload counts. */
export default async function TeamPage({
  searchParams,
}: {
  searchParams: Promise<OwnerSearch>;
}) {
  const query = await searchParams;
  // Platform Owner: The Portraits, everybody in every workspace. The WO roster is below.
  if ((await getActor())?.role === 'platform_owner') {
    const one = new Map(
      Object.entries(query as Record<string, unknown>).filter(
        (x): x is [string, string] => typeof x[1] === 'string',
      ),
    );
    const at = spotFrom({ get: (k) => one.get(k) ?? null });
    return (
      <LiveTeam
        first={readTeam()}
        at={at}
        book={at?.ws ? readPerformance(at.ws, at.month) : null}
      />
    );
  }
  const rawStart = Array.isArray(query.periodStart)
    ? query.periodStart[0]
    : query.periodStart;
  const rawEnd = Array.isArray(query.periodEnd)
    ? query.periodEnd[0]
    : query.periodEnd;
  // S93-PO-17 / BE16-PD-01: default = current calendar month in Cairo time; invalid params fall back to it.
  const period = resolveTeamPeriod(rawStart, rawEnd);
  const {
    workspace,
    messages: m,
    locale,
  } = await ownerContext(query.workspace);
  if (!workspace)
    return (
      <main className="mx-auto flex w-full max-w-[var(--content-width)] flex-col gap-4 px-4 py-6 md:px-5 md:py-8">
        <h1 className="m-0 text-title-1 text-label">{m['wo.team']}</h1>
        <EmptyState title={m['wo.noWorkspace']} />
      </main>
    );
  const client = await createSessionClient();
  const [roster, workspaceRow] = await Promise.all([
    loadTeamRoster(workspace, period),
    client?.from('workspaces').select('name').eq('id', workspace).maybeSingle(),
  ]);
  // Roster reader failure: route error boundary (R01 fetch-error state with retry), never an empty roster.
  if (!roster) throw new Error('team_unavailable');
  const actor = await requireActor();
  const initialPage = parseTeamPageParam(
    query.page,
    pageCount(roster.members.length),
  );
  return (
    <TeamView
      // A workspace switch discards selection, filters and loaded clients.
      key={workspace}
      workspaceId={workspace}
      viewerId={actor.userId}
      loadClients={loadTrainerClientsAction}
      locale={locale}
      initialPage={initialPage}
      data={{
        workspaceName:
          (workspaceRow?.data as { name?: string } | null)?.name ?? null,
        members: roster.members,
        workloadAvailable: roster.workloadAvailable,
        sources: roster.sources,
        periodWorkload: roster.periodWorkload,
      }}
      period={period}
      periodIsDefault={
        period.start === defaultTeamPeriod().start &&
        period.end === defaultTeamPeriod().end
      }
      periodNav={{
        prev: periodHref(workspace, shiftMonth(period, -1)),
        next: isCurrentOrFuture(period)
          ? null
          : periodHref(workspace, shiftMonth(period, 1)),
        current: periodHref(workspace, defaultTeamPeriod()),
      }}
    />
  );
}
