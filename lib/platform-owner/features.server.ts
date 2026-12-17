import 'server-only';
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import {
  defaultFeatureState,
  isFeatureEnabled,
  type FeatureId,
  type FeatureState,
} from './features';

export async function loadWorkspaceFeatures(
  workspaceId: string,
): Promise<FeatureState | null> {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner') return null;
  const client = await createSessionClient();
  if (!client) return null;
  const { data, error } = await client.rpc('po_workspace_features_read', {
    p_workspace_id: workspaceId,
  });
  if (error || !data || typeof data !== 'object') return null;
  const payload = data as {
    status?: string;
    features?: Record<string, unknown>;
  };
  if (payload.status !== 'ok' || !payload.features) return null;
  const state = defaultFeatureState();
  for (const id of Object.keys(state) as FeatureId[])
    state[id] = isFeatureEnabled(
      { ...state, [id]: payload.features[id] === true },
      id,
    );
  return state;
}

/** Server guard helper: the RPC read is PO scoped, while enforcement lives in SQL for workspace actors. */
export async function isWorkspaceFeatureEnabled(
  workspaceId: string,
  featureId: FeatureId,
): Promise<boolean> {
  const state = await loadWorkspaceFeatures(workspaceId);
  return state ? isFeatureEnabled(state, featureId) : false;
}
