import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { FoodLibraryFrame } from '../../../../components/food-library/FoodLibraryFrame';
import { EmptyState } from '../../../../components/ui/States';
import { requireActor } from '../../../../lib/auth/actor';
import { isUuid } from '../../../../lib/client-notes/validation';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n';
import { ownerContext } from '../../../../lib/owner-operations/read';
import { NutritionTemplateDirectory } from '../../food-library/NutritionTemplateDirectory';
import { resolveTrainerWorkspace } from '../../../../lib/trainer-portal/workspace';

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string;
    template?: string;
    status?: string;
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
      <NutritionTemplateDirectory
        workspaceId={trainerWorkspace}
        locale={parseLocale(store.get(LOCALE_COOKIE)?.value)}
        template={params.template}
        archived={params.status === 'archived'}
      />
    );
  }
  if (actor.role !== 'workspace_owner' && actor.role !== 'platform_owner')
    notFound();
  const { workspace: workspaceId } = await ownerContext(
    params.workspace,
    actor,
  );
  if (workspaceId && !isUuid(workspaceId)) notFound();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  if (workspaceId)
    return (
      <NutritionTemplateDirectory
        workspaceId={workspaceId}
        locale={locale}
        template={params.template}
        archived={params.status === 'archived'}
      />
    );
  return (
    <FoodLibraryFrame
      locale={locale}
      workspaceId={null}
      tab={null}
      title={locale === 'ar' ? 'قوالب التغذية' : 'Nutrition templates'}
    >
      <EmptyState title={getMessages(locale)['wo.noWorkspace']} />
    </FoodLibraryFrame>
  );
}
