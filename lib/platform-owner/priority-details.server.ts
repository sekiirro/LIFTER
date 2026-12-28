import 'server-only';
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import { parsePriorityDetails, type PriorityDetails } from './priority-details';

/** null: it could not be read. Never rejects, so a page may stream it. */
export async function readPriorityDetails(): Promise<PriorityDetails | null> {
  try {
    const actor = await getActor();
    if (!actor || actor.deleted || actor.role !== 'platform_owner') return null;
    const client = await createSessionClient();
    if (!client) return null;
    const { data, error } = await client.rpc('po_priority_details');
    return error ? null : parsePriorityDetails(data);
  } catch {
    return null;
  }
}
