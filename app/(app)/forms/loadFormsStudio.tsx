import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { LiveStudio } from '../../../components/forms-studio/live/LiveStudio';
import { MasterIntake } from '../../../components/forms-studio/master/MasterIntake';
import { ChooseWorkspace } from '../../../components/po/deck/ChooseWorkspace';
import type { Actor } from '../../../lib/auth/authorize';
import { roleHasCapability } from '../../../lib/auth/capabilities';
import { readWorkspaceBrand } from '../../../lib/client-portal/brand';
import { deriveBrand, parseHex } from '../../../lib/design/color';
import { LOCALE_COOKIE, parseLocale } from '../../../lib/design/preferences';
import { brandToCssVars } from '../../../lib/design/tokens-css';
import {
  readReplies,
  readStudio,
} from '../../../lib/forms-studio/studio.server';
import { pageOf } from '../../../lib/forms-studio/pages';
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
  tab?: string | string[],
  view?: string | string[],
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

  // The master intake belongs to the platform, so it opens without a workspace. Everything else here needs one.
  const master = role === 'po' && tab === 'master';
  if (role === 'po' && requested === undefined)
    return master ? (
      <MasterIntake locale={await locale()} />
    ) : (
      <ChooseWorkspace page="forms" />
    );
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

  if (master)
    return <MasterIntake locale={await locale()} workspaceId={workspace.id} />;

  const [facts, replies, brand] = await Promise.all([
    readStudio(client, workspace.id).catch(() => null),
    // Only the first screen shows something of the answers. A form's own pages ask for theirs when they show them.
    readReplies(client, workspace.id, null, {
      answers: pageOf(view) === 'library',
    }).catch(() => null),
    // Owners and trainers already work inside their workspace's colours.
    role === 'po' ? readWorkspaceBrand(client, workspace.id) : null,
  ]);
  return (
    <LiveStudio
      key={workspace.id}
      workspaceId={workspace.id}
      person={actor.userId}
      role={role}
      first={{ facts, replies }}
      phoneStyle={
        brand?.color && parseHex(brand.color)
          ? brandToCssVars(deriveBrand(brand.color))
          : undefined
      }
    />
  );
}

const locale = async () =>
  parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
