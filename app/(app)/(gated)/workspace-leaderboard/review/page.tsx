import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import {
  LiveLeaderboard,
  LiveLeaderboards,
} from '../../../../../components/po/leaderboard/Live';
import { PermissionDenied } from '../../../../../components/shell/wo/states';
import { requireActor } from '../../../../../lib/auth/actor';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n/index';
import { canDecideLeaderboard } from '../../../../../lib/leaderboard/authorization';
import {
  readLeaderboards,
  readLedger,
} from '../../../../../lib/platform-owner/leaderboard.server';
import { workspaceIsThere } from '../../../../../lib/platform-owner/workspace-studio-page.server';
import { isUuid } from '../../../../../lib/registration-links/validation';

export const dynamic = 'force-dynamic';

/**
 * FR-003/FR-028: the Platform Owner's leaderboard, opened at the month that waits for a decision. The WhatsApp
 * verification happens off-app. Other staff roles get a distinct PO-only permission-denied state (ERR-02), not a 404.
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
