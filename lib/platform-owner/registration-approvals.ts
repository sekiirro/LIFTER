/** What the Registration approvals page knows about people, and the one place that turns the database's answer into it. */
export const TABS = ['pending', 'approved', 'rejected'] as const;
export type Tab = (typeof TABS)[number];
export const SORTS = [
  'oldest',
  'newest',
  'payment_low',
  'payment_high',
] as const;
export type Sort = (typeof SORTS)[number];
export type Query = {
  tab: Tab;
  q: string;
  pkg: string;
  currency: string;
  sort: Sort;
  page: number;
};
export type Item = {
  id: string;
  /** Empty once the account was deleted and its name with it. */
  name: string;
  /** ISO instant. */
  signup: string;
  tab: Tab;
  pkg: string;
  minor: string;
  currency: string;
};
export type Sum = { currency: string; minor: string };
export type List = {
  tab: Tab;
  page: number;
  matched: number;
  totals: Record<Tab, number>;
  packages: string[];
  currencies: string[];
  /** First payments of the pending registrations that match, each currency on its own. */
  expected: Sum[];
  items: Item[];
  /** Who here shares a name with someone else in the workspace, on whatever tab, page or filter that person is. */
  twins: string[];
  at: number;
};
/** `offset`: days after the plans are delivered. null: no day was set. */
export type Part = { seq: number; minor: string; offset: number | null };
export type Due = {
  seq: number;
  /** null until the subscription starts, and for the first payment. */
  due: string | null;
  paid: boolean;
  collected: string | null;
};
export type Detail = {
  id: string;
  name: string;
  signup: string;
  tab: Tab;
  pkg: string;
  total: string;
  currency: string;
  parts: Part[];
  /** The day the first payment was received. null as well when that record was taken back later. */
  receipt: string | null;
  subscription: string | null;
  /** null when it may not be seen. */
  dues: Due[] | null;
  /** The day it was approved or rejected. */
  decided: string | null;
  /** The day the subscription started: by delivered plans, or by the owner without waiting for them. */
  started: { on: string; by: 'plans' | 'owner' } | null;
  /** The account is being deleted, so nothing can be decided about it. */
  leaving: boolean;
};
export type Receipt = {
  id: string;
  minor: string;
  currency: string;
  day: string;
  at: number;
  subscription?: string | null;
};

export const PAGE = 15;
const FROM: Record<string, Tab> = {
  'pending-approval': 'pending',
  approved: 'approved',
  rejected: 'rejected',
};
export const stateOf = (tab: Tab) =>
  tab === 'pending' ? 'pending-approval' : tab;
/** Pending: whoever has waited longest. Decided: the latest. */
export const usualSort = (tab: Tab): Sort =>
  tab === 'pending' ? 'oldest' : 'newest';

type Loose = Record<string, unknown>;
const one = (v: string | string[] | undefined | null) =>
  typeof v === 'string' ? v : '';
/** The address, read the same way by the server and the page. */
export function queryFrom(
  get: (key: string) => string | string[] | undefined | null,
): Query {
  const tab = TABS.find((t) => t === one(get('tab'))) ?? 'pending';
  const currency = /^[A-Z]{3}$/.test(one(get('currency')))
    ? one(get('currency'))
    : '';
  const sort = SORTS.find((s) => s === one(get('sort')));
  const page = Number(one(get('page')) || 1);
  return {
    tab,
    q: one(get('q')).slice(0, 200),
    pkg: one(get('package')).slice(0, 200),
    currency,
    /* Amounts in different currencies have no order. */
    sort:
      sort && (currency || !sort.startsWith('payment')) ? sort : usualSort(tab),
    page: Number.isSafeInteger(page) && page > 0 && page <= 100_000 ? page : 1,
  };
}
export const isQuery = (v: unknown): v is Query => {
  if (!v || typeof v !== 'object') return false;
  const q = v as Loose;
  return (
    (TABS as readonly unknown[]).includes(q.tab) &&
    (SORTS as readonly unknown[]).includes(q.sort) &&
    typeof q.q === 'string' &&
    q.q.length <= 200 &&
    typeof q.pkg === 'string' &&
    q.pkg.length <= 200 &&
    typeof q.currency === 'string' &&
    /^([A-Z]{3})?$/.test(q.currency) &&
    Number.isSafeInteger(q.page) &&
    Number(q.page) > 0 &&
    Number(q.page) <= 100_000
  );
};

