import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { requireActor } from '../../../../../lib/auth/actor';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n/index';
import { ownerUrl } from '../../../../../lib/owner-operations/read';
import { EmptyState } from '../../../../../components/ui/States';
import { ToastProvider } from '../../../../../components/ui/Toast';
import { readTrainerCheckins } from '../../../../../lib/workforce/checkins';
import { TrainerCheckinsView } from '../../../../../components/workforce/TrainerCheckinsView';
import {
  confirmTrainerFollowupAction,
  listFollowupDisputesAction,
  loadMoreTrainerCheckinsAction,
  resolveFollowupDisputeAction,
} from '../../../workforce/check-ins/actions';
import { createSessionClient } from '../../../../../lib/supabase/server';
import { isUuid } from '../../../../../lib/client-access/portal-projection';
import { PermissionDenied } from '../../../../../components/shell/wo/states';
import { ensureRequestedWorkspace } from '../../../../../lib/workspaces/switcher';
import { CheckinsBoard } from '../../../../../components/workforce/checkins-board/CheckinsBoard';
import { readCheckinBoard } from '../../../../../lib/workforce/checkin-board';
import { toBoardRow } from '../../../../../lib/workforce/checkin-board-model';
import { loadCheckinDetailAction } from '../../../workforce/check-ins/detail-actions';

export default async function TrainerCheckinsPage({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string | string[];
    from?: string | string[];
    to?: string | string[];
    trainer?: string | string[];
  }>;
}) {
  const actor = await requireActor();
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const messages = getMessages(locale);
  // FR-030 (BE-16): the Workspace Owner reads the workspace review queue and completes follow-ups; a reader denial
  // (e.g. access lost) still shows the honest not-permitted state with workspace-scoped links.
  const isOwner = actor.role === 'workspace_owner';
  const makeOwnerDenied = (workspaceId: string) => (
    <PermissionDenied
      title={messages['s93.checkins.deniedTitle']}
      body={messages['s93.checkins.deniedBody']}
      links={[
        {
          href: ownerUrl('/clients', workspaceId),
          label: messages['s93.checkins.openClients'],
        },
        {
          href: ownerUrl('/forms', workspaceId, { tab: 'rules' }),
          label: messages['s93.checkins.openRules'],
        },
      ]}
    />
  );

  // C11 permits Workspace Owners to review and complete workspace check-ins.
  // Dispute access remains separately gated to the Platform Owner below.
  if (
    !actor.role ||
    !['platform_owner', 'trainer', 'workspace_owner'].includes(actor.role)
  ) {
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
    // SOL-11: session/transport failure must route to retry error boundary, never PermissionDenied.
    if (isOwner) throw new Error('checkins_unavailable');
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
  let workspacesQuery = client
    .from('workspaces')
    .select('id,name')
    .order('name');
  if (actor.role !== 'platform_owner') {
    if (actor.activeWorkspaceIds.length === 0) {
      if (isOwner) {
        return (
          <main className="mx-auto flex w-full max-w-[var(--content-width)] flex-col gap-4 px-4 py-6 md:px-5 md:py-8">
            <h1 className="m-0 text-title-1 text-label">
              {messages['workforce.checkin.title']}
            </h1>
            <EmptyState title={messages['wo.noWorkspace']} />
          </main>
        );
      }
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
    workspacesQuery = workspacesQuery.in('id', actor.activeWorkspaceIds);
  }

  const { data: workspaces, error: wsError } = await workspacesQuery;
  if (wsError) {
    // SOL-11: workspace query transport error -> retry error boundary, not permission denial.
    if (isOwner) throw new Error('checkins_unavailable');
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
    if (isOwner) {
      return (
        <main className="mx-auto flex w-full max-w-[var(--content-width)] flex-col gap-4 px-4 py-6 md:px-5 md:py-8">
          <h1 className="m-0 text-title-1 text-label">
            {messages['workforce.checkin.title']}
          </h1>
          <EmptyState title={messages['wo.noWorkspace']} />
        </main>
      );
    }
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
  // SOL-11: invalid/foreign workspace scope returns not-found (Ghost 404) for WO and PO.
  if (
    (isOwner || actor.role === 'platform_owner') &&
    requestedWs !== undefined &&
    !matchedWorkspace
  ) {
    notFound();
  }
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

  const result = await (isOwner ? readCheckinBoard : readTrainerCheckins)({
    workspaceId: activeWorkspace.id,
    from: fromDate,
    to: toDate,
  });

  if (result.status === 'denied') {
    if (isOwner) return makeOwnerDenied(activeWorkspace.id);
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
    // Owner read failure: route error boundary (R01 fetch-error with retry), not the shared trainer view.
    if (isOwner) throw new Error('checkins_unavailable');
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

  if (isOwner) {
    return (
      <CheckinsBoard
        key={JSON.stringify([
          activeWorkspace.id,
          fromDate,
          toDate,
          locale,
          trainerId,
        ])}
        workspaceId={activeWorkspace.id}
        locale={locale}
        rows={result.checkins.map(toBoardRow)}
        nowIso={now.toISOString()}
        windowFrom={fromDate}
        windowTo={toDate}
        today={parts}
        windowDays={Math.round(
          (cairoToday.getTime() - new Date(`${fromDate}T00:00:00Z`).getTime()) /
            86_400_000,
        )}
        truncated={'truncated' in result && result.truncated === true}
        initialTrainerId={trainerId}
        confirmFollowup={confirmTrainerFollowupAction}
        loadDetail={loadCheckinDetailAction}
      />
    );
  }

  const disputePage =
    actor.role === 'platform_owner'
      ? await listFollowupDisputesAction(activeWorkspace.id)
      : undefined;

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
        disputes={
          disputePage?.status === 'ok'
            ? (disputePage.disputes ?? [])
            : undefined
        }
        disputesHasMore={
          disputePage?.status === 'ok' && disputePage.hasMore === true
        }
        onLoadMoreDisputes={
          actor.role === 'platform_owner'
            ? listFollowupDisputesAction.bind(null, activeWorkspace.id)
            : undefined
        }
        resolveDispute={
          actor.role === 'platform_owner'
            ? resolveFollowupDisputeAction
            : undefined
        }
      />
    </ToastProvider>
  );
}
