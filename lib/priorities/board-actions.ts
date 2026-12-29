'use server';

/** One gym's board for its owner: read, narrowed, read further, marked as read. The database checks the owner again. */
import { cookies } from 'next/headers';
import {
  boardFrom,
  peopleFrom,
} from '../../components/po/priorities/owner/live-model';
import type { Person } from '../../components/po/priorities/model';
import type { Board } from '../../components/po/priorities/owner/store';
import { requireActor } from '../auth/actor';
import { LOCALE_COOKIE, parseLocale } from '../design/preferences';
import { createSessionClient } from '../supabase/server';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EVENT =
  /^(approval|payment|plan|review|replacement|notice):[a-z0-9:_-]{1,220}$/i;
const ROW =
  /^(registration|overdue|checkin|plan|swap|unsent|ended|ending):[a-z0-9-]{2,40}$/i;
const PART = /^(all|z[0-3]|d\d{4}-\d{2}-\d{2})$/;

/** The session of the owner of this gym, or null. */
async function open(ws: unknown) {
  if (typeof ws !== 'string' || !UUID.test(ws)) return null;
  const actor = await requireActor();
  if (
    actor.role !== 'workspace_owner' ||
    !actor.activeWorkspaceIds.includes(ws)
  )
    return null;
  const client = await createSessionClient();
  if (!client) return null;
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return { client, asked: { ws, locale } };
}
const words = (x: unknown) =>
  typeof x === 'string' && x.trim() ? x.trim().slice(0, 80) : null;

export async function readBoardAction(input: {
  ws: string;
  search?: string;
  fresh?: boolean;
  item?: string;
}): Promise<Board | null> {
  try {
    const it = await open(input.ws);
    if (!it) return null;
    const item =
      typeof input.item === 'string' &&
      (EVENT.test(input.item) || UUID.test(input.item))
        ? input.item
        : null;
    const { data, error } = await it.client.rpc('read_priorities_board', {
      p_workspace_id: input.ws,
      p_search: words(input.search),
      p_unread_only: input.fresh === true,
      p_item: item,
    });
    const board = error ? null : boardFrom(data, it.asked);
    /* Something was named and is not here: that is an answer too. */
    return board && input.item && !board.asked
      ? { ...board, asked: null }
      : board;
  } catch {
    return null;
  }
}

export async function readPeopleAction(input: {
  ws: string;
  row: string;
  part: string;
  skip: number;
  search?: string;
  fresh?: boolean;
}): Promise<Person[] | null> {
  try {
    const it = await open(input.ws);
    if (
      !it ||
      !ROW.test(input.row) ||
      !PART.test(input.part) ||
      !Number.isSafeInteger(input.skip) ||
      input.skip < 0
    )
      return null;
    const { data, error } = await it.client.rpc('read_priorities_people', {
      p_workspace_id: input.ws,
      p_row: input.row,
      p_part: input.part,
      p_skip: input.skip,
      p_search: words(input.search),
      p_unread_only: input.fresh === true,
    });
    return error ? null : peopleFrom(data, input.row, it.asked);
  } catch {
    return null;
  }
}

/** Opening a card reads it. It never settles anything. */
export async function markReadAction(input: {
  ws: string;
  events: string[];
}): Promise<boolean> {
  try {
    const it = await open(input.ws);
    const events = Array.isArray(input.events)
      ? input.events.filter((e) => typeof e === 'string' && EVENT.test(e))
      : [];
    if (!it || !events.length || events.length > 100) return false;
    const { data, error } = await it.client.rpc('set_priorities_read', {
      p_workspace_id: input.ws,
      p_event_keys: events,
    });
    return !error && (data as { status?: string } | null)?.status === 'ok';
  } catch {
    return false;
  }
}
