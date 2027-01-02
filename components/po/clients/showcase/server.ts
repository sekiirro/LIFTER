/** Answers for the sample as the database gives them: the same question, the same shape, the same order. No real server is reached. */
import type {
  ClientDirectoryRow,
  DirectoryFilters,
  DirectorySort,
} from '../../../../lib/client-directory/directory-v2';
import { CLIENTS_PAGE_SIZE } from '../../../../lib/client-directory/table-columns';
import type { ListAddress } from '../../../../lib/client-directory/list-address';
import type { PlaceInList } from '../../../../lib/client-directory/owner-list.server';
import { displayName } from '../../../../lib/client-directory/table-model';
import type { Raw } from '../live';
import { dayOf } from '../model';
import { rowsFrom, type RowFacts } from '../rows';
import {
  COACHES,
  GYMS,
  PACKS,
  peopleOf,
  type GymKey,
  type Person,
} from './people';

export type Asked = {
  searchTokens: string[];
  filters: DirectoryFilters;
  sort: { field: DirectorySort; direction: 'asc' | 'desc' };
  page?: { limit: number; cursor: string | null };
  workspaceId?: string | null;
  /** The coach's list: how well somebody fits the words, and whether that orders them. */
  fit?: (p: Person, word: string) => number | null;
  ranked?: boolean;
};
/** Whose check-in was reviewed in this visit. They stop waiting, and may leave a filter while their file is open. */
export type Settled = ReadonlySet<string>;
const STATUS: Record<string, string> = {
  'pending-approval': 'pending_approval',
};
const settled = (p: Person, done: Settled): Person =>
  done.has(p.id)
    ? {
        ...p,
        row: {
          ...p.row,
          urgency: 'LOW',
          urgencyKind: null,
          urgencyDueAt: null,
          urgencyRemainingSeconds: null,
          urgencySourceSubmissionId: null,
        },
        sort: { ...p.sort, urgency: `2:${'9'.repeat(16)}` },
        weeks: p.weeks.map((w) =>
          w.sent && !w.seen
            ? {
                ...w,
                seen: new Date().toISOString(),
                by: COACHES[0]!.id,
                mark: 'reported',
              }
            : w,
        ),
      }
    : p;
const code = (k: { id: string; key: string }) => btoa(JSON.stringify(k));

