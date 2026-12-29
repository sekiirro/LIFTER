import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { performanceAddress } from '../../../../../lib/platform-owner/performance-redirect';
import { requireActor } from '../../../../../lib/auth/actor';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n/index';
import { ownerContext } from '../../../../../lib/owner-operations/read';
import { EmptyState } from '../../../../../components/ui/States';
import { ToastProvider } from '../../../../../components/ui/Toast';
import { readTrainerCheckins } from '../../../../../lib/workforce/checkins';
import { TrainerCheckinsView } from '../../../../../components/workforce/TrainerCheckinsView';
import {
  confirmTrainerFollowupAction,
  loadMoreTrainerCheckinsAction,
} from '../../../workforce/check-ins/actions';
import { createSessionClient } from '../../../../../lib/supabase/server';
import { isUuid } from '../../../../../lib/client-access/portal-projection';
import { ensureRequestedWorkspace } from '../../../../../lib/workspaces/switcher';
import { LiveFollowUps } from '../../../../../components/wo/coaches/Live';
import { Opening } from '../../../../../components/wo/coaches/Opening';
import { readWork } from '../../../../../lib/team/work.server';

export default async function TrainerCheckinsPage({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string | string[];
    from?: string | string[];
    to?: string | string[];
    trainer?: string | string[];
    open?: string | string[];
  }>;
}) {
  const actor = await requireActor();
  // The Platform Owner answers follow-ups in Team, Performance. The workspace, month and coach of the address go along.
  if (actor.role === 'platform_owner')
    redirect(await performanceAddress('/check-ins', searchParams));
  // A gym owner's queue, by coach. What follows it belongs to the other roles.
  if (actor.role === 'workspace_owner') {
    const query = await searchParams;
    const { workspace, messages: m } = await ownerContext(
      query.workspace,
      actor,
    );
    if (!workspace)
      return (
        <main className="mx-auto flex w-full max-w-[var(--content-width)] flex-col gap-4 px-4 py-6 md:px-5 md:py-8">
          <h1 className="m-0 text-title-1 text-label">
            {m['workforce.checkin.title']}
          </h1>
          <EmptyState title={m['wo.noWorkspace']} />
        </main>
      );
    const item = isUuid(query.open) ? query.open : undefined;
    return (
      <Suspense key={workspace} fallback={<Opening page="follow" />}>
        <LiveFollowUps
          ws={workspace}
          first={readWork(workspace, { kind: 'checkin', item })}
        />
      </Suspense>
    );
  }
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const messages = getMessages(locale);
  if (actor.role !== 'trainer') {
    return (
      <ToastProvider dismissLabel={messages['toast.dismiss']}>
        <TrainerCheckinsView
          workspaceId=""
          locale={locale}
          checkins={[]}
          denied={true}
          confirmFollowup={confirmTrainerFollowupAction}
        />
      </ToastProvider>
    );
  }

  const client = await createSessionClient();
  if (!client) {
    return (
      <ToastProvider dismissLabel={messages['toast.dismiss']}>
        <TrainerCheckinsView
          workspaceId=""
          locale={locale}
          checkins={[]}
          denied={true}
          confirmFollowup={confirmTrainerFollowupAction}
        />
      </ToastProvider>
    );
  }

  // Resolve workspace
  if (actor.activeWorkspaceIds.length === 0) {
    return (
      <ToastProvider dismissLabel={messages['toast.dismiss']}>
        <TrainerCheckinsView
          workspaceId=""
          locale={locale}
          checkins={[]}
          denied={true}
          confirmFollowup={confirmTrainerFollowupAction}
        />
      </ToastProvider>
    );
  }
  const { data: workspaces, error: wsError } = await client
    .from('workspaces')
    .select('id,name')
    .order('name')
    .in('id', actor.activeWorkspaceIds);
  if (wsError) {
    return (
      <ToastProvider dismissLabel={messages['toast.dismiss']}>
        <TrainerCheckinsView
          workspaceId=""
          locale={locale}
          checkins={[]}
          error={true}
          confirmFollowup={confirmTrainerFollowupAction}
        />
      </ToastProvider>
    );
  }
  if (!workspaces?.length) {
    return (
      <ToastProvider dismissLabel={messages['toast.dismiss']}>
        <TrainerCheckinsView
          workspaceId=""
          locale={locale}
          checkins={[]}
          denied={true}
          confirmFollowup={confirmTrainerFollowupAction}
        />
      </ToastProvider>
    );
  }

  const sp = await searchParams;
  const requestedWs = Array.isArray(sp.workspace)
    ? sp.workspace[0]
    : sp.workspace;
  const resolvedWorkspaces = await ensureRequestedWorkspace(
    client,
    actor,
    workspaces as { id: string; name: string }[],
    requestedWs,
  );
  const matchedWorkspace = requestedWs
    ? resolvedWorkspaces.find((w) => w.id === requestedWs)
    : undefined;
  const activeWorkspace = matchedWorkspace ?? resolvedWorkspaces[0]!;

  // Resolve Cairo date range (default +/- 30 days)
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now); // 'YYYY-MM-DD'

  const cairoToday = new Date(`${parts}T00:00:00Z`);
  const defaultFromDate = new Date(cairoToday.getTime() - 30 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const defaultToDate = new Date(cairoToday.getTime() + 14 * 86_400_000)
    .toISOString()
    .slice(0, 10);

  const fromDate =
    (Array.isArray(sp.from) ? sp.from[0] : sp.from) || defaultFromDate;
  const toDate = (Array.isArray(sp.to) ? sp.to[0] : sp.to) || defaultToDate;

  const result = await readTrainerCheckins({
    workspaceId: activeWorkspace.id,
    from: fromDate,
    to: toDate,
  });

  if (result.status === 'denied') {
    return (
      <ToastProvider dismissLabel={messages['toast.dismiss']}>
        <TrainerCheckinsView
          key={JSON.stringify([
            activeWorkspace.id,
            fromDate,
            toDate,
            locale,
            'denied',
          ])}
          workspaceId={activeWorkspace.id}
          locale={locale}
          checkins={[]}
          denied={true}
          confirmFollowup={confirmTrainerFollowupAction}
        />
      </ToastProvider>
    );
  }

  if (result.status === 'error') {
    return (
      <ToastProvider dismissLabel={messages['toast.dismiss']}>
        <TrainerCheckinsView
          key={JSON.stringify([
            activeWorkspace.id,
            fromDate,
            toDate,
            locale,
            'error',
          ])}
          workspaceId={activeWorkspace.id}
          locale={locale}
          checkins={[]}
          error={true}
          confirmFollowup={confirmTrainerFollowupAction}
        />
      </ToastProvider>
    );
  }

  const trainerId =
    typeof sp.trainer === 'string' && isUuid(sp.trainer) ? sp.trainer : null;

  return (
    <ToastProvider dismissLabel={messages['toast.dismiss']}>
      <TrainerCheckinsView
        key={JSON.stringify([
          activeWorkspace.id,
          fromDate,
          toDate,
          locale,
          trainerId,
        ])}
        trainerId={trainerId}
        clearTrainerHref={`/workforce/check-ins?${new URLSearchParams({
          workspace: activeWorkspace.id,
          from: fromDate,
          to: toDate,
        })}`}
        workspaceId={activeWorkspace.id}
        locale={locale}
        windowFrom={fromDate}
        windowTo={toDate}
        windowToday={parts}
        windowDays={Math.round(
          (cairoToday.getTime() - new Date(`${fromDate}T00:00:00Z`).getTime()) /
            86_400_000,
        )}
        checkins={result.checkins}
        hasMore={result.checkins.length === 100}
        onLoadMore={loadMoreTrainerCheckinsAction.bind(null, {
          workspaceId: activeWorkspace.id,
          from: fromDate,
          to: toDate,
        })}
        confirmFollowup={confirmTrainerFollowupAction}
      />
    </ToastProvider>
  );
}
