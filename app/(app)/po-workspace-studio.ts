'use server';

/**
 * What the Workspace Studio can change. Every save goes through the service that already owns it, and says what the page
 * was showing, so nothing is ever written over somebody else's change.
 */
import { getActor } from '../../lib/auth/actor';
import {
  FEATURES,
  prerequisites,
  type FeatureState,
} from '../../lib/platform-owner/features';
import {
  featuresFrom,
  type Cursor,
  type Limits,
} from '../../lib/platform-owner/workspace-studio-model';
import {
  readOlderChanges,
  readWorkspaceStudio,
} from '../../lib/platform-owner/workspace-studio-page.server';
import { isUuid } from '../../lib/registration-links/validation';
import { createSessionClient } from '../../lib/supabase/server';

/** `changed`: somebody else saved first, and nothing of this was written. */
export type Saved = 'ok' | 'failed' | 'changed';

async function owner() {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner') return null;
  return createSessionClient();
}
const statusOf = (v: unknown) =>
  v && typeof v === 'object' ? (v as { status?: unknown }).status : undefined;

export async function readStudioAction(id: string) {
  return readWorkspaceStudio(id);
}
export async function olderChangesAction(id: string, before: Cursor) {
  return readOlderChanges(id, before);
}

const isLimit = (v: unknown) =>
  v === null || (Number.isSafeInteger(v) && (v as number) > 0);
const isLimits = (v: unknown): v is Limits =>
  Boolean(v) &&
  typeof v === 'object' &&
  (['clients', 'trainers', 'sales'] as const).every((k) =>
    isLimit((v as Limits)[k]),
  );

/** `reviewed` are the expired accounts the owner has just seen and agreed to delete. */
export async function saveLimitsAction(
  id: string,
  next: Limits,
  seen: Limits,
  reviewed: string[] | null,
): Promise<Saved> {
  if (
    !isUuid(id) ||
    !isLimits(next) ||
    !isLimits(seen) ||
    !(reviewed === null || (Array.isArray(reviewed) && reviewed.every(isUuid)))
  )
    return 'failed';
  try {
    const client = await owner();
    if (!client) return 'failed';
    const { data, error } = await client.rpc(
      reviewed ? 'po_confirm_workspace_limits' : 'po_set_workspace_limits',
      {
        p_workspace_id: id,
        p_max_clients: next.clients,
        p_max_trainers: next.trainers,
        p_max_sales: next.sales,
        ...(reviewed ? { p_reviewed_ids: reviewed } : null),
        p_seen: {
          max_clients: seen.clients,
          max_trainers: seen.trainers,
          max_sales: seen.sales,
        },
      },
    );
    if (error) return 'failed';
    switch (statusOf(data)) {
      case 'ok':
        return 'ok';
      /* The limit moved, or other people fill the seats now: the page looks again before it asks again. */
      case 'changed_elsewhere':
      case 'changed':
      case 'review_required':
        return 'changed';
      default:
        return 'failed';
    }
  } catch {
    return 'failed';
  }
}

export async function saveFeaturesAction(
  id: string,
  next: FeatureState,
  seen: FeatureState,
): Promise<Saved> {
  const valid = (s: unknown): s is FeatureState =>
    Boolean(s) &&
    typeof s === 'object' &&
    FEATURES.every((f) => typeof (s as FeatureState)[f.id] === 'boolean');
  if (!isUuid(id) || !valid(next) || !valid(seen)) return 'failed';
  try {
    const client = await owner();
    if (!client) return 'failed';
    const read = async () => {
      const { data, error } = await client.rpc('po_workspace_features_read', {
        p_workspace_id: id,
      });
      return error ? null : featuresFrom(data);
    };
    const now = await read();
    if (!now) return 'failed';
    if (FEATURES.some((f) => now[f.id] !== seen[f.id])) return 'changed';
    /* What others need comes on first and goes off last, so no step undoes another. */
    const deep = (f: (typeof FEATURES)[number]) => prerequisites(f.id).length;
    const steps = FEATURES.filter((f) => next[f.id] !== now[f.id]).sort(
      (a, b) =>
        Number(next[b.id]) - Number(next[a.id]) ||
        (next[a.id] ? deep(a) - deep(b) : deep(b) - deep(a)),
    );
    for (const f of steps) {
      const { data, error } = await client.rpc('po_set_workspace_feature', {
        p_workspace_id: id,
        p_feature_id: f.id,
        p_enabled: next[f.id],
      });
      if (error || statusOf(data) !== 'ok') return 'failed';
    }
    return 'ok';
  } catch {
    return 'failed';
  }
}

export async function lifecycleAction(
  id: string,
  action: 'suspend' | 'reactivate' | 'archive' | 'unarchive',
): Promise<Saved> {
  if (!isUuid(id)) return 'failed';
  try {
    const client = await owner();
    if (!client) return 'failed';
    const { data, error } = await client.rpc('po_set_workspace_lifecycle', {
      p_workspace_id: id,
      p_action: action,
    });
    return !error && statusOf(data) === 'ok' ? 'ok' : 'failed';
  } catch {
    return 'failed';
  }
}
