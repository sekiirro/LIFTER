import { createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { FoodLibrary } from '../../../../components/food-library/gram/Library';
import { requireActor } from '../../../../lib/auth/actor';
import { ownerContext } from '../../../../lib/owner-operations/read';
import { resolveTrainerWorkspace } from '../../../../lib/trainer-portal/workspace';
import { isUuid } from '../../../../lib/client-notes/validation';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { templatesHref } from '../../../../lib/food-library/model';

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string;
    tab?: string;
    template?: string;
  }>;
}) {
  const [actor, params, store] = await Promise.all([
    requireActor(),
    searchParams,
    cookies(),
  ]);
  if (
    actor.role !== 'workspace_owner' &&
    actor.role !== 'platform_owner' &&
    actor.role !== 'trainer'
  )
    notFound();
  if (params.tab === 'templates')
    redirect(templatesHref(params.workspace, params.template));
  // Trainer Portal (TP-BG-08): trainers browse the same catalog (catalog_search is staff-readable).
  const workspaceId =
    actor.role === 'trainer'
      ? ((await resolveTrainerWorkspace(actor, params.workspace)) ?? notFound())
      : (await ownerContext(params.workspace, actor)).workspace;
  if (workspaceId && !isUuid(workspaceId)) notFound();
  return (
    <FoodLibrary
      // Another gym is another page: nothing read for the one before stays on it.
      key={workspaceId ?? 'all'}
      setup={{
        locale: parseLocale(store.get(LOCALE_COOKIE)?.value),
        role: actor.role,
        workspaceId: workspaceId ?? null,
        user: actor.userId,
        person: createHash('sha256')
          .update(actor.userId)
          .digest('hex')
          .slice(0, 12),
      }}
    />
  );
}
