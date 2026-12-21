import 'server-only';
import type { Actor } from '../auth/authorize';
import {
  canReadDirectory,
  canUseAssignment,
  directoryRpcArgs,
  parseDirectoryResult,
  type DirectoryQuery,
  type DirectoryResult,
} from './query';
import {
  parseClientDirectoryRequest,
  parseClientDirectoryRow,
  parsePlatformClientDirectoryRequest,
  validClientDirectoryCursor,
  type ClientDirectoryRequest,
  type ClientDirectoryRow,
  type PlatformClientDirectoryRequest,
} from './directory-v2';

type DirectoryRpc = {
  rpc(
    name: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: unknown }>;
};

export type ClientDirectoryV2Result =
  | { status: 'ok'; rows: ClientDirectoryRow[]; nextCursor: string | null }
  | { status: 'invalid_input' | 'not_permitted' | 'unavailable' };

function parseDirectoryRpcResult(
  data: unknown,
  error: unknown,
): ClientDirectoryV2Result {
  if (error) {
    const code = isRecord(error) ? error.code : undefined;
    return code === '42501'
      ? { status: 'not_permitted' }
      : { status: 'unavailable' };
  }
  if (!isRecord(data)) return { status: 'unavailable' };
  if (data.status === 'invalid_input') return { status: 'invalid_input' };
  if (
    data.status !== 'ok' ||
    !Array.isArray(data.clients) ||
    !validClientDirectoryCursor(data.next_cursor)
  )
    return { status: 'unavailable' };
  const rows: ClientDirectoryRow[] = [];
  for (const value of data.clients) {
    const row = parseClientDirectoryRow(value);
    if (!row) return { status: 'unavailable' };
    rows.push(row);
  }
  return { status: 'ok', rows, nextCursor: data.next_cursor };
}

/** Authenticated, strictly parsed server projection for the rebuilt table. */
export async function loadClientDirectoryV2(
  client: DirectoryRpc,
  actor: Actor,
  input: unknown,
): Promise<ClientDirectoryV2Result> {
  const request = parseClientDirectoryRequest(input);
  if (!request) return { status: 'invalid_input' };
  if (!canReadDirectory(actor, request.workspaceId))
    return { status: 'not_permitted' };
  try {
    const { data, error } = await client.rpc('staff_client_directory_v2', {
      p_workspace_id: request.workspaceId,
      p_query: rpcQuery(request),
    });
    return parseDirectoryRpcResult(data, error);
  } catch {
    return { status: 'unavailable' };
  }
}

/** Platform Owner cross-workspace v2 directory projection. */
export async function loadPlatformClientDirectoryV2(
  client: DirectoryRpc,
  actor: Actor,
  input: unknown,
): Promise<ClientDirectoryV2Result> {
  const request = parsePlatformClientDirectoryRequest(input);
  if (!request) return { status: 'invalid_input' };
  if (actor.role !== 'platform_owner' || actor.deleted)
    return { status: 'not_permitted' };
  try {
    const { data, error } = await client.rpc('po_client_directory_v2', {
      p_query: rpcQuery(request),
    });
    return parseDirectoryRpcResult(data, error);
  } catch {
    return { status: 'unavailable' };
  }
}

function rpcQuery(
  request: ClientDirectoryRequest | PlatformClientDirectoryRequest,
): Record<string, unknown> {
  return {
    search_tokens: request.searchTokens,
    filters: request.filters,
    sort: request.sort,
    page: request.page,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Both walls: the app check here, then the database check in the RPC. */
export async function loadClientDirectory(
  client: DirectoryRpc,
  actor: Actor,
  workspaceId: string,
  query: DirectoryQuery,
): Promise<DirectoryResult> {
  if (!canReadDirectory(actor, workspaceId)) return { status: 'not_permitted' };
  // F11 wall: assignment is for the Workspace/Platform Owner only; for anyone
  // else the filter is not sent and any assignment state is dropped.
  const assignmentAllowed = canUseAssignment(actor, workspaceId);
  try {
    const { data, error } = await client.rpc(
      'staff_client_directory',
      directoryRpcArgs(workspaceId, query, assignmentAllowed),
    );
    const result = parseDirectoryResult(data, error);
    if (result.status !== 'ok' || assignmentAllowed) return result;
    return {
      ...result,
      rows: result.rows.map((row) => {
        const visible = { ...row };
        delete visible.assignment;
        delete visible.clientCode;
        return visible;
      }),
    };
  } catch {
    return { status: 'unavailable' };
  }
}

/** Bounded, workspace-authorized projection for the WO home Expiring card. */
export async function loadHomeExpiryRows(
  client: DirectoryRpc,
  actor: Actor,
  workspaceId: string,
): Promise<DirectoryResult> {
  if (
    (actor.role !== 'platform_owner' &&
      (actor.role !== 'workspace_owner' ||
        !actor.activeWorkspaceIds.includes(workspaceId))) ||
    !canReadDirectory(actor, workspaceId)
  )
    return { status: 'not_permitted' };
  return loadClientDirectory(client, actor, workspaceId, {
    search: null,
    approvalState: 'approved',
    subscriptionStatus: 'home_expiry',
    assignment: null,
    page: 1,
  });
}
