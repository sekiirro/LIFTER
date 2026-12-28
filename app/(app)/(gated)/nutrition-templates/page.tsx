import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { ChooseWorkspace } from '../../../../components/po/deck/ChooseWorkspace';
import {
  TemplatePage,
  TemplatesNotice,
} from '../../../../components/plans/nutrition/nx/TemplatePage';
import { EmptyState } from '../../../../components/ui/States';
import { requireActor } from '../../../../lib/auth/actor';
import { isUuid } from '../../../../lib/client-notes/validation';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n';
import { ownerContext } from '../../../../lib/owner-operations/read';
import { resolveTrainerWorkspace } from '../../../../lib/trainer-portal/workspace';
import { LiveTemplates } from '../../../../components/plan-discovery/LiveTemplates';
import { startPlans } from '../../../../lib/plan-discovery/library.server';

/** What the address asks for, for whoever may see this workspace. */
function Templates({
  workspaceId,
  locale,
  params,
  owner = false,
}: {
  workspaceId: string;
  locale: 'ar' | 'en';
  params: { template?: string };
  owner?: boolean;
}) {
  // Writing the food of a template is Nutrition Lab's work.
  if (params.template)
    return (
      <TemplatePage
        workspaceId={workspaceId}
        locale={locale}
        template={params.template}
      />
    );
  return (
    <LiveTemplates
      key={workspaceId}
      workspaceId={workspaceId}
      owner={owner}
      {...startPlans(workspaceId, locale)}
    />
  );
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string;
    template?: string;
  }>;
}) {
  const [actor, params, store] = await Promise.all([
    requireActor(),
    searchParams,
    cookies(),
  ]);
  if (actor.role === 'trainer') {
    // Trainer Portal (TP-BG-08): same directory; reads are RLS-scoped by coaching_work.
    const trainerWorkspace = await resolveTrainerWorkspace(
      actor,
      params.workspace,
    );
    if (!trainerWorkspace) notFound();
    return (
      <Templates
        workspaceId={trainerWorkspace}
        locale={parseLocale(store.get(LOCALE_COOKIE)?.value)}
        params={params}
      />
    );
  }
  if (actor.role !== 'workspace_owner' && actor.role !== 'platform_owner')
    notFound();
  if (actor.role === 'platform_owner' && params.workspace === undefined)
    return <ChooseWorkspace page="nutritionTemplates" />;
  const { workspace: workspaceId } = await ownerContext(
    params.workspace,
    actor,
  );
  if (workspaceId && !isUuid(workspaceId)) notFound();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  if (workspaceId)
    return (
      <Templates
        workspaceId={workspaceId}
        locale={locale}
        params={params}
        owner={actor.role === 'platform_owner'}
      />
    );
  return (
    <TemplatesNotice locale={locale}>
      <EmptyState title={getMessages(locale)['wo.noWorkspace']} />
    </TemplatesNotice>
  );
}
