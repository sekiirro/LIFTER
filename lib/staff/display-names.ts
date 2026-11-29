import type { SupabaseClient } from '@supabase/supabase-js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_STAFF_NAME_READS = 200;

/** Read names through the scope-checked batched staff display-name RPC. */
export async function readStaffDisplayNames(
  client: SupabaseClient,
  staffUserIds: readonly string[],
): Promise<Record<string, string>> {
  const ids = [...new Set(staffUserIds)].filter((id) => UUID.test(id));
  const resolved: Record<string, string> = {};
  for (let offset = 0; offset < ids.length; offset += MAX_STAFF_NAME_READS) {
    const batch = ids.slice(offset, offset + MAX_STAFF_NAME_READS);
    const { data, error } = await client.rpc('get_staff_display_names', {
      p_target_user_ids: batch,
    });
    if (error || !Array.isArray(data)) continue;

    for (const row of data as { user_id?: unknown; display_name?: unknown }[]) {
      if (
        typeof row.user_id === 'string' &&
        batch.includes(row.user_id) &&
        typeof row.display_name === 'string' &&
        row.display_name.length > 0
      ) {
        resolved[row.user_id] = row.display_name;
      }
    }
  }
  return resolved;
}
