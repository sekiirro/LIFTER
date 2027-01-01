import 'server-only';
/** The check-in queue, one item's state and the decline request: for T02-F's pages, a Lab turn of its own. */
import { createSessionClient } from '../supabase/server';
import { queueFrom, stateFrom } from './coach-queue';
import { afterFrom, type AfterTask } from './coach-today';
import { ask, numbered } from './coach-today.server';

export async function readCoachCheckins(
  ws: string,
  q: {
    scope: string;
    bands: string[] | null;
    search: string | null;
    after: string | null;
    focus: string | null;
    limit: number;
  },
) {
  const got = await ask(
    'coach_checkin_queue',
    {
      p_workspace_id: ws,
      p_scope: q.scope,
      p_bands: q.bands,
      p_search: q.search,
      p_after: q.after,
      p_limit: q.limit,
      p_focus: q.focus,
    },
    queueFrom,
  );
  return !got || typeof got === 'string' ? got : numbered(ws, got, '', true);
}

export const readCoachItemState = (ws: string, kind: string, ref: string) =>
  ask(
    'coach_item_state',
    { p_workspace_id: ws, p_kind: kind, p_ref: ref },
    stateFrom,
  );

export type Declined = {
  result: 'done' | 'already_declined' | 'not_open' | 'not_permitted' | 'lost';
  after: AfterTask | null;
};
/** The one existing decline, unchanged; a second press is told "already declined", not an error. */
export async function coachDecline(
  ws: string,
  request: string,
): Promise<Declined> {
  const before = await readCoachItemState(ws, 'food', request);
  if (before === 'denied' || before === 'signed_out')
    return { result: 'not_permitted', after: null };
  if (!before || typeof before === 'string')
    return { result: 'lost', after: null };
  /* A request of another gym is not this door's to close. */
  if (before.state === 'gone') return { result: 'not_open', after: null };
  let result: Declined['result'] = 'lost';
  try {
    const client = await createSessionClient();
    if (!client) return { result, after: null };
    const { data, error } = await client.rpc(
      'reject_food_replacement_request',
      { p_request_id: request },
    );
    const status = (data as { status?: string } | null)?.status;
    if (error) result = error.code === '42501' ? 'not_permitted' : 'lost';
    else if (status === 'rejected') result = 'done';
    else if (status === 'not_open') {
      const now = await readCoachItemState(ws, 'food', request);
      result =
        now && typeof now !== 'string' && now.state === 'declined'
          ? 'already_declined'
          : 'not_open';
    }
  } catch {
    return { result, after: null };
  }
  if (result !== 'done' && result !== 'already_declined')
    return { result, after: null };
  const after = await ask(
    'coach_after_task',
    { p_workspace_id: ws, p_client_id: before.client },
    afterFrom,
  );
  return {
    result,
    after:
      after && typeof after !== 'string'
        ? await numbered(ws, after, before.client ?? '')
        : null,
  };
}