export function answer(gyms: readonly GymKey[], q: Asked, done: Settled) {
  const now = Date.now(),
    f = q.filters,
    down = q.sort.direction === 'desc' ? -1 : 1,
    inGyms = q.workspaceId ? [q.workspaceId] : f.workspaceIds;
  const words = q.searchTokens.map((w) => w.normalize('NFKC').toLowerCase());
  const has = <T>(list: readonly T[] | undefined, v: T) =>
    !list?.length || list.includes(v);
  const list = gyms
    .filter((g) => has(inGyms, GYMS[g].id as string))
    .flatMap((g) => peopleOf(g, now))
    .map((p) => settled(p, done))
    .filter(
      (p) =>
        (q.fit
          ? q.searchTokens.every((w) => q.fit!(p, w) !== null)
          : words.every((w) => p.words.includes(w))) &&
        (!f.status?.length ||
          f.status.some(
            (s) =>
              (STATUS[s] ?? s) === p.row.lifecycleState ||
              (s === 'expiring' &&
                f.expiringHours !== undefined &&
                p.row.lifecycleState === 'active' &&
                p.row.remainingSeconds !== null &&
                p.row.remainingSeconds <= f.expiringHours * 3600),
          )) &&
        has(f.packageVersionIds, PACKS[p.pack]!.id) &&
        ((!f.trainerIds?.length && !f.includeUnassigned) ||
          (p.coach === null
            ? !!f.includeUnassigned
            : !!f.trainerIds?.includes(COACHES[p.coach]!.id))) &&
        has(f.expiryBuckets, p.bucket) &&
        has(f.urgency, p.row.urgency),
    );
  const field = q.sort.field;
  const { fit, searchTokens } = q,
    rank = new Map(
      fit && q.ranked !== false && searchTokens.length
        ? list.map((p) => [
            p.id,
            Math.max(...searchTokens.map((w) => fit(p, w)!)),
          ])
        : [],
    );
  return list.sort((a, b) =>
    rank.get(a.id) !== rank.get(b.id)
      ? rank.get(a.id)! - rank.get(b.id)!
      : a.sort[field] === b.sort[field]
        ? a.id < b.id
          ? -1
          : 1
        : a.sort[field] < b.sort[field]
          ? -down
          : down,
  );
}
export function pageOf(list: Person[], q: Asked) {
  const limit = q.page?.limit ?? CLIENTS_PAGE_SIZE,
    after = q.page?.cursor
      ? (JSON.parse(atob(q.page.cursor)) as { id: string; key: string })
      : null,
    down = q.sort.direction === 'desc';
  const stood = after ? list.findIndex((p) => p.id === after.id) : -1;
  const from =
    stood >= 0
      ? stood + 1
      : after
        ? list.findIndex((p) => {
            const k = p.sort[q.sort.field];
            return k === after.key
              ? p.id > after.id
              : down
                ? k < after.key
                : k > after.key;
          })
        : 0;
  const rows = from < 0 ? [] : list.slice(from, from + limit),
    last = rows[rows.length - 1];
  return {
    status: 'ok' as const,
    rows: rows.map((p): ClientDirectoryRow => p.row),
    nextCursor:
      last && from + limit < list.length
        ? code({ id: last.id, key: last.sort[q.sort.field] })
        : null,
  };
}
/** The page they stand on today. When the list got shorter since the address was written: its last page. */
export const pageFor = (
  a: Pick<ListAddress, 'at' | 'page'>,
  place: PlaceInList,
  pages: number,
) =>
  Math.min(
    a.at && place.position
      ? Math.floor((place.position - 1) / CLIENTS_PAGE_SIZE)
      : a.page,
    pages - 1,
  );
export function placeOf(
  list: Person[],
  field: DirectorySort,
  client: string | null,
  everybody: () => Person | undefined,
): PlaceInList {
  const at = client ? list.findIndex((p) => p.id === client) : -1,
    who = (p?: Person) =>
      p ? { id: p.id, ws: GYMS[p.gym].id, name: displayName(p.row) } : null,
    me = at >= 0 ? list[at] : everybody();
  return {
    total: list.length,
    position: at < 0 ? null : at + 1,
    me: me ? { name: displayName(me.row), life: me.row.lifecycleState } : null,
    prev: at > 0 ? who(list[at - 1]) : null,
    next: at >= 0 ? who(list[at + 1]) : null,
    cursors: list.flatMap((p, i) =>
      (i + 1) % CLIENTS_PAGE_SIZE === 0 && i + 1 < list.length
        ? [code({ id: p.id, key: p.sort[field] })]
        : [],
    ),
  };
}
const find = (gyms: readonly GymKey[], cid: string, done: Settled) => {
  const now = Date.now();
  for (const g of gyms) {
    const p = peopleOf(g, now).find((x) => x.id === cid);
    if (p) return settled(p, done);
  }
};
export const findPerson = find;
export function factsOf(
  gyms: readonly GymKey[],
  ids: string[],
  done: Settled,
): RowFacts | null {
  const now = Date.now();
  return rowsFrom({
    status: 'ok',
    today: dayOf(now),
    now: new Date(now).toISOString(),
    rows: ids.flatMap((x): Raw[] => {
      const p = find(gyms, x, done);
      return p
        ? [
            {
              id: x,
              coach: p.coach === null ? null : { ...COACHES[p.coach]! },
              term: p.term,
              from: p.term.start,
              ice: (p.term.freezes as Raw[]).map((z) => [z.on, z.held]),
              weeks: p.weeks,
              line: p.weights.length
                ? {
                    type: 'bodyWeight',
                    unit_en: 'kg',
                    unit_ar: 'كجم',
                    points: p.weights,
                  }
                : null,
            },
          ]
        : [];
    }),
  });
}
