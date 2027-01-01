import 'server-only';
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import { getCurrentCairoMonth } from '../workforce/finalize';
import { isMonth, readBook, type BookReading } from './performance';
import { isUuid } from './team';

/** One workspace and month. Platform owner only; the database asks again. No month: the one that is running. */
export async function readPerformance(
  ws: string,
  month: string,
): Promise<BookReading> {
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner') return { status: 'denied' };
  if (!isUuid(ws) || (month && !isMonth(month))) return { status: 'gone' };
  const client = await createSessionClient();
  if (!client) return { status: 'failed' };
  const now = getCurrentCairoMonth(),
    m = month && month <= now ? month : now;
  const { data, error } = await client.rpc('po_performance_read', {
    p_workspace_id: ws,
    p_month: `${m}-01`,
  });
  if (error) return { status: error.code === '42501' ? 'denied' : 'failed' };
  if ((data as { status?: string } | null)?.status === 'not_found')
    return { status: 'gone' };
  const book = readBook(data),
    first = book?.spaces[ws]?.first;
  /* Before the workspace there was nothing to review or close: its first month answers. Its first month is never before itself. */
  if (first && m < first) return readPerformance(ws, first);
  if (!book) return { status: 'failed' };
  /* Absent on an older database: as before. */
  const rule = await client.rpc('po_trainer_same_month', {
    p_month: `${m}-01`,
  });
  return typeof rule.data === 'string'
    ? {
        status: 'ok',
        book: { ...book, coachSame: true, coachClosesOn: rule.data },
      }
    : { status: 'ok', book };
}

/** Late first plans are written down when somebody looks for them. Done once when the view opens, before it is read. */
export async function recordLatePlans(ws: string): Promise<void> {
  const actor = await getActor();
  if (actor?.role !== 'platform_owner' || !isUuid(ws)) return;
  const client = await createSessionClient();
  await client?.rpc('get_workforce_strikes', {
    p_workspace_id: ws,
    p_trainer_user_id: null,
  });
}
