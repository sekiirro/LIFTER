import 'server-only';
import { getActor } from '../auth/actor';
import { canReadDirectory } from './query';
import { createSessionClient } from '../supabase/server';
import { isUuid } from '../client-access/portal-projection';

export type ClientTableColumnPreference = {
  id: string;
  visible: boolean;
  width: number;
  order: number;
};
export type ClientTablePreferences = { columns: ClientTableColumnPreference[] };
export type PreferenceResult =
  | { status: 'ok'; preferences: ClientTablePreferences | null }
  | { status: 'not_permitted' | 'invalid_input' | 'unavailable' };

const COLUMN_IDS = new Set([
  'name',
  'status',
  'package',
  'expiry',
  'urgency',
  'trainer',
  'joined',
]);

export function parseClientTablePreferenceInput(input: unknown): {
  workspaceId: string;
  tableKey: string;
  preferences?: ClientTablePreferences;
} | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const value = input as Record<string, unknown>;
  if (
    typeof value.workspaceId !== 'string' ||
    !isUuid(value.workspaceId) ||
    value.tableKey !== 'clients'
  )
    return null;
  if (value.preferences === undefined)
    return { workspaceId: value.workspaceId, tableKey: value.tableKey };
  const raw = value.preferences as Record<string, unknown>;
  if (
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    Object.keys(raw).length !== 1 ||
    !Array.isArray(raw.columns) ||
    raw.columns.length !== COLUMN_IDS.size
  )
    return null;
  const seen = new Set<string>();
  const columns: ClientTableColumnPreference[] = [];
  for (const row of raw.columns) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
    const column = row as Record<string, unknown>;
    if (
      Object.keys(column).sort().join('|') !== 'id|order|visible|width' ||
      typeof column.id !== 'string' ||
      !COLUMN_IDS.has(column.id) ||
      seen.has(column.id) ||
      typeof column.visible !== 'boolean' ||
      !Number.isSafeInteger(column.width) ||
      (column.width as number) < 48 ||
      (column.width as number) > 720 ||
      !Number.isSafeInteger(column.order) ||
      (column.order as number) < 0 ||
      (column.order as number) >= COLUMN_IDS.size
    )
      return null;
    seen.add(column.id);
    columns.push({
      id: column.id,
      visible: column.visible,
      width: column.width as number,
      order: column.order as number,
    });
  }
  if (
    seen.size !== COLUMN_IDS.size ||
    new Set(columns.map((column) => column.order)).size !== COLUMN_IDS.size
  )
    return null;
  return {
    workspaceId: value.workspaceId,
    tableKey: value.tableKey,
    preferences: { columns },
  };
}

export async function getClientTablePreferences(
  input: unknown,
): Promise<PreferenceResult> {
  const parsed = parseClientTablePreferenceInput(input);
  if (!parsed) return { status: 'invalid_input' };
  const actor = await getActor();
  if (!actor || !canReadDirectory(actor, parsed.workspaceId))
    return { status: 'not_permitted' };
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' };
  const { data, error } = await client
    .from('client_table_preferences')
    .select('preferences')
    .eq('workspace_id', parsed.workspaceId)
    .eq('user_id', actor.userId)
    .eq('table_key', parsed.tableKey)
    .maybeSingle();
  if (error) return { status: 'unavailable' };
  return {
    status: 'ok',
    preferences: (data?.preferences as ClientTablePreferences | null) ?? null,
  };
}

export async function saveClientTablePreferences(
  input: unknown,
): Promise<PreferenceResult> {
  const parsed = parseClientTablePreferenceInput(input);
  if (!parsed?.preferences) return { status: 'invalid_input' };
  const actor = await getActor();
  if (!actor || !canReadDirectory(actor, parsed.workspaceId))
    return { status: 'not_permitted' };
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' };
  const { error } = await client.from('client_table_preferences').upsert({
    workspace_id: parsed.workspaceId,
    user_id: actor.userId,
    table_key: parsed.tableKey,
    preferences: parsed.preferences,
    updated_at: new Date().toISOString(),
  });
  return error
    ? { status: 'unavailable' }
    : { status: 'ok', preferences: parsed.preferences };
}

export async function resetClientTablePreferences(
  input: unknown,
): Promise<PreferenceResult> {
  const parsed = parseClientTablePreferenceInput(input);
  if (!parsed) return { status: 'invalid_input' };
  const actor = await getActor();
  if (!actor || !canReadDirectory(actor, parsed.workspaceId))
    return { status: 'not_permitted' };
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' };
  const { error } = await client
    .from('client_table_preferences')
    .delete()
    .eq('workspace_id', parsed.workspaceId)
    .eq('user_id', actor.userId)
    .eq('table_key', parsed.tableKey);
  return error
    ? { status: 'unavailable' }
    : { status: 'ok', preferences: null };
}
