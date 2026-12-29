import 'server-only';
/**
 * The clients list for the people who own gyms. One shared answer in the database, one door per owner: the Platform Owner asks
 * over every gym, a Workspace Owner over one of their own. The door is chosen here from the actor; the database checks it again.
 */
import type { Actor } from '../auth/authorize';
import { rec, str, type Raw } from '../../components/po/clients/live';
import { rowsFrom, type RowFacts } from '../../components/po/clients/rows';
import { isUuid } from '../client-access/portal-projection';
import { canReadDirectory } from './query';
import {
  parseClientDirectoryRow,
  type ClientDirectoryRow,
  type DirectoryFilters,
  type DirectorySort,
  type SortDirection,
} from './directory-v2';
import { CLIENTS_PAGE_SIZE } from './table-columns';

type Rpc = {
  rpc(
    name: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: unknown }>;
};
export type Neighbour = { id: string; ws: string; name: string };
export type PlaceInList = {
  total: number;
  position: number | null;
  me: { name: string; life: string; code?: string | null } | null;
  prev: Neighbour | null;
  next: Neighbour | null;
  /** Where every page after the first begins. Only when no page was asked for. */
  cursors: string[];
  /** The page that was opened with it, when one was asked for. */
  opened?: {
    page: number;
    start: string | null;
    after: string | null;
    rows: ClientDirectoryRow[];
  };
};
export type ListQuestion = {
  searchTokens: unknown;
  filters: DirectoryFilters | Record<string, unknown>;
  sort: { field: DirectorySort; direction: SortDirection } | unknown;
  limit?: number;
};

/** null: the Platform Owner's door. A gym: that gym's. undefined: this person has no door. */
const door = (actor: Actor | null, ws: string | null) =>
  !actor || actor.deleted
    ? undefined
    : actor.role === 'platform_owner'
      ? null
      : actor.role === 'workspace_owner' &&
          ws &&
          isUuid(ws) &&
          canReadDirectory(actor, ws)
        ? ws
        : undefined;

/** How many the list holds, where its pages begin and who stands beside one client; with `page`, also the page they stand on or that one. */
export async function readListPlace(
  session: Rpc,
  actor: Actor | null,
  ws: string | null,
  question: ListQuestion,
  client: string | null = null,
  page: number | null = null,
): Promise<PlaceInList | null> {
  const gym = door(actor, ws);
  if (gym === undefined) return null;
  const query = {
    search_tokens: question.searchTokens ?? [],
    filters: question.filters ?? {},
    sort: question.sort ?? {},
    page: { limit: question.limit ?? CLIENTS_PAGE_SIZE, cursor: null },
  };
  try {
    const { data, error } = await (gym
      ? session.rpc('wo_client_place', {
          p_workspace_id: gym,
          p_query: query,
          p_client: client,
          p_page: page,
        })
      : session.rpc('po_client_place', {
          p_query: query,
          p_client: client,
          p_page: page,
        }));
    return error ? null : placeFrom(data as Raw);
  } catch {
    return null;
  }
}
export function placeFrom(data: Raw | null): PlaceInList | null {
  const d = rec(data);
  if (d.status !== 'ok') return null;
  const who = (v: unknown): Neighbour | null => {
    const o = rec(v);
    return str(o.id) && str(o.ws)
      ? { id: o.id as string, ws: o.ws as string, name: str(o.name) ?? '' }
      : null;
  };
  const me = rec(d.me);
  let opened: PlaceInList['opened'];
  if (Array.isArray(d.clients)) {
    const rows = d.clients.map(parseClientDirectoryRow);
    /* A row that can't be read makes the answer unreadable: a list with somebody missing would be wrong without saying so. */
    if (rows.some((r) => !r)) return null;
    opened = {
      page: Number(d.page) || 0,
      start: str(d.start),
      after: str(d.after),
      rows: rows as ClientDirectoryRow[],
    };
  }
  return {
    total: Number(d.total) || 0,
    position: typeof d.position === 'number' ? d.position : null,
    me: str(me.name)
      ? {
          name: me.name as string,
          life: str(me.life) ?? 'other',
          ...('code' in me ? { code: str(me.code) ?? null } : {}),
        }
      : null,
    prev: who(d.prev),
    next: who(d.next),
    cursors: Array.isArray(d.cursors)
      ? d.cursors.filter((x): x is string => typeof x === 'string')
      : [],
    ...(opened ? { opened } : {}),
  };
}

/** What a page of the list draws beside each name. A drawing that can't be read is left out: the row still says everything. */
export async function readListFacts(
  session: Rpc,
  actor: Actor | null,
  ws: string | null,
  ids: string[],
): Promise<RowFacts | null> {
  if (!ids.length) return { today: '', now: 0, rows: {} };
  const gym = door(actor, ws);
  if (gym === undefined || !ids.every(isUuid)) return null;
  try {
    const { data, error } = await (gym
      ? session.rpc('wo_client_rows', {
          p_workspace_id: gym,
          p_ids: ids.slice(0, 50),
        })
      : session.rpc('po_client_rows', { p_ids: ids.slice(0, 100) }));
    return error ? null : rowsFrom(data as Raw);
  } catch {
    return null;
  }
}
