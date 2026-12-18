import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { LiveFormsStudio } from '../../../components/tp/forms-studio/LiveFormsStudio';
import type { Actor } from '../../../lib/auth/authorize';
import { roleHasCapability } from '../../../lib/auth/capabilities';
import { LOCALE_COOKIE, parseLocale } from '../../../lib/design/preferences';
import { createSessionClient } from '../../../lib/supabase/server';
import { ensureRequestedWorkspace } from '../../../lib/workspaces/switcher';

/**
 * The one server loader behind `/forms` (platform and workspace owners) and `/studio/forms`
 * (trainers): authoring capability, the viewer's authorized workspaces, and a 404 for any
 * `?workspace=` outside them.
 */
export async function loadFormsStudio(
  actor: Actor,
  requested: string | string[] | undefined,
) {
  const role =
    actor.role === 'platform_owner'
      ? 'po'
      : actor.role === 'workspace_owner'
        ? 'wo'
        : actor.role === 'trainer'
          ? 'trainer'
          : null;
  if (!role || !roleHasCapability(actor.role!, 'author_forms')) notFound();

  const client = await createSessionClient();
  if (!client) notFound();
  let query = client.from('workspaces').select('id,name').order('name');
  if (role !== 'po') {
    if (actor.activeWorkspaceIds.length === 0) notFound();
    query = query.in('id', actor.activeWorkspaceIds);
  }
  const { data, error } = await query;
  if (error) throw new Error('Unable to load authorized workspaces');
  const workspaces = await ensureRequestedWorkspace(
    client,
    actor,
    (data ?? []) as { id: string; name: string }[],
    requested,
  );
  const workspace =
    requested === undefined
      ? workspaces[0]
      : workspaces.find(({ id }) => id === requested);
  if (!workspace) notFound();

  return (
    <LiveFormsStudio
      key={workspace.id}
      locale={parseLocale((await cookies()).get(LOCALE_COOKIE)?.value)}
      role={role}
      workspaceId={workspace.id}
      // The trainer shell has its own workspace switcher.
      workspaces={role === 'trainer' ? undefined : workspaces}
      basePath={role === 'trainer' ? '/studio/forms' : '/forms'}
    />
  );
}
