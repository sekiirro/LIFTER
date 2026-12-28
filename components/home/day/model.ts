/**
 * What the first page of one gym knows. The server counts and decides; the page only draws, so nothing here adds money up.
 * `null` always means "could not be read", never "nothing there".
 */
import type { Figure } from '../../po/people/figure';

export type Kind = 'approval' | 'payment' | 'checkin' | 'plan' | 'swap';
export type Part = 'approvals' | 'payments' | 'coaches' | 'month' | 'clients';

/** One thing that waits for the owner, named by the person it is about. */
export type Item = {
  /** A registration is its client, an instalment is the obligation it settles. */
  id: string;
  client: string;
  name: string;
  /** Only when two people who wait share the name. */
  username?: string;
  kind: Kind;
  /** Full days since it started waiting. */
  days: number;
  /** The day it was asked for, or the day it was due. */
  since: string;
  amountMinor?: string;
  currency?: string;
  pack: string;
  /** Second of three payments, and so on. For the words only: a renewal starts again at one, and a cancelled one is left out. */
  part?: readonly [number, number];
  /** What recording an instalment has to name, so a changed one is refused. */
  pay?: {
    subscription: string;
    /** Its own running number in the subscription, which goes on after a renewal. Never `part`. */
    seq: number;
    revision: number;
    event: string | null;
  };
};
export type Work = {
  client: string;
  name: string;
  kind: Kind;
  days: number;
};
export type Coach = {
  id: string;
  name: string;
  figure: Figure;
  clients: number;
  waiting: number;
  /** Full days of the oldest thing. null: nothing waits. */
  oldest: number | null;
  /** The oldest few, oldest first: what the number is made of. */
  work: readonly Work[];
};
export type Team = {
  list: readonly Coach[];
  /** With every coach, those beyond the list included. */
  waiting: number;
  rest: number;
  /** Clients nobody coaches. */
  unled: number;
};
export type Ending = {
  id: string;
  name: string;
  username?: string;
  pack: string;
};
/** Seven days, today first. A day is the last one somebody still has. */
export type EndDay = {
  day: string;
  left: number;
  /** In the last 72 hours. The server says it, for the whole day. */
  urgent: boolean;
  count: number;
  people: readonly Ending[];
};
export type Ends = {
  count: number;
  urgent: number;
  days: readonly EndDay[];
};
export type Money = {
  /** Minor units of EGP, refunds and corrections already taken off. */
  paid: string;
  share: string;
  stays: string;
  back: string;
  /** null: there was no month before. '0': nothing came in then. */
  previous: string | null;
  /** Money in another currency that has no rate yet. */
  unrated: readonly { currency: string; minor: string }[];
  /** What each day of this month added, up to today. Adds up to `paid`. Missing: no line is drawn. */
  days?: readonly string[];
  /** The same for every day of the month before. Adds up to `previous`. */
  before?: readonly string[];
};
/** How a decision ended. Only `done` was recorded now. */
export type Answer =
  | 'done'
  /** It had been recorded before. Nothing was recorded twice. */
  | 'already'
  /** What was on the screen is no longer true. Nothing was recorded. */
  | 'changed'
  | 'denied'
  /** The gym has no place left. Nothing was recorded. */
  | 'full'
  /** The registration itself has to be looked at first. Nothing was recorded. */
  | 'open'
  /** Nobody knows yet. The same request may be sent again, never a new one. */
  | 'lost';
export type Pack = { id: string; name: string; clients: number };
export type Packs = {
  list: readonly Pack[];
  /** Clients on the packages beyond the list, and how many those are. */
  rest: number;
  others: number;
};
export type Gym = {
  id: string;
  name: string;
  /** null: the gym has not chosen a colour. */
  color: string | null;
};
export type Day = {
  gym: Pick<Gym, 'id'>;
  /** The moment it was read. */
  asOf: string;
  /** Cairo's day then. */
  today: string;
  /** Active clients. */
  total: number | null;
  /** `items` is a bounded first part, oldest first in each group. The counts are always of everything. */
  you: {
    items: readonly Item[];
    approvals: number;
    payments: number;
    /** Coaching of clients nobody else coaches. */
    works: number;
  } | null;
  team: Team | null;
  ends: Ends | null;
  money: Money | null;
  packs: Packs | null;
  missing: readonly Part[];
  /** This person may not see money. That is not a missing part. */
  noMoney?: boolean;
};

export const yours = (d: Pick<Day, 'you'>) =>
  d.you ? d.you.approvals + d.you.payments + d.you.works : null;
/** Nothing may be called quiet while a part of the answer is missing. */
export const sure = (d: Day) =>
  !d.missing.some((p) => p !== 'month' && p !== 'clients');
export const quiet = (d: Day) => sure(d) && yours(d) === 0 && !d.team?.waiting;
/** Nobody has been let in, and nobody waits to be. */
export const empty = (d: Day) => d.total === 0 && sure(d) && yours(d) === 0;

/** Money can be lost, then somebody can walk away. The oldest first inside each. */
const RANK: Record<Kind, number> = {
  approval: 0,
  payment: 1,
  checkin: 2,
  swap: 2,
  plan: 2,
};
export const byTurn = (a: Item, b: Item) =>
  RANK[a.kind] - RANK[b.kind] || b.days - a.days || a.id.localeCompare(b.id);

/** The record behind it. */
export function hrefOf(item: Item, ws: string) {
  const at = `?workspace=${encodeURIComponent(ws)}`;
  return item.kind === 'approval'
    ? `/registration-approvals/${item.client}${at}`
    : item.kind === 'payment'
      ? `/payments/${item.pay?.subscription ?? ''}${at}&client=${item.client}`
      : `/clients/${item.client}${at}`;
}