/* Anything that isn't exactly what was agreed is no answer at all: half a payment is worse than "it didn't load". */
class Unexpected extends Error {}
const fail = (): never => {
  throw new Unexpected();
};
const obj = (v: unknown) =>
  v !== null && typeof v === 'object' && !Array.isArray(v)
    ? (v as Loose)
    : fail();
const arr = (v: unknown) => (Array.isArray(v) ? v : fail());
const str = (v: unknown) => (typeof v === 'string' ? v : fail());
const int = (v: unknown) =>
  Number.isSafeInteger(v) && Number(v) >= 0 ? Number(v) : fail();
const money = (v: unknown) =>
  typeof v === 'string' && /^[0-9]{1,19}$/.test(v) ? v : fail();
const code = (v: unknown) =>
  typeof v === 'string' && /^[A-Z]{3}$/.test(v) ? v : fail();
const day = (v: unknown) =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : fail();
const maybe = <T>(v: unknown, read: (v: unknown) => T) =>
  v === null || v === undefined ? null : read(v);
const tabOf = (v: unknown) => FROM[str(v)] ?? fail();
const instant = (v: unknown) =>
  Number.isFinite(Date.parse(str(v))) ? str(v) : fail();
const answer = <T>(read: () => T): T | null => {
  try {
    return read();
  } catch (e) {
    if (e instanceof Unexpected) return null;
    throw e;
  }
};

function detailFrom(v: unknown): Detail {
  const d = obj(v);
  const started = maybe(d.started_on, day);
  return {
    id: str(d.client_id),
    name: maybe(d.name, str) ?? '',
    signup: instant(d.signup_time),
    tab: tabOf(d.approval_state),
    pkg: str(d.package_name),
    total: money(d.price_minor),
    currency: code(d.currency),
    parts: arr(d.installments).length
      ? arr(d.installments).map((x) => {
          const p = obj(x);
          return {
            seq: int(p.seq),
            minor: money(p.amount_minor),
            offset: maybe(p.day_offset, int),
          };
        })
      : fail(),
    receipt: maybe(d.receipt_date, day),
    subscription: maybe(d.subscription_id, str),
    dues:
      maybe(d.dues, arr)?.map((x) => {
        const u = obj(x);
        return {
          seq: int(u.seq),
          due: maybe(u.due_on, day),
          paid: u.paid === true,
          collected: maybe(u.collected_on, day),
        };
      }) ?? null,
    decided: maybe(d.decided_on, day),
    started: started
      ? { on: started, by: d.started_by === 'owner' ? 'owner' : 'plans' }
      : null,
    leaving: d.leaving === true,
  };
}
/** null: not an answer this page understands. */
export const storyFrom = (data: unknown) =>
  answer(() => {
    const a = obj(data);
    return a.status === 'ok' ? detailFrom(a.item) : fail();
  });
