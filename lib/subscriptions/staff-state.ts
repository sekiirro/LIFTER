import 'server-only';
import { getActor } from '../auth/actor';
import { authorize } from '../auth/authorize';
import { createSessionClient } from '../supabase/server';
import {
  parseStaffSubscriptionState,
  type StaffStateResult,
} from './staff-model';

/** Freeze/renewal facts for one client (RPC staff_subscription_state). */
export async function loadStaffSubscriptionState(
  workspaceId: string,
  clientId: string,
): Promise<StaffStateResult> {
  try {
    const actor = await getActor();
    if (
      !actor ||
      !authorize(actor, 'coaching_work', workspaceId) ||
      !authorize(actor, 'manage_freeze', workspaceId)
    )
      return { status: 'forbidden' };
    const client = await createSessionClient();
    if (!client) return { status: 'unavailable' };
    const { data, error } = await client.rpc('staff_subscription_state', {
      p_workspace_id: workspaceId,
      p_client_id: clientId,
    });
    if (error) return { status: 'unavailable' };
    return parseStaffSubscriptionState(data);
  } catch {
    return { status: 'unavailable' };
  }
}
