'use server';

import { createSessionClient } from '../supabase/server';

/**
 * CP-BG-04/05 — persist a one-time milestone on the server
 * (`client_mark_milestone_seen`). `plans_ready` takes
 * `<workoutPlanId>:<nutritionPlanId>`, `tour_v1` takes `done`. Returns whether
 * the server recorded it; callers keep any device-local cache purely as
 * optimistic UI.
 */
export async function markMilestoneSeen(
  kind: string,
  value: string,
): Promise<{ ok: boolean }> {
  const valid =
    (kind === 'tour_v1' && value === 'done') ||
    (kind === 'plans_ready' && /^[0-9a-f-]{36}:[0-9a-f-]{36}$/iu.test(value));
  if (!valid) return { ok: false };
  try {
    const client = await createSessionClient();
    if (!client) return { ok: false };
    const { error } = await client.rpc('client_mark_milestone_seen', {
      p_kind: kind,
      p_value: value,
    });
    return { ok: !error };
  } catch {
    return { ok: false };
  }
}
