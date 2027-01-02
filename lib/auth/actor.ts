import { cache } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Actor } from './authorize';
import type { Role } from './capabilities';
import { askSession, inTime } from './session';

export function actorFromRows(
  userId: string,
  staff: { role: Role } | null,
  memberships: {
    workspace_id: string;
    revoked_at: string | null;
    suspended_at?: string | null;
  }[],
): Actor {
  const suspendedWorkspaceIds = [
    ...new Set(
      memberships
        .filter((row) => row.revoked_at === null && row.suspended_at != null)
        .map((row) => row.workspace_id),
    ),
  ];
  return {
    userId,
    role: staff?.role ?? null,
    activeWorkspaceIds: [
      ...new Set(
        memberships
          .filter((row) => row.revoked_at === null && row.suspended_at == null)
          .map((row) => row.workspace_id),
      ),
    ],
    ...(suspendedWorkspaceIds.length ? { suspendedWorkspaceIds } : {}),
  };
}

export async function loadActorRows(
  client: SupabaseClient,
  userId: string,
): Promise<Actor | null> {
  const [staff, memberships] = await Promise.all([
    client
      .from('staff_profiles')
      .select('role')
      .eq('user_id', userId)
      .maybeSingle(),
    client
      .from('workspace_memberships')
      .select('workspace_id, revoked_at')
      .eq('user_id', userId),
  ]);
  if (staff.error || memberships.error) return null;
  const rows = memberships.data ?? [];
  const suspendedResult = await client.rpc('actor_suspended_workspaces');
  if (suspendedResult.error) return null;
  const suspended = new Set(
    Array.isArray(suspendedResult.data)
      ? suspendedResult.data.filter(
          (id): id is string => typeof id === 'string',
        )
      : [],
  );
  return actorFromRows(
    userId,
    staff.data,
    rows.map((row) => ({
      ...row,
      suspended_at: suspended.has(row.workspace_id) ? 'suspended' : null,
    })),
  );
}

/** The person, `null` for nobody signed in, `unknown` when it could not be asked. */
async function askActor(): Promise<Actor | null | 'unknown'> {
  try {
    const { createSessionClient } = await import('../supabase/server');
    const client = await createSessionClient();
    if (!client) return null;
    const session = await askSession(client);
    if (session.status !== 'in')
      return session.status === 'out' ? null : 'unknown';
    return (await inTime(loadActorRows(client, session.user.id))) ?? 'unknown';
  } catch {
    return 'unknown';
  }
}
const askCachedActor = cache(askActor);

/** The page's own error view answers it. Nothing of the page has been read by then. */
export class ActorUnavailable extends Error {
  constructor() {
    super('actor_unavailable');
    this.name = 'ActorUnavailable';
  }
}

async function certain(asked: Actor | null | 'unknown'): Promise<Actor> {
  if (asked === 'unknown') throw new ActorUnavailable();
  if (asked) return asked;
  const { redirect } = await import('next/navigation');
  return redirect('/login');
}
const known = (asked: Actor | null | 'unknown') =>
  asked === 'unknown' ? null : asked;

/** null whenever nobody is known for certain, whatever the reason: whoever gets null opens nothing. */
export const getActor = async (): Promise<Actor | null> =>
  known(await askActor());
export const getCachedActor = async (): Promise<Actor | null> =>
  known(await askCachedActor());

export const requireActor = async (): Promise<Actor> =>
  certain(await askActor());
export const requireCachedActor = async (): Promise<Actor> =>
  certain(await askCachedActor());
