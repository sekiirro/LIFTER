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
import { TrainerCheckinsView } from '../../../../../components/workforce/TrainerCheckinsView';
import { confirmTrainerFollowupAction } from '../../../workforce/check-ins/actions';
import { isUuid } from '../../../../../lib/client-access/portal-projection';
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
  // A coach has a review of their own, without the other coaches. This address shows the whole gym's.
  if (actor.role === 'trainer') {
    const { workspace } = await searchParams;
    redirect(
      `/trainer-check-ins${isUuid(workspace) ? `?workspace=${workspace}` : ''}`,
    );
  }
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
