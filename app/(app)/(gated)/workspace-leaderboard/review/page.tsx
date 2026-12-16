import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { WoReviewView } from '../../../../../components/leaderboard/wo/WoReviewView';
import { PermissionDenied } from '../../../../../components/shell/wo/states';
import { requireActor } from '../../../../../lib/auth/actor';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n/index';
import { canDecideLeaderboard } from '../../../../../lib/leaderboard/authorization';
import { readPendingCandidate } from '../../../../../lib/leaderboard/service';
import { isUuid } from '../../../../../lib/registration-links/validation';
import {
  decideLeaderboardAction,
  generateLeaderboardAction,
} from '../../../workspace-leaderboard/actions';
import {
  loadViewableWorkspaces,
  selectWorkspace,
} from '../../../workspace-leaderboard/workspaces';

export const dynamic = 'force-dynamic';

/**
 * FR-003/FR-028: Platform Owner review of the pending monthly candidate. It
 * shows rank and username only; the WhatsApp verification happens off-app.
 * Other staff roles get a distinct PO-only permission-denied state (ERR-02), not a 404.
 */
export default async function LeaderboardReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string | string[] }>;
}) {
  const actor = await requireActor();
  if (actor.role === null) notFound();
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  const requested = (await searchParams).workspace;
  if (!canDecideLeaderboard(actor)) {
    const scopedWorkspace =
      typeof requested === 'string' &&
      isUuid(requested) &&
      actor.activeWorkspaceIds.includes(requested)
        ? requested
        : null;
    const backHref = scopedWorkspace
      ? `/workspace-leaderboard?workspace=${encodeURIComponent(scopedWorkspace)}`
      : '/workspace-leaderboard';
    return (
      <PermissionDenied
        title={m['s93.lb.reviewDeniedTitle']}
        body={m['s93.lb.reviewDeniedBody']}
        links={[
          { href: backHref, label: m['s93.lb.backToLeaderboard'] },
          { href: '/', label: m['nav.home'] },
        ]}
      />
    );
  }
  const workspaces = await loadViewableWorkspaces(actor, requested);
  if (!workspaces) throw new Error('leaderboard_review_unavailable');
  const workspace = selectWorkspace(workspaces, requested);
  if (!workspace) notFound();
  const pending = await readPendingCandidate(actor, workspace.id);
  if (pending.status === 'not_permitted') notFound();
  if (pending.status === 'unavailable')
    throw new Error('leaderboard_review_unavailable');

  return (
    <WoReviewView
      locale={locale}
      workspaceId={workspace.id}
      workspaceName={workspace.name}
      workspaces={workspaces}
      pending={
        pending.status === 'pending' && pending.entries.length > 0
          ? {
              publicationId: pending.publicationId,
              periodMonth: pending.periodMonth,
              entries: pending.entries,
            }
          : null
      }
      decide={decideLeaderboardAction}
      generate={generateLeaderboardAction}
    />
  );
}