export type Reading = { list: List; stories: Detail[] };
export const pageFrom = (data: unknown, at: number): Reading | null =>
  answer(() => {
    const a = obj(data);
    if (a.status !== 'ok') return fail();
    const totals = obj(a.totals);
    return {
      list: {
        tab: tabOf(a.tab),
        page: int(a.page),
        matched: int(a.matched),
        totals: {
          pending: int(totals.pending),
          approved: int(totals.approved),
          rejected: int(totals.rejected),
        },
        packages: arr(a.packages).map(str),
        currencies: arr(a.currencies).map(code),
        expected: arr(a.pending_first_payments).map((x) => ({
          currency: code(obj(x).currency),
          /* A sum of many payments may have more digits than one of them. */
          minor: /^\d+$/.test(str(obj(x).amount_minor))
            ? str(obj(x).amount_minor)
            : fail(),
        })),
        items: arr(a.items).map((x) => {
          const i = obj(x);
          return {
            id: str(i.client_id),
            name: maybe(i.name, str) ?? '',
            signup: instant(i.signup_time),
            tab: tabOf(i.approval_state),
            pkg: str(i.package_name),
            minor: money(i.first_amount_minor),
            currency: code(i.currency),
          };
        }),
        twins: (maybe(a.twins, arr) ?? []).map(str),
        at,
      },
      stories: arr(a.stories)
        .filter((x) => x !== null)
        .map(detailFrom),
    };
  });

/* ---------------------------------------------- one registration on its own page */

/** Someone else in the workspace with the same name. */
export type Twin = Item;
/** Who follows them. The approval leaves the choice to a job, so for a while nobody can say. */
export type Coach =
  | { state: 'assigned'; name: string }
  | { state: 'waiting' }
  | { state: 'none' };
export type About = {
  twins: Twin[];
  /** null until they are approved. */
  coach: Coach | null;
};
/** Client seats. `limit` null: no limit. */
export type Room = { limit: number | null; used: number };

export const aboutFrom = (data: unknown): About | null =>
  answer(() => {
    const a = obj(data);
    if (a.status !== 'ok') return fail();
    const state = maybe(a.coach_state, str);
    return {
      twins: arr(a.twins).map((x) => {
        const t = obj(x);
        return {
          id: str(t.client_id),
          name: str(t.name),
          signup: instant(t.signup_time),
          tab: tabOf(t.approval_state),
          pkg: str(t.package_name),
          minor: money(t.first_amount_minor),
          currency: code(t.currency),
        };
      }),
      coach:
        state === null
          ? null
          : state === 'assigned'
            ? { state, name: str(a.coach_name) }
            : state === 'waiting' || state === 'none'
              ? { state }
              : fail(),
    };
  });
export const roomFrom = (data: unknown): Room | null =>
  answer(() => {
    const a = obj(data);
    return a.status === 'ok'
      ? { limit: maybe(a.limit, int), used: int(a.used) }
      : fail();
  });
/**
 * A bare link to one person is answered with the list they are in. An address that also says which list means that list:
 * looking the person up would throw its filters away.
 */
export const lookUp = (
  get: (key: string) => string | string[] | undefined | null,
) =>
  /* The usual list is never named in an address, except on the way back to it. */
  one(get('tab')) !== 'pending' &&
  !['q', 'package', 'currency', 'sort', 'page'].some((k) => one(get(k)) !== '');

/** Who decides about registrations. */
export type Decider = 'platform_owner' | 'workspace_owner';
/** What this reader can do about something that stands in the way. Whoever can't is told who can. */
export type Ways = {
  /** Start a suspended workspace again. */
  resume: boolean;
  /** Make room for more clients. */
  seats: boolean;
  /** Correct a payment that is on record. */
  correct: boolean;
};
/** The only difference between the two on these pages. What the server lets them do is decided there, not here. */
export const WAYS: Record<Decider, Ways> = {
  platform_owner: { resume: true, seats: true, correct: true },
  workspace_owner: { resume: false, seats: false, correct: false },
};
/** The Platform Owner in every workspace, a gym owner in their own, nobody else anywhere. */
export const decider = (
  actor: {
    role: string | null;
    deleted?: unknown;
    activeWorkspaceIds: readonly string[];
  } | null,
  ws: string,
): Decider | null =>
  !actor || actor.deleted
    ? null
    : actor.role === 'platform_owner' ||
        (actor.role === 'workspace_owner' &&
          actor.activeWorkspaceIds.includes(ws))
      ? (actor.role as Decider)
      : null;
