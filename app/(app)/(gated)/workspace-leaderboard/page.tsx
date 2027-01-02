import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { WoLeaderboardView } from '../../../../components/leaderboard/wo/WoLeaderboardView';
import {
  LiveLeaderboard,
  LiveLeaderboards,
} from '../../../../components/po/leaderboard/Live';
import { CoachBoard } from '../../../../components/tp/board/CoachBoard';
import { LiveBoard } from '../../../../components/wo/coaches/Live';
import { Opening } from '../../../../components/wo/coaches/Opening';
import { EmptyState } from '../../../../components/ui/States';
import { requireActor } from '../../../../lib/auth/actor';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n/index';
import { canViewWorkspaceLeaderboard } from '../../../../lib/leaderboard/authorization';
import { readStaffFullWorkspaceLeaderboard } from '../../../../lib/leaderboard/service';
import {
  readLeaderboards,
  readLedger,
} from '../../../../lib/platform-owner/leaderboard.server';
import { workspaceIsThere } from '../../../../lib/platform-owner/workspace-studio-page.server';
import { isMonth } from '../../../../lib/leaderboard/month';
import { ownerContext } from '../../../../lib/owner-operations/read';
import { readMonth } from '../../../../lib/team/work.server';
import { isUuid } from '../../../../lib/registration-links/validation';
import { readCoachRanking } from '../../../../lib/trainer-portal/coach-reads.server';
import {
  loadViewableWorkspaces,
  selectWorkspace,
} from '../../workspace-leaderboard/workspaces';

export const dynamic = 'force-dynamic';

/** FR-027 staff viewers: the current approved list of one authorized workspace. */
export default async function WorkspaceLeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string | string[];
    month?: string | string[];
  }>;
}) {
  const actor = await requireActor();
  if (actor.role === null) notFound();
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  const { workspace: requested, month: asked } = await searchParams;
  // The Platform Owner's own page. What follows it belongs to the other roles.
  if (actor.role === 'platform_owner') {
    if (requested === undefined)
      return <LiveLeaderboards first={readLeaderboards(m['wo.ironGym'])} />;
    if (!isUuid(requested) || (await workspaceIsThere(requested)) === false)
      notFound();
    return (
      <LiveLeaderboard
        ws={requested}
        first={readLedger(requested).then((r) => (r === 'missing' ? null : r))}
      />
    );
  }
  // A gym owner reads the published months of their own gym, each with the rule behind its places.
  if (actor.role === 'workspace_owner') {
    const { workspace } = await ownerContext(requested, actor);
    if (workspace) {
      const month = isMonth(asked) ? asked : undefined;
      const first = readMonth(workspace, month)
        /* A month nobody published: the newest one instead. */
        .then((r) =>
          r !== 'denied' && r?.status === 'no_month' ? readMonth(workspace) : r,
        );
      return (
        <Suspense key={workspace} fallback={<Opening page="board" />}>
          <LiveBoard ws={workspace} first={first} />
        </Suspense>
      );
    }
  }
  const workspaces = await loadViewableWorkspaces(actor);
  if (!workspaces) throw new Error('leaderboard_unavailable');
  if (workspaces.length === 0)
    return (
      <main
        style={{ maxWidth: 'var(--readable-width)' }}
        className="mx-auto flex w-full min-w-0 flex-col gap-4 px-4 py-6 md:px-6 md:py-8"
      >
        <h1 className="m-0 text-title-1 text-label">
          {m['leaderboard.title']}
        </h1>
        <EmptyState
          title={m['wo.noWorkspace']}
          headingLevel="h2"
          align="start"
        />
      </main>
    );
  const workspace = selectWorkspace(workspaces, requested);
  if (!workspace || !canViewWorkspaceLeaderboard(actor, workspace.id))
    notFound();
  // A coach reads the same published months through T02-B's door, which sends the places with a name and nothing else.
  if (actor.role === 'trainer') {
    const ws = workspace.id;
    const read = (month: string | null) =>
      readCoachRanking(ws, { month, after: 0, limit: 60 });
    const first = read(isMonth(asked) ? asked : null)
      /* A month nobody published: the newest one instead. */
      .then((r) =>
        r && typeof r === 'object' && r.status === 'no_month' ? read(null) : r,
      )
      .then((r) => (r === 'signed_out' ? null : r));
    return (
      <Suspense key={ws} fallback={<Opening page="board" />}>
        <CoachBoard ws={ws} first={first} />
      </Suspense>
    );
  }
  const { view, fullAccess } = await readStaffFullWorkspaceLeaderboard(
    actor,
    workspace.id,
  );
  if (view.status === 'not_permitted') notFound();
  if (view.status === 'unavailable') throw new Error('leaderboard_unavailable');

  return (
    <WoLeaderboardView
      locale={locale}
      messages={m}
      workspaceName={workspace.name}
      // The WO shell has its own workspace switcher; every other role chooses here.
      picker={
        actor.role !== 'workspace_owner' && workspaces.length > 1
          ? { workspaces, selectedId: workspace.id }
          : null
      }
      list={
        view.status === 'available'
          ? {
              periodMonth: view.periodMonth,
              entries: view.entries,
              totalParticipants: view.totalParticipants,
            }
          : null
      }
      fullEntries={
        fullAccess && view.status === 'available' ? view.entries : undefined
      }
    />
  );
}
