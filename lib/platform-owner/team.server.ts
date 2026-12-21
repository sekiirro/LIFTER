import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getActor } from '../auth/actor';
import { readStaffDisplayNames } from '../staff/display-names';
import { createSessionClient } from '../supabase/server';
import {
  TEAM_PAGE_SIZE,
  TEAM_ROLES,
  isUuid,
  type PersonDetail,
  type TeamDirectory,
  type TeamMembership,
  type TeamPerson,
  type TeamQuery,
  type TeamRole,
} from './team';

export type TeamPersonHit = {
  userId: string;
  name: string;
  email: string | null;
  role: TeamRole;
  workspaces: string[];
};

export type TeamDirectoryResult =
  | { status: 'ok'; directory: TeamDirectory }
  | { status: 'not_permitted' }
  | { status: 'unavailable' };

export type PersonDetailResult =
  | { status: 'ok'; detail: PersonDetail }
  | { status: 'not_found' }
  | { status: 'not_permitted' }
  | { status: 'unavailable' };

type ProfileRow = {
  user_id: string;
  role: TeamRole;
  created_at: string;
  display_name?: string;
  email?: string | null;
  email_confirmed_at?: string | null;
  last_sign_in_at?: string | null;
};
type MembershipRow = {
  user_id: string;
  workspace_id: string;
  granted_at: string;
  revoked_at: string | null;
};

/** Memberships, workspace names, display names and trainer client counts for a set of people. */
async function hydrate(
  client: SupabaseClient,
  profiles: ProfileRow[],
): Promise<TeamPerson[] | null> {
  if (profiles.length === 0) return [];
  const ids = profiles.map((p) => p.user_id);
  const [memberships, names] = await Promise.all([
    client
      .from('workspace_memberships')
      .select('user_id, workspace_id, granted_at, revoked_at')
      .in('user_id', ids)
      .order('granted_at', { ascending: true }),
    readStaffDisplayNames(client, ids),
  ]);
  if (memberships.error) return null;
  const rows = (memberships.data ?? []) as MembershipRow[];
  const workspaceIds = [...new Set(rows.map((r) => r.workspace_id))];
  const workspaceNames = new Map<string, string>();
  if (workspaceIds.length) {
    const { data, error } = await client
      .from('workspaces')
      .select('id, name')
      .in('id', workspaceIds);
    if (error) return null;
    for (const w of (data ?? []) as { id: string; name: string }[])
      workspaceNames.set(w.id, w.name);
  }
  // Active client assignments per trainer × workspace (head counts; ≤ page size × memberships).
  const trainerActive = rows.filter(
    (r) =>
      r.revoked_at === null &&
      profiles.find((p) => p.user_id === r.user_id)?.role === 'trainer',
  );
  const counts = new Map<string, number>();
  await Promise.all(
    trainerActive.map(async (r) => {
      const { count, error } = await client
        .from('client_trainer_assignments')
        .select('id', { count: 'exact', head: true })
        .eq('trainer_user_id', r.user_id)
        .eq('workspace_id', r.workspace_id)
        .is('ended_at', null);
      if (!error) counts.set(`${r.user_id}:${r.workspace_id}`, count ?? 0);
    }),
  );
  return profiles.map((profile) => {
    const memberships: TeamMembership[] = rows
      .filter((r) => r.user_id === profile.user_id)
      .map((r) => ({
        workspaceId: r.workspace_id,
        workspaceName: workspaceNames.get(r.workspace_id) ?? '—',
        active: r.revoked_at === null,
        grantedAt: r.granted_at,
        revokedAt: r.revoked_at,
        activeClients:
          profile.role === 'trainer' && r.revoked_at === null
            ? (counts.get(`${r.user_id}:${r.workspace_id}`) ?? null)
            : null,
      }))
      .sort((a, b) => Number(b.active) - Number(a.active));
    const clientCounts = memberships
      .map((m) => m.activeClients)
      .filter((n): n is number => n !== null);
    return {
      userId: profile.user_id,
      name: names[profile.user_id] ?? '—',
      email: profile.email ?? null,
      setupPending:
        profile.email === undefined
          ? null
          : profile.email_confirmed_at === null,
      lastSignInAt: profile.last_sign_in_at ?? null,
      role: profile.role,
      createdAt: profile.created_at,
      memberships,
      activeClients:
        profile.role === 'trainer'
          ? clientCounts.reduce((sum, n) => sum + n, 0)
          : null,
    };
  });
}

