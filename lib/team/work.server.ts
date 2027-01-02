import 'server-only';

import { cache } from 'react';
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import { monthFrom, type Read } from '../leaderboard/month';
import {
  itemsFrom,
  NONE,
  reviewedFrom,
  workFrom,
  type Item,
  type Kind,
  type Reviewed,
  type Work,
} from './work';

/** The signed-in owner of this gym with their own database session, or null. The database asks again before it tells anything. */
const ownerOf = cache(async (ws: string) => {
  const actor = await getActor();
  if (
    !actor ||
    actor.deleted ||
    actor.role !== 'workspace_owner' ||
    !actor.activeWorkspaceIds.includes(ws)
  )
    return null;
  return createSessionClient();
});
type Answer<T> = T | 'denied' | null;
async function ask<T>(
  ws: string,
  name: string,
  args: Record<string, unknown>,
  from: (value: unknown) => T | null,
): Promise<Answer<T>> {
  try {
    const client = await ownerOf(ws);
    if (!client) return 'denied';
    const { data, error } = await client.rpc(name, {
      p_workspace_id: ws,
      ...args,
    });
    if (error) return error.code === '42501' ? 'denied' : null;
    if ((data as { status?: unknown } | null)?.status === 'not_permitted')
      return 'denied';
    return from(data);
  } catch {
    return null;
  }
}
const coachArg = (coach: string) => (coach === NONE ? null : coach);

export const readWork = (
  ws: string,
  q: { kind?: Kind; search?: string; item?: string } = {},
): Promise<Answer<Work>> =>
  ask(
    ws,
    'wo_team_work',
    {
      p_kind: q.kind ?? null,
      p_search: q.search || null,
      p_item: q.item ?? null,
    },
    workFrom,
  );
export const readWorkRows = (
  ws: string,
  coach: string,
  q: {
    kind?: Kind;
    search?: string;
    after?: Pick<Item, 'client' | 'kind' | 'stamp'>;
  },
): Promise<Answer<Item[]>> =>
  ask(
    ws,
    'wo_team_work_rows',
    {
      p_coach: coachArg(coach),
      p_kind: q.kind ?? null,
      p_search: q.search || null,
      p_after_at: q.after?.stamp ?? null,
      p_after_client: q.after?.client ?? null,
      p_after_kind: q.after?.kind ?? null,
    },
    (v) => itemsFrom(v, coach),
  );
export const readReviewed = (
  ws: string,
  coach: string,
  before?: Pick<Reviewed, 'id' | 'stamp'>,
): Promise<Answer<Reviewed[]>> =>
  ask(
    ws,
    'wo_checkins_reviewed',
    {
      p_coach: coachArg(coach),
      p_before: before?.stamp ?? null,
      p_before_ref: before?.id ?? null,
    },
    reviewedFrom,
  );
export const readMonth = (
  ws: string,
  month?: string,
  after = 0,
): Promise<Answer<Read>> =>
  ask(
    ws,
    'wo_leaderboard_month',
    { p_month: month ?? null, p_after: after },
    (v) => monthFrom(v, after),
  );
