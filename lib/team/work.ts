/** What waits with every coach of one gym, as the database tells it (20270330020000). Safe for the browser. An answer that is not exactly what was agreed is no answer. */
import { parseLook, type Look } from '../platform-owner/look';

export const KINDS = ['checkin', 'plan', 'swap'] as const;
export type Kind = (typeof KINDS)[number];
/** One client's work of one kind; the oldest stands for them, as in Priorities. */
export type Item = {
  id: string;
  /** `NONE` when the client has no coach. */
  coach: string;
  client: string;
  name: string;
  /** Only where two people share a name. */
  handle: string | null;
  kind: Kind;
  at: number;
  /** `at` to the microsecond, as the database said it: the next page begins after it. */
  stamp: string;
};
export type Count = { count: number; late: number; oldest: number };
export type Group = {
  id: string;
  /** null: the clients without a coach. */
  name: string | null;
  look: Look | null;
  clients: number;
  kinds: Partial<Record<Kind, Count>>;
  /** The first of each list, oldest first; the rest is asked for. */
  items: Item[];
  /** In the last seven Cairo days. Only counted with the follow-ups. */
  reviewed: number;
  rejected: number;
};
export type Where = {
  client: string;
  state: 'waiting' | 'older' | 'reviewed' | 'closed';
  at: number | null;
} & Reviewer;
type Reviewer = { you: boolean; by: string | null; lifter: boolean };
export type Work = {
  asOf: number;
  /** Clients whose week is still theirs to send. */
  unsent: number;
  groups: Group[];
  /** Where the check-in stands that was asked about. null: there is no such one here. */
  item: Where | null;
};
export type Reviewed = {
  id: string;
  client: string;
  name: string;
  at: number;
  stamp: string;
  state: 'onTime' | 'late' | 'rejected';
  reason: string | null;
} & Reviewer;

/** The group of clients without a coach, also as a word in an address. */
export const NONE = 'none';
export const HOUR = 3_600_000;
const EMPTY: Count = { count: 0, late: 0, oldest: Infinity };
export const countOf = (g: Group | undefined, kind: Kind | 'all'): Count =>
  !g
    ? EMPTY
    : kind !== 'all'
      ? (g.kinds[kind] ?? EMPTY)
      : KINDS.reduce<Count>((sum, k) => {
          const x = g.kinds[k];
          return x
            ? {
                count: sum.count + x.count,
                late: sum.late + x.late,
                oldest: Math.min(sum.oldest, x.oldest),
              }
            : sum;
        }, EMPTY);
export const byAge = (a: Item, b: Item) =>
  a.at - b.at ||
  (a.client < b.client ? -1 : a.client > b.client ? 1 : 0) ||
  (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0);

type Raw = Record<string, unknown>;
class Unexpected extends Error {}
const no = (what: string): never => {
  throw new Unexpected(what);
};
const row = (x: unknown): Raw =>
  x !== null && typeof x === 'object' && !Array.isArray(x)
    ? (x as Raw)
    : no('row');
const rows = (x: unknown): Raw[] =>
  Array.isArray(x) ? x.map(row) : no('rows');
const text = (x: unknown): string =>
  typeof x === 'string' && x ? x : no('text');
const maybe = (x: unknown) => (x === null || x === undefined ? null : text(x));
const count = (x: unknown): number =>
  Number.isSafeInteger(x) && (x as number) >= 0 ? (x as number) : no('count');
const time = (x: unknown): number => {
  const at = Date.parse(text(x));
  return Number.isFinite(at) ? at : no('time');
};
const one = <T extends string>(all: readonly T[], x: unknown): T =>
  all.includes(x as T) ? (x as T) : no('one');
const who = (x: Raw): Reviewer => ({
  you: x.you === true,
  by: maybe(x.by),
  lifter: x.lifter === true,
});
const itemOf = (x: Raw, coach: string): Item => ({
  id: text(x.ref),
  coach,
  client: text(x.client),
  name: text(x.name),
  handle: maybe(x.handle),
  kind: one(KINDS, x.kind),
  at: time(x.at),
  stamp: text(x.at),
});
const read =
  <A extends unknown[], T>(f: (value: Raw, ...more: A) => T) =>
  (value: unknown, ...more: A): T | null => {
    try {
      const v = row(value);
      return v.status === 'ok' ? f(v, ...more) : null;
    } catch (e) {
      if (e instanceof Unexpected) return null;
      throw e;
    }
  };

export const workFrom = read((v): Work => {
  const item = v.item === null ? null : row(v.item);
  return {
    asOf: time(v.as_of),
    unsent: count(v.unsent),
    groups: rows(v.coaches).map((g): Group => {
      const id = maybe(g.id) ?? NONE;
      return {
        id,
        name: id === NONE ? null : text(g.name),
        look: parseLook(g.look),
        clients: count(g.clients),
        kinds: Object.fromEntries(
          Object.entries(row(g.kinds)).map(([k, x]) => [
            one(KINDS, k),
            {
              count: count(row(x).count),
              late: count(row(x).late),
              oldest: time(row(x).oldest),
            },
          ]),
        ),
        items: rows(g.items).map((x) => itemOf(x, id)),
        reviewed: count(g.reviewed),
        rejected: count(g.rejected),
      };
    }),
    item: item && {
      client: text(item.client),
      state: one(['waiting', 'older', 'reviewed', 'closed'], item.state),
      at: item.at === null ? null : time(item.at),
      ...who(item),
    },
  };
});
export const itemsFrom = read((v, coach: string): Item[] =>
  rows(v.items).map((x) => itemOf(x, coach)),
);
export const reviewedFrom = read((v): Reviewed[] =>
  rows(v.items).map((x) => ({
    id: text(x.ref),
    client: text(x.client),
    name: text(x.name),
    at: time(x.at),
    stamp: text(x.at),
    state: one(['onTime', 'late', 'rejected'], x.state),
    reason: maybe(x.reason),
    ...who(x),
  })),
);
