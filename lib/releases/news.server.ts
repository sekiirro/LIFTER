import 'server-only';

import { createSessionClient } from '../supabase/server';
import {
  PORTALS,
  type Portal,
  type Release,
  type Tour,
} from '../platform-owner/releases';
import { toShown } from './media';
import { forPeople } from './model';

/*
 * What's New for the person who is signed in. The database decides what is theirs; nothing is filtered here.
 */
export type News =
  | { state: 'ready'; viewer: string; releases: Release[]; tours: Tour[] }
  | { state: 'off' }
  | { state: 'refused' }
  | { state: 'failed' };
export const EVENTS = [
  'seen',
  'dismissed',
  'finished',
  'tour_completed',
  'last_step',
] as const;
export type NewsEvent = (typeof EVENTS)[number];

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function readNews(
  portal: string,
  workspaceId: string | null,
): Promise<News> {
  if (
    !PORTALS.includes(portal as Portal) ||
    (workspaceId !== null && !UUID.test(workspaceId))
  )
    return { state: 'refused' };
  const client = await createSessionClient();
  if (!client) return { state: 'failed' };
  const { data, error } = await client.rpc('po_read_eligible_releases', {
    p_portal: portal,
    p_workspace: workspaceId,
  });
  if (error) return { state: error.code === '42501' ? 'refused' : 'failed' };
  const row = data as {
    status?: string;
    viewer?: string;
    releases?: Release[];
    tours?: Tour[];
  } | null;
  if (row?.status === 'off') return { state: 'off' };
  if (
    row?.status !== 'ok' ||
    !Array.isArray(row.releases) ||
    !Array.isArray(row.tours) ||
    !row.viewer
  )
    return { state: 'failed' };
  const tours = row.tours;
  return {
    state: 'ready',
    viewer: row.viewer,
    tours,
    releases: row.releases.map((r) =>
      forPeople(toShown(r), portal as Portal, tours),
    ),
  };
}

export async function keepNews(
  id: unknown,
  event: unknown,
  step: unknown,
): Promise<'ok' | 'refused' | 'failed'> {
  if (
    typeof id !== 'string' ||
    !UUID.test(id) ||
    !EVENTS.includes(event as NewsEvent)
  )
    return 'refused';
  const n = event === 'last_step' ? step : null;
  if (
    event === 'last_step' &&
    (!Number.isInteger(n) || (n as number) < 0 || (n as number) > 99)
  )
    return 'refused';
  const client = await createSessionClient();
  if (!client) return 'failed';
  const { error } = await client.rpc('po_record_release_state', {
    p_release: id,
    p_event: event,
    p_step: n,
  });
  return !error ? 'ok' : error.code === '42501' ? 'refused' : 'failed';
}
