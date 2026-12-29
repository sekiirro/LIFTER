import type { SmallerLine } from '../../../lib/platform-owner/priority-details';

export const DAY = 86_400_000;

/** One person, payment or salary inside an item. */
export type Row = {
  id: string;
  name: string;
  /** Package name (always Latin) or, for salaries, the job. */
  detail: string;
  minor: string;
  currency: string;
  /** Days this one has waited, or is late. */
  days: number;
  /** The day a payment was due, as a date without a time. */
  due?: string;
  /** Where this one is settled, for a reader who does not settle it here. */
  href?: string;
  handle?: string;
  event?: string;
  fresh?: boolean;
  pinned?: boolean;
  /** Salaries: incentives less deductions already inside the amount. */
  extra?: string;
};
export type SeatKind = 'clients' | 'trainers' | 'sales';
export type Seat = { kind: SeatKind; used: number; limit: number };
/** One person in work that is done elsewhere: said here, opened at its exact record. */
export type Person = {
  id: string;
  name: string;
  /** Only when two people in view share the name. */
  handle?: string;
  href: string;
  /** The bell's own name for it, for reading and for the address. */
  event?: string;
  /** Since when, or for an ending the last moment. null: not recorded. */
  at: number | null;
  /** The half of a first plan that is still missing. */
  missing?: 'workout' | 'nutrition' | 'both';
  /** The food a client wants changed, and why in their own words. */
  food?: string;
  says?: string;
  /** Package, always Latin. */
  pack?: string;
  /** What a payment or a registration is about. */
  minor?: string;
  currency?: string;
  /** Named by an address and standing further down than the first few: shown in its place, never counted as a page. */
  pinned?: boolean;
  /** Whose client it is, where the row itself does not say so. */
  coach?: string;
  fresh?: boolean;
};
/** A payment or a registration as one line of a card, and back. */
export const personOf = (r: Row, now: number): Person => ({
  id: r.id,
  name: r.name,
  ...(r.handle ? { handle: r.handle } : {}),
  href: r.href ?? '',
  ...(r.event ? { event: r.event } : {}),
  at: now - r.days * DAY,
  pack: r.detail,
  minor: r.minor,
  currency: r.currency,
  ...(r.fresh ? { fresh: true } : {}),
  ...(r.pinned ? { pinned: true } : {}),
});
export const rowOf = (p: Person, now: number): Row => ({
  id: p.id,
  name: p.name,
  ...(p.handle ? { handle: p.handle } : {}),
  detail: p.pack ?? '',
  minor: p.minor ?? '',
  currency: p.currency ?? '',
  days: Math.max(0, (now - (p.at ?? now)) / DAY),
  href: p.href,
  ...(p.event ? { event: p.event } : {}),
  fresh: !!p.fresh,
  ...(p.pinned ? { pinned: true } : {}),
});
/** Whose turn it is. */
export type Hands = 'you' | 'coach' | 'client';
/** Work with people in it. `n` counts everybody, `people` is a bounded first part, oldest first. */
export type WorkKind = 'checkin' | 'plan' | 'swap' | 'unsent' | 'ended';
/** Seven days, today first. `last` is the last day somebody still has. */
export type LastDay = { day: string; left: number; urgent: boolean; n: number };
type Base = {
  key: string;
  ws: string | null;
  /** What the feed calls the workspace, for one the shell has not loaded. */
  name?: string;
  /** When the wait began. null: nobody recorded it. */
  since: number | null;
  /** Left out where every item is the reader's own. */
  hands?: Hands;
  /** What is inside could not be read. */
  broken?: boolean;
  /** Not opened yet. Left out where the page does not say so. */
  fresh?: number;
};
/** `n` is how many there are; `rows` may hold fewer, or none when they could not be read. */
type Many = {
  rows: Row[];
  n?: number;
  /** What all of them come to, per currency, where the reader is told so without choosing. */
  owed?: readonly { currency: string; minor: string }[];
};
export type Item = Base &
  (
    | ({ kind: 'registration' | 'overdue' } & Many)
    | ({
        kind: 'payroll';
        month: string;
        /** Whoever can't be paid from here yet. They are part of `n`, never of `rows`. */ stuck?: {
          id: string;
          name: string;
          set: boolean;
        }[];
      } & Many)
    /* Settled on each client's own page: the money has to have gone back first. */
    | { kind: 'smaller'; people: SmallerLine[]; n: number }
    /* The kinds of seat that have run out. Empty when that could not be read. */
    | { kind: 'capacity'; seats: Seat[] }
    | {
        kind: 'fx_pending';
        count: number;
        currency: string;
        /** The day of the missing rate. null when there are several, or nobody knows. */
        rateDay: number | null;
        /** Payments and everything given back on them. */
        lines: number;
        /** The part of what was given back that is refunds. Left out when it is all of it. */
        refunds?: number;
        rates: number;
        /** How many of those Reports counts in the month it opens on. */
        inReports: number;
      }
    /* The owner writes a release in both languages, as the release studio asks for. */
    | { kind: 'release'; title: string; titleAr?: string; at: number }
    | {
        kind: WorkKind;
        people: Person[];
        n: number;
        /** Everybody by full days waited: today first, the last place holds everything older. */
        spread?: readonly number[];
      }
    | { kind: 'ending'; days: LastDay[]; people: Person[]; n: number }
  );
export type Kind = Item['kind'];

export const countOf = (i: Item) =>
  'rows' in i
    ? (i.n ?? i.rows.length)
    : i.kind === 'fx_pending'
      ? i.count
      : 'people' in i
        ? i.n
        : 1;
export const clientSeats = (i: Item) =>
  i.kind === 'capacity' ? i.seats.find((s) => s.kind === 'clients') : undefined;
/** New clients and the seats they will need, in the same workspace. */
export const heldUp = (item: Item, items: readonly Item[]) => {
  if (item.kind === 'capacity')
    return clientSeats(item)
      ? (items.find((i) => i.kind === 'registration' && i.ws === item.ws) ??
          null)
      : null;
  return item.kind === 'registration'
    ? (items.find((i) => i.ws === item.ws && clientSeats(i)) ?? null)
    : null;
};
