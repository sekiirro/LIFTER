import Link from 'next/link';
import type { Actor } from '../../lib/auth/authorize';
import {
  loadCollections,
  revenuePeriod,
} from '../../lib/owner-operations/finance';
import {
  loadPriority,
  loadTeam,
  ownerContext,
  ownerUrl,
  type OwnerSearch,
} from '../../lib/owner-operations/read';
import { readStaffDisplayNames } from '../../lib/staff/display-names';
import { createSessionClient } from '../../lib/supabase/server';
import { EmptyState } from '../ui/States';
import { CollectionsOverview } from './Collections';
import {
  AttentionList,
  RetryNotice,
  WorkloadList,
  WorkspacePage,
  rowLink,
  sectionHeading,
} from './Operations';

export async function OwnerHome({
  actor,
  query,
}: {
  actor: Actor;
  query: OwnerSearch;
}) {
  const {
    workspace,
    messages: m,
    locale,
  } = await ownerContext(query.workspace, actor);
  if (!workspace)
    return (
      <WorkspacePage title={m['wo.home']}>
        <EmptyState title={m['wo.noWorkspace']} />
      </WorkspacePage>
    );
  const period = revenuePeriod(query.period);
  const client = await createSessionClient();
  const [names, rows, attention, team] = await Promise.all([
    client ? readStaffDisplayNames(client, [actor.userId]) : null,
    loadCollections(workspace, period),
    loadPriority(actor, workspace),
    loadTeam(workspace),
  ]);
  const firstName = names?.[actor.userId]?.trim().split(/\s+/u)[0];
  const greetingParts = m['wo.ops.greeting'].split('{name}');
  const title = firstName ? (
    <>
      {greetingParts[0]}
      <bdi>{firstName}</bdi>
      {greetingParts[1]}
    </>
  ) : (
    m['wo.home']
  );
  const home = ownerUrl('/', workspace, { period });
  return (
    <WorkspacePage title={title}>
      <div className="grid gap-7 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <CollectionsOverview
          rows={rows}
          period={period}
          workspace={workspace}
          pathname="/"
          messages={m}
          locale={locale}
        />
        <div className="grid content-start gap-6">
          <Link
            href={ownerUrl('/priority', workspace, { filter: 'approvals' })}
            className="flex min-h-24 items-center justify-between gap-3 rounded-2xl border border-input bg-surface px-5 py-4 text-foreground no-underline transition-colors hover:bg-muted"
          >
            <span className="font-semibold">
              {m['wo.ops.pendingApprovals']}
            </span>
            <strong className="text-4xl tabular-nums">
              {attention.approvalCount ?? (
                <span className="text-sm font-normal">
                  {m['wo.ops.unavailable']}
                </span>
              )}
            </strong>
          </Link>
          <section aria-labelledby="home-attention">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 id="home-attention" className={sectionHeading}>
                {m['wo.ops.attention']}
              </h2>
              <Link href={ownerUrl('/priority', workspace)} className={rowLink}>
                {m['wo.priority']}
              </Link>
            </div>
            {attention.events.length > 0 ? (
              <AttentionList
                events={attention.events.slice(0, 4)}
                messages={m}
                locale={locale}
              />
            ) : (
              !attention.partial && <EmptyState title={m['wo.ops.noActions']} />
            )}
            {attention.partial && <RetryNotice href={home} messages={m} />}
          </section>
        </div>
      </div>
      <section
        className="mt-8 border-t border-input pt-5"
        aria-labelledby="home-workload"
      >
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 id="home-workload" className={sectionHeading}>
            {m['wo.ops.workload']}
          </h2>
          <Link href={ownerUrl('/team', workspace)} className={rowLink}>
            {m['wo.team']}
          </Link>
        </div>
        {team === null ? (
          <RetryNotice href={home} messages={m} />
        ) : team.length === 0 ? (
          <EmptyState title={m['wo.ops.noTrainers']} />
        ) : (
          <WorkloadList rows={team.slice(0, 3)} messages={m} />
        )}
      </section>
    </WorkspacePage>
  );
}
