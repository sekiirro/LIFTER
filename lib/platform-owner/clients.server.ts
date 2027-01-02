import 'server-only';
import { cache } from 'react';
import { getActor } from '../auth/actor';
import {
  readListPlace,
  type ListQuestion,
  type PlaceInList,
} from '../client-directory/owner-list.server';
import { createSessionClient } from '../supabase/server';

/** The signed-in Platform Owner's own database session, or null. The database checks again. */
export const clientsOwner = cache(async () => {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner') return null;
  const session = await createSessionClient();
  return session ? { actor, session } : null;
});

/** Who stands beside one client of the Platform Owner's list. */
export async function readPlace(
  query: ListQuestion,
  client: string | null = null,
): Promise<PlaceInList | null> {
  const owner = await clientsOwner();
  return owner
    ? readListPlace(owner.session, owner.actor, null, query, client)
    : null;
}
