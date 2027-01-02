import { NextResponse } from 'next/server';
import { isUuid } from '../../../lib/client-notes/validation';
import { createSessionClient } from '../../../lib/supabase/server';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' };
const say = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers });

const PLANS = ['nutrition_plan', 'workout_plan'];
const TEMPLATES = ['nutrition_template', 'workout_template'];
const PLATFORM = ['release', 'tour'];

/**
 * The key for unsaved work kept in the browser, for the person signed in and one place they may save in. The database
 * decides. Nothing about the answer is written down here, also not when it fails.
 */
export async function POST(request: Request) {
  if (Number(request.headers.get('content-length') ?? 0) > 1024)
    return say(null, 413);
  const asked = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const kind = typeof asked?.kind === 'string' ? asked.kind : '';
  const old = kind === 'nutrition' || kind === 'workout';
  const plan = PLANS.includes(kind);
  if (
    !asked ||
    !(old || plan || TEMPLATES.includes(kind) || PLATFORM.includes(kind)) ||
    (old && !isUuid(asked.item)) ||
    ((plan || TEMPLATES.includes(kind)) && !isUuid(asked.workspace)) ||
    (plan && !isUuid(asked.client))
  )
    return say(null, 400);
  try {
    const session = await createSessionClient();
    if (!session) return say(null, 503);
    if (old) {
      const { data, error } = await session.rpc('device_draft_place', {
        p_kind: kind,
        p_item_id: asked.item,
      });
      if (error) return say(null, error.code === '42501' ? 403 : 503);
      return data ? say({ place: data }) : say(null, 403);
    }
    const { data, error } = await session.rpc('device_draft_key', {
      p_kind: kind,
      p_workspace_id: PLATFORM.includes(kind) ? null : asked.workspace,
      p_client_id: plan ? asked.client : null,
    });
    if (error || typeof data !== 'string')
      return say(null, error?.code === '42501' ? 403 : 503);
    return say({ key: data });
  } catch {
    return say(null, 503);
  }
}
