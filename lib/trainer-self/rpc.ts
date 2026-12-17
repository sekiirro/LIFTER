import 'server-only';
import type { Actor } from '../auth/authorize';
import { isUuid } from '../client-access/portal-projection';

export type TrainerSelfRpc = {
  rpc(
    name: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: unknown }>;
};

export type TrainerSelfResult<T> =
  { status: 'ok'; data: T } | { status: 'denied' | 'unavailable' };

/** App wall (active trainer membership), then the database wall in the RPC. */
export async function callTrainerSelf<T>(
  client: TrainerSelfRpc,
  actor: Actor,
  workspaceId: string,
  name: string,
  args: Record<string, unknown>,
  parse: (value: unknown) => T | null,
): Promise<TrainerSelfResult<T>> {
  if (
    actor.role !== 'trainer' ||
    !isUuid(workspaceId) ||
    !actor.activeWorkspaceIds.includes(workspaceId)
  )
    return { status: 'denied' };
  try {
    const { data, error } = await client.rpc(name, {
      p_workspace_id: workspaceId,
      ...args,
    });
    if (error)
      return {
        status:
          (error as { code?: unknown }).code === '42501'
            ? 'denied'
            : 'unavailable',
      };
    const parsed = parse(data);
    return parsed === null
      ? { status: 'unavailable' }
      : { status: 'ok', data: parsed };
  } catch {
    return { status: 'unavailable' };
  }
}
