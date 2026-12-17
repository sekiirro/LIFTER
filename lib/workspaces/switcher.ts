import type { SupabaseClient } from '@supabase/supabase-js';
import type { Actor } from '../auth/authorize';
import { isUuid } from '../client-notes/validation';

export type SwitchableWorkspace = { id: string; label: string };
export type NamedWorkspace = {
  id: string;
  name: string;
  archived_at?: string | null;
};

export const WORKSPACE_SWITCHER_PAGE_SIZE = 50;
export const WORKSPACE_SWITCHER_MAX_PAGE_SIZE = 100;

export type WorkspacePageQuery = {
  search?: string;
  offset?: number;
  limit?: number;
};

export type WorkspacePageResult =
  | {
      status: 'ok';
      items: SwitchableWorkspace[];
      hasMore: boolean;
      nextOffset: number | null;
    }
  | { status: 'invalid_input' | 'not_permitted' | 'error' };

type WorkspaceSelectQuery = {
  select(columns: string): WorkspaceFilterQuery;
};

type WorkspaceFilterQuery = {
  in(column: string, values: string[]): WorkspaceFilterQuery;
  ilike(column: string, pattern: string): WorkspaceFilterQuery;
  is(column: string, value: null): WorkspaceFilterQuery;
  eq(
    column: string,
    value: string,
  ): {
    maybeSingle(): PromiseLike<{
      data: NamedWorkspace | null;
      error: unknown;
    }>;
  };
  order(
    column: string,
    options?: { ascending?: boolean },
  ): WorkspaceFilterQuery;
  range(
    from: number,
    to: number,
  ): PromiseLike<{ data: NamedWorkspace[] | null; error: unknown }>;
};

// `auth?: never` lets TypeScript reject `SupabaseClient` against `WorkspaceClient`
// in O(1) instead of structurally comparing `PostgrestFilterBuilder` (TS2589).
export type WorkspaceClient = {
  auth?: never;
  from(table: 'workspaces'): WorkspaceSelectQuery;
};

type WorkspaceClientInput = {
  auth?: unknown;
  from: unknown;
};

function openWorkspaceFilter(
  client: WorkspaceClientInput,
): WorkspaceFilterQuery {
  return (client as { from(table: 'workspaces'): WorkspaceSelectQuery })
    .from('workspaces')
    .select('id,name,archived_at');
}

export function formatWorkspaceLabel(
  name: string,
  ironGymLabel?: string,
): string {
  if (ironGymLabel && /^iron gym$/i.test(name.trim())) return ironGymLabel;
  return name;
}

export function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export function loadSwitchableWorkspaces(
  client: SupabaseClient,
  actor: Actor,
  options?: {
    search?: string;
    offset?: number;
    limit?: number;
    ironGymLabel?: string;
  },
): Promise<WorkspacePageResult>;
export function loadSwitchableWorkspaces(
  client: WorkspaceClient,
  actor: Actor,
  options?: {
    search?: string;
    offset?: number;
    limit?: number;
    ironGymLabel?: string;
  },
): Promise<WorkspacePageResult>;
export async function loadSwitchableWorkspaces(
  client: WorkspaceClientInput,
  actor: Actor,
  options: {
    search?: string;
    offset?: number;
    limit?: number;
    ironGymLabel?: string;
  } = {},
): Promise<WorkspacePageResult> {
  if (
    actor.deleted === true ||
    (actor.role !== 'platform_owner' && actor.role !== 'workspace_owner')
  ) {
    return { status: 'not_permitted' };
  }
  const offset = options.offset ?? 0;
  const limit = options.limit ?? WORKSPACE_SWITCHER_PAGE_SIZE;
  if (
    !Number.isInteger(offset) ||
    offset < 0 ||
    offset > 100_000 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > WORKSPACE_SWITCHER_MAX_PAGE_SIZE ||
    (options.search !== undefined && typeof options.search !== 'string')
  ) {
    return { status: 'invalid_input' };
  }
  if (
    actor.role === 'workspace_owner' &&
    actor.activeWorkspaceIds.length === 0
  ) {
    return { status: 'ok', items: [], hasMore: false, nextOffset: null };
  }
  const search = (options.search ?? '').trim().slice(0, 100);
  let query = openWorkspaceFilter(client);
  if (actor.role === 'workspace_owner') {
    query = query.in('id', [...actor.activeWorkspaceIds]);
  }
  query = query.is('archived_at', null);
  if (search.length > 0) {
    query = query.ilike('name', `%${escapeIlikePattern(search)}%`);
  }
  const { data, error } = await query
    .order('name')
    .order('id')
    .range(offset, offset + limit);
  if (error || !Array.isArray(data)) return { status: 'error' };
  const hasMore = data.length > limit;
  const items = data.slice(0, limit).map(({ id, name }) => ({
    id,
    label: formatWorkspaceLabel(name, options.ironGymLabel),
  }));
  return {
    status: 'ok',
    items,
    hasMore,
    nextOffset: hasMore ? offset + limit : null,
  };
}

export function resolveSingleWorkspace(
  client: SupabaseClient,
  actor: Actor,
  workspaceId: string,
): Promise<NamedWorkspace | null>;
export function resolveSingleWorkspace(
  client: WorkspaceClient,
  actor: Actor,
  workspaceId: string,
): Promise<NamedWorkspace | null>;
export async function resolveSingleWorkspace(
  client: WorkspaceClientInput,
  actor: Actor,
  workspaceId: string,
): Promise<NamedWorkspace | null> {
  if (
    actor.deleted === true ||
    actor.role === null ||
    !isUuid(workspaceId) ||
    (actor.role !== 'platform_owner' &&
      !actor.activeWorkspaceIds.includes(workspaceId))
  ) {
    return null;
  }
  try {
    const query = openWorkspaceFilter(client);
    if (typeof query.eq !== 'function') return null;
    const { data, error } = await query.eq('id', workspaceId).maybeSingle();
    if (error || !data) return null;
    return data;
  } catch {
    return null;
  }
}

/**
 * Ensures an explicitly requested workspace UUID (for example, outside PostgREST's
 * 1,000-row default cap on Platform Owner listings) is present in the resolved list.
 */
export function ensureRequestedWorkspace(
  client: SupabaseClient,
  actor: Actor,
  listed: readonly NamedWorkspace[],
  requested: string | string[] | undefined,
): Promise<NamedWorkspace[]>;
export function ensureRequestedWorkspace(
  client: WorkspaceClient,
  actor: Actor,
  listed: readonly NamedWorkspace[],
  requested: string | string[] | undefined,
): Promise<NamedWorkspace[]>;
export async function ensureRequestedWorkspace(
  client: WorkspaceClientInput,
  actor: Actor,
  listed: readonly NamedWorkspace[],
  requested: string | string[] | undefined,
): Promise<NamedWorkspace[]> {
  if (typeof requested !== 'string' || !isUuid(requested)) return [...listed];
  if (listed.some((workspace) => workspace.id === requested))
    return [...listed];
  if (actor.role !== 'platform_owner') return [...listed];
  const resolved = await (
    resolveSingleWorkspace as (
      c: WorkspaceClientInput,
      a: Actor,
      id: string,
    ) => Promise<NamedWorkspace | null>
  )(client, actor, requested);
  return resolved ? [resolved, ...listed] : [...listed];
}
