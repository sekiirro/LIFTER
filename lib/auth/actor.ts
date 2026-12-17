import { cache } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Actor } from './authorize';
import type { Role } from './capabilities';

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

export async function getActor(): Promise<Actor | null> {
  try {
    const { createSessionClient } = await import('../supabase/server');
    const client = await createSessionClient();
    if (!client) return null;
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) return null;
    return await loadActorRows(client, data.user.id);
  } catch {
    return null;
  }
}

export async function requireActor(): Promise<Actor> {
  const actor = await getActor();
  if (actor) return actor;
  const { redirect } = await import('next/navigation');
  return redirect('/login');
}

export const getCachedActor = cache(getActor);

export async function requireCachedActor(): Promise<Actor> {
  const actor = await getCachedActor();
  if (actor) return actor;
  const { redirect } = await import('next/navigation');
  return redirect('/login');
}
