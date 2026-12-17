'use server';

import { cookies } from 'next/headers';
import { requireActor } from '../../lib/auth/actor';
import {
  canReadDirectory,
  parseDirectoryQuery,
} from '../../lib/client-directory/query';
import { loadClientDirectory } from '../../lib/client-directory/service';
import { LOCALE_COOKIE, parseLocale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { createSessionClient } from '../../lib/supabase/server';
import {
  formatWorkspaceLabel,
  loadSwitchableWorkspaces,
  resolveSingleWorkspace,
  type SwitchableWorkspace,
  type WorkspacePageQuery,
  type WorkspacePageResult,
} from '../../lib/workspaces/switcher';

export type PaletteClient = { clientId: string; name: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Global-search client lookup. Reuses the staff directory RPC and its two authorization walls
 * (app check + database check); it never widens what the Clients page can already read.
 */
export async function searchClientsForPaletteAction(
  workspaceId: string,
  term: string,
): Promise<{ status: 'ok'; clients: PaletteClient[] } | { status: 'error' }> {
  const search = term.trim().slice(0, 100);
  if (search.length < 2 || !UUID.test(workspaceId))
    return { status: 'ok', clients: [] };
  try {
    const actor = await requireActor();
    if (!canReadDirectory(actor, workspaceId))
      return { status: 'ok', clients: [] };
    const query = parseDirectoryQuery({ q: search });
    const client = await createSessionClient();
    if (!query || !client) return { status: 'error' };
    const result = await loadClientDirectory(client, actor, workspaceId, query);
    if (result.status === 'not_permitted' || result.status === 'invalid_input')
      return { status: 'ok', clients: [] };
    if (result.status !== 'ok') return { status: 'error' };
    return {
      status: 'ok',
      clients: result.rows
        .slice(0, 6)
        .map(({ clientId, name }) => ({ clientId, name })),
    };
  } catch {
    return { status: 'error' };
  }
}

/**
 * Revalidates recent client IDs stored in scoped browser storage before disclosing names.
 * Only returns clients belonging to the active workspace that the caller is authorized to read.
 */
export async function resolvePaletteRecentClientsAction(
  workspaceId: string,
  clientIds: string[],
): Promise<{ status: 'ok'; clients: PaletteClient[] } | { status: 'error' }> {
  const uniqueIds = Array.from(
    new Set(clientIds.filter((id) => typeof id === 'string' && UUID.test(id))),
  ).slice(0, 5);
  if (!UUID.test(workspaceId) || uniqueIds.length === 0)
    return { status: 'ok', clients: [] };
  try {
    const actor = await requireActor();
    if (!canReadDirectory(actor, workspaceId))
      return { status: 'ok', clients: [] };
    const query = parseDirectoryQuery({});
    const client = await createSessionClient();
    if (!query || !client) return { status: 'error' };
    const result = await loadClientDirectory(client, actor, workspaceId, query);
    if (result.status === 'not_permitted' || result.status === 'invalid_input')
      return { status: 'ok', clients: [] };
    if (result.status !== 'ok') return { status: 'error' };
    const idSet = new Set(uniqueIds);
    return {
      status: 'ok',
      clients: result.rows
        .filter((row) => idSet.has(row.clientId))
        .map(({ clientId, name }) => ({ clientId, name })),
    };
  } catch {
    return { status: 'error' };
  }
}

export async function searchWorkspacesForSwitcherAction(
  input: WorkspacePageQuery = {},
): Promise<WorkspacePageResult> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { status: 'invalid_input' };
  }
  try {
    const [actor, store, client] = await Promise.all([
      requireActor(),
      cookies(),
      createSessionClient(),
    ]);
    if (
      actor.deleted === true ||
      (actor.role !== 'platform_owner' && actor.role !== 'workspace_owner')
    ) {
      return { status: 'not_permitted' };
    }
    if (!client) return { status: 'error' };
    const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
    const messages = getMessages(locale);
    return await loadSwitchableWorkspaces(client, actor, {
      search: input.search,
      offset: input.offset,
      limit: input.limit,
      ironGymLabel: messages['wo.ironGym'],
    });
  } catch {
    return { status: 'error' };
  }
}

export async function resolveSwitchableWorkspaceAction(
  workspaceId: string,
): Promise<
  | { status: 'ok'; workspace: SwitchableWorkspace | null }
  | { status: 'not_permitted' | 'error' }
> {
  if (typeof workspaceId !== 'string' || !UUID.test(workspaceId)) {
    return { status: 'ok', workspace: null };
  }
  try {
    const [actor, store, client] = await Promise.all([
      requireActor(),
      cookies(),
      createSessionClient(),
    ]);
    if (
      actor.deleted === true ||
      (actor.role !== 'platform_owner' && actor.role !== 'workspace_owner')
    ) {
      return { status: 'not_permitted' };
    }
    if (!client) return { status: 'error' };
    const workspace = await resolveSingleWorkspace(client, actor, workspaceId);
    if (!workspace) return { status: 'ok', workspace: null };
    const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
    const messages = getMessages(locale);
    return {
      status: 'ok',
      workspace: {
        id: workspace.id,
        label: formatWorkspaceLabel(workspace.name, messages['wo.ironGym']),
      },
    };
  } catch {
    return { status: 'error' };
  }
}
