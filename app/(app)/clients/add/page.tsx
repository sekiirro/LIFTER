import { notFound, redirect } from 'next/navigation';
import { requireCachedActor } from '../../../../lib/auth/actor';
import { authorize } from '../../../../lib/auth/authorize';
import { enforceRouteGate } from '../../../../lib/route-gate';
import { isUuid } from '../../../../lib/registration-links/validation';
import { createSessionClient } from '../../../../lib/supabase/server';

/**
 * Adding a client is a window over the list. This address stays for old links, Home and the menu: whoever may use it lands on
 * the list with the window open. Not remembered by the browser (307), and nothing but the checked gym goes along.
 * It stands outside (gated) because the loading page there would answer 200 first; the same gate is asked here.
 */
export default async function AddClientPage({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string | string[];
    method?: string | string[];
  }>;
}) {
  const actor = await requireCachedActor();
  await enforceRouteGate(actor);
  const { workspace, method } = await searchParams;
  if (
    !isUuid(workspace) ||
    !authorize(actor, 'approve_registration', workspace) ||
    (method !== undefined && method !== 'manual')
  )
    notFound();
  const session = await createSessionClient();
  const scope = await session
    ?.from('workspaces')
    .select('id')
    .eq('id', workspace)
    .maybeSingle();
  if (scope && !scope.error && !scope.data) notFound();
  redirect(`/clients?${new URLSearchParams({ workspace, add: 'client' })}`);
}
