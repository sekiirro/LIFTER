/** The Clients list as an address: search, filters, sort and page, so coming back from a client finds the same list. */
import {
  RUNWAY_DAYS,
  type ClientState,
} from '../platform-owner/command-center-overview';
import { isUuid } from '../client-access/portal-projection';
import {
  EMPTY_FILTERS,
  FILTER_CATEGORIES,
  EXPIRY_FILTERS,
  STATUS_FILTERS,
  TRAINER_UNASSIGNED,
  URGENCY_FILTERS,
  type FilterState,
  type StatusFilter,
} from './table-filters';
import { parseSortParams } from './table-model';
import type { DirectorySort, SortDirection } from './directory-v2';

export type ListAddress = {
  tokens: string[];
  filters: FilterState;
  sort: { field: DirectorySort; direction: SortDirection };
  page: number;
  /** The order was chosen by hand, also when it is the one the list opens with. Only a list that ranks its results asks. */
  picked?: true;
  /** How many hours before the end count as ending soon, when it is not the list's own 72. */
  within?: number;
  /** The client somebody comes back from. The list opens where they stand today; it is never written back. */
  at?: string;
};
const KEY: Record<keyof FilterState, string> = {
  workspaceIds: 'in',
  status: 'is',
  packageIds: 'pack',
  trainerIds: 'by',
  expiry: 'ends',
  urgency: 'urgency',
};
/** The client states the Dashboard and the Studio count, in the list's own filters. Everyone is in exactly one of them. */
const STATE: Record<ClientState, StatusFilter[]> = {
  active: ['active'],
  expiring: ['expiring'],
  awaiting: ['awaitingActivation'],
  pending: ['pending'],
  frozen: ['frozen'],
  expired: ['expired'],
  other: ['refunded', 'other'],
};
type Query = Record<string, string | string[] | undefined>;
const all = (v: string | string[] | undefined) =>
  v === undefined ? [] : Array.isArray(v) ? v : [v];

const PLAIN: Partial<Record<string, readonly string[]>> = {
  status: STATUS_FILTERS,
  urgency: URGENCY_FILTERS,
};
/** Only values the list knows. A hand-written address cannot ask for anything else. */
const clean = (f: Record<string, string[]>) =>
  Object.fromEntries(
    Object.entries(f).map(([k, v]) => [
      k,
      PLAIN[k]
        ? v.filter((x) => PLAIN[k]!.includes(x))
        : k === 'expiry'
          ? v.filter((x) => (EXPIRY_FILTERS as readonly string[]).includes(x))
          : v.filter((x) => isUuid(x) || x === TRAINER_UNASSIGNED),
    ]),
  ) as unknown as FilterState;

export function readListAddress(q: Query): ListAddress {
  const filters = { ...EMPTY_FILTERS } as Record<string, string[]>;
  for (const c of FILTER_CATEGORIES) filters[c] = all(q[KEY[c]]).slice(0, 100);
  /* Another page's link: one state as that page counts it, or one coach. */
  const state = all(q.state)[0],
    coach = all(q.trainer)[0],
    at = all(q.at)[0];
  if (!filters.status!.length) filters.status = all(q.status).slice(0, 10);
  if (state && Object.hasOwn(STATE, state))
    filters.status = STATE[state as ClientState];
  if (all(q.coach)[0] === 'none') filters.trainerIds = [TRAINER_UNASSIGNED];
  else if (coach && isUuid(coach)) filters.trainerIds = [coach];
  const page = Number(all(q.page)[0] ?? 1),
    within =
      state && Object.hasOwn(STATE, state)
        ? RUNWAY_DAYS * 24
        : Number(all(q.within)[0]);
  return {
    tokens: all(q.q)
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 10),
    filters: clean(filters),
    sort: parseSortParams({ sort: all(q.sort)[0], dir: all(q.dir)[0] }),
    page: Number.isSafeInteger(page) && page > 0 ? page - 1 : 0,
    ...(Number.isSafeInteger(within) && within > 0 && within <= 8760
      ? { within }
      : {}),
    ...(at && isUuid(at) ? { at } : {}),
  };
}
/** Writes it over what is there: `workspace` and anything else stay. */
export function writeListAddress(
  on: URLSearchParams,
  a: ListAddress,
  plain: ListAddress['sort'],
) {
  /* What another page asked for is written in the list's own words from here on. */
  for (const k of [
    'q',
    'page',
    'sort',
    'dir',
    'within',
    'state',
    'status',
    'package',
    'at',
    'coach',
    'trainer',
    ...Object.values(KEY),
  ])
    on.delete(k);
  for (const t of a.tokens) on.append('q', t);
  for (const c of FILTER_CATEGORIES)
    for (const v of a.filters[c] as string[]) on.append(KEY[c], v);
  if (
    a.picked ||
    a.sort.field !== plain.field ||
    a.sort.direction !== plain.direction
  ) {
    on.set('sort', a.sort.field);
    on.set('dir', a.sort.direction);
  }
  if (a.within) on.set('within', String(a.within));
  if (a.page > 0) on.set('page', String(a.page + 1));
  return on;
}

/** The way back from a client: the list they were opened from, and who was on the screen last. */
export function backToList(list: string, workspaceId: string, client: string) {
  const q = new URLSearchParams(list || { workspace: workspaceId });
  q.set('at', client);
  return `/clients?${q}`;
}