export async function loadPlatformTeam(
  rawQuery: TeamQuery,
): Promise<TeamDirectoryResult> {
  // Showcase ids (ws-*) are never valid here.
  const query: TeamQuery =
    rawQuery.workspace && !isUuid(rawQuery.workspace)
      ? { ...rawQuery, workspace: null }
      : rawQuery;
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner')
    return { status: 'not_permitted' };
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' };

  let memberIds: string[] | null = null;
  let workspaceName: string | null = null;
  if (query.workspace) {
    const [members, workspace] = await Promise.all([
      client
        .from('workspace_memberships')
        .select('user_id')
        .eq('workspace_id', query.workspace)
        .is('revoked_at', null),
      client
        .from('workspaces')
        .select('name')
        .eq('id', query.workspace)
        .maybeSingle(),
    ]);
    if (members.error) return { status: 'unavailable' };
    memberIds = [
      ...new Set((members.data ?? []).map((r) => r.user_id as string)),
    ];
    workspaceName = (workspace.data as { name?: string } | null)?.name ?? null;
  }

  const summaryCounts = TEAM_ROLES.map(async (role) => {
    let q = client
      .from('staff_profiles')
      .select('user_id', { count: 'exact', head: true })
      .eq('role', role);
    if (memberIds)
      q = q.in(
        'user_id',
        memberIds.length ? memberIds : ['00000000-0000-0000-0000-000000000000'],
      );
    const { count, error } = await q;
    return error ? null : (count ?? 0);
  });

  const [page, ...summary] = await Promise.all([
    client.rpc('po_people_directory_search', {
      p_q: query.q,
      p_role: query.role === 'all' ? null : query.role,
      p_workspace_id: query.workspace,
      p_page: query.page,
      p_limit: TEAM_PAGE_SIZE,
    }),
    ...summaryCounts,
  ]);
  if (page.error) return { status: 'unavailable' };
  const result = page.data as {
    status?: string;
    total?: number;
    rows?: ProfileRow[];
  } | null;
  if (result?.status !== 'ok' || !Array.isArray(result.rows))
    return { status: 'unavailable' };
  const rows = await hydrate(client, result.rows);
  if (!rows) return { status: 'unavailable' };
  const total = Number(result.total ?? rows.length);
  return {
    status: 'ok',
    directory: {
      query,
      rows,
      total,
      pageCount: Math.max(1, Math.ceil(total / TEAM_PAGE_SIZE)),
      summary: {
        workspace_owner: summary[0] ?? null,
        trainer: summary[1] ?? null,
        sales: summary[2] ?? null,
      },
      searchAvailable: true,
      workspaceName,
    },
  };
}

export async function loadPersonDetail(
  userId: string,
): Promise<PersonDetailResult> {
  if (!isUuid(userId)) return { status: 'not_found' };
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner')
    return { status: 'not_permitted' };
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' };
  const { data, error } = await client
    .from('staff_profiles')
    .select('user_id, role, created_at')
    .eq('user_id', userId)
    .in('role', TEAM_ROLES)
    .maybeSingle();
  if (error) return { status: 'unavailable' };
  if (!data) return { status: 'not_found' };
  const [person] = (await hydrate(client, [data as ProfileRow])) ?? [];
  if (!person) return { status: 'unavailable' };
  const accountResult = await client.rpc('po_person_account', {
    p_user_id: userId,
  });
  if (accountResult.error || !accountResult.data)
    return { status: 'unavailable' };
  const account = accountResult.data as {
    email?: string | null;
    email_confirmed_at?: string | null;
    last_sign_in_at?: string | null;
    salary?: {
      amount_minor?: string;
      currency?: string;
      market?: 'Egypt' | 'International';
      effective_month?: string;
    } | null;
  };
  person.email = account.email ?? null;
  person.setupPending = account.email_confirmed_at == null;
  person.lastSignInAt = account.last_sign_in_at ?? null;
  return {
    status: 'ok',
    detail: {
      person,
      accountEmail: account.email ?? null,
      setupPending: account.email_confirmed_at == null,
      lastSignInAt: account.last_sign_in_at ?? null,
      compensation:
        person.role === 'workspace_owner'
          ? { status: 'not_applicable' }
          : {
              status: 'ready',
              amountMinor: account.salary?.amount_minor ?? null,
              currency: account.salary?.currency ?? null,
              market: account.salary?.market ?? null,
              effectiveMonth: account.salary?.effective_month ?? null,
            },
      canDeactivate: person.memberships.some((m) => m.active),
    },
  };
}

/** Server-side autocomplete across all authorized staff (name, email, role, workspace). */
export async function searchPlatformTeam(
  text: string,
  options?: { role?: TeamRole | 'all'; workspace?: string | null },
): Promise<TeamPersonHit[] | null> {
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner') return null;
  const client = await createSessionClient();
  if (!client) return null;
  const q = String(text ?? '')
    .slice(0, 120)
    .trim();
  if (!q) return [];
  const role = options?.role && options.role !== 'all' ? options.role : null;
  const workspaceId =
    options?.workspace && isUuid(options.workspace) ? options.workspace : null;
  const { data, error } = await client.rpc('po_people_directory_search', {
    p_q: q,
    p_role: role,
    p_workspace_id: workspaceId,
    p_page: 1,
    p_limit: 12,
  });
  if (error) return null;
  const result = data as {
    status?: string;
    rows?: ProfileRow[];
  } | null;
  if (result?.status !== 'ok' || !Array.isArray(result.rows)) return null;
  if (result.rows.length === 0) return [];
  const hydrated = await hydrate(client, result.rows);
  if (!hydrated) return null;
  return hydrated.map((person) => ({
    userId: person.userId,
    name: person.name,
    email: person.email ?? null,
    role: person.role,
    workspaces: person.memberships
      .filter((m) => m.active)
      .map((m) => m.workspaceName),
  }));
}
