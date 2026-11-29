import type { SupabaseClient } from '@supabase/supabase-js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Read names through the existing scope-checked staff display-name RPC. */
export async function readStaffDisplayNames(
  client: SupabaseClient,
  staffUserIds: readonly string[],
): Promise<Record<string, string>> {
  const ids = [...new Set(staffUserIds)].filter((id) => UUID.test(id));
  const resolved = await Promise.all(
    ids.map(async (id): Promise<[string, string] | null> => {
      const { data, error } = await client.rpc('get_staff_display_name', {
        p_target_user_id: id,
      });
      return !error && typeof data === 'string' && data.length > 0
        ? [id, data]
        : null;
    }),
  );
  return Object.fromEntries(resolved.filter((entry) => entry !== null));
}
