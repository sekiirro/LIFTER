import 'server-only';
/** The looks of the workspaces as the platform owner reads them: one page of the list, or one look in full. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { getActor } from '../auth/actor';
import { LOCALE_COOKIE, parseLocale } from '../design/preferences';
import { isUuid } from '../registration-links/validation';
import { readStaffDisplayNames } from '../staff/display-names';
import { createSessionClient } from '../supabase/server';
import type {
  LookAnswer,
  Other,
  PartChange,
} from '../../components/po/studio/look-port';
import { looksPageFrom, type LooksPage } from './look-list';
import { changesToSend } from './look-parts';
import { lookFrom, publishersOf, type Look } from './workspace-studio-model';

export async function lookClient() {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner') return null;
  return createSessionClient();
}
export const pictureOf = (id: string) => (slot: string, stamp: string) =>
  `/api/workspace-theme/asset?workspace=${encodeURIComponent(id)}&slot=${encodeURIComponent(slot)}&v=${stamp}`;

/** Names of the people who published something. A person who is gone is still somebody. */
export async function peopleNamed(client: SupabaseClient, ids: string[]) {
  const people = ids.filter(isUuid);
  const [names, store] = await Promise.all([
    people.length
      ? readStaffDisplayNames(client, people).catch(() => null)
      : null,
    cookies(),
  ]);
  const somebody =
    parseLocale(store.get(LOCALE_COOKIE)?.value) === 'ar'
      ? 'حد من الفريق'
      : 'Someone on the team';
  /* The platform's own people are not named to a workspace. */
  return (id: string) =>
    id === 'platform' ? 'LIFTER' : names?.[id]?.trim() || somebody;
}

export async function readLook(id: string): Promise<Look | null> {
  if (!isUuid(id)) return null;
  const client = await lookClient();
  if (!client) return null;
  const { data, error } = await client.rpc('po_workspace_look', {
    p_workspace_id: id,
  });
  if (error) return null;
  return lookFrom(
    data,
    pictureOf(id),
    await peopleNamed(client, publishersOf(data)),
  );
}

export async function readLooks(ask: {
  q: string;
  page: number;
  size: number;
  first: string | null;
}): Promise<LooksPage | null> {
  const client = await lookClient();
  if (!client) return null;
  const { data, error } = await client.rpc('po_workspace_look_list', {
    p_query: ask.q,
    p_offset: (ask.page - 1) * ask.size,
    p_limit: ask.size,
    p_first: ask.first,
  });
  if (error) return null;
  const page = looksPageFrom(data, pictureOf);
  if (!page) return null;
  const nameOf = await peopleNamed(client, [
    ...new Set(page.rows.flatMap((r) => (r.last?.by ? [r.last.by] : []))),
  ]);
  return {
    ...page,
    rows: page.rows.map((r) => ({
      ...r,
      last: r.last && {
        part: r.last.part,
        at: r.last.at,
        name: r.last.by ? nameOf(r.last.by) : null,
      },
    })),
  };
}

type RawOther = { part?: unknown; by?: unknown; at?: unknown };
/** Publishes exactly what was changed, through the function of whoever is asking. Both answer in the same words. */
export async function publishLook(
  client: SupabaseClient,
  rpc: 'po_workspace_look_change' | 'workspace_look_change',
  id: string,
  changes: PartChange[],
  seen: Readonly<Record<string, number>>,
): Promise<LookAnswer> {
  const failed = { status: 'failed' } as const;
  const ask = isUuid(id) ? changesToSend(changes, seen) : null;
  if (!ask) return failed;
  try {
    const { data, error } = await client.rpc(rpc, {
      p_workspace_id: id,
      p_changes: ask.changes,
      p_seen: ask.seen,
    });
    const got = data as {
      status?: unknown;
      kept?: RawOther[];
      parts?: RawOther[];
    } | null;
    if (error || !got) return failed;
    const others = async (list: RawOther[] | undefined): Promise<Other[]> => {
      const known = (list ?? []).filter((o) => typeof o.part === 'string');
      const nameOf = await peopleNamed(client, [
        ...new Set(
          known.flatMap((o) => (typeof o.by === 'string' ? [o.by] : [])),
        ),
      ]);
      return known.map((o) => ({
        part: o.part as string,
        name: nameOf(String(o.by)),
        at: String(o.at),
      }));
    };
    if (got.status === 'clash')
      return { status: 'clash', parts: await others(got.parts) };
    if (got.status !== 'ok') return failed;
    return { status: 'ok', kept: await others(got.kept) };
  } catch {
    return failed;
  }
}
