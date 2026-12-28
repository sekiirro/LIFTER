import type { SmallerLine } from '../../../lib/platform-owner/priority-details';
import { isOpenDecision } from '../../../lib/platform-owner/priority-order';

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
  /** Salaries: incentives less deductions already inside the amount. */
  extra?: string;
};
export type SeatKind = 'clients' | 'trainers' | 'sales';
export type Seat = { kind: SeatKind; used: number; limit: number };
type Base = {
  key: string;
  ws: string | null;
  /** What the feed calls the workspace, for one the shell has not loaded. */
  name?: string;
  /** When the wait began. null: nobody recorded it. */
  since: number | null;
};
/** `n` is how many there are; `rows` may hold fewer, or none when they could not be read. */
type Many = { rows: Row[]; n?: number };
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
  );
export type Kind = Item['kind'];

export const isDecision = (i: Item) => isOpenDecision(i.kind);
export const countOf = (i: Item) =>
  'rows' in i
    ? (i.n ?? i.rows.length)
    : i.kind === 'fx_pending'
      ? i.count
      : i.kind === 'smaller'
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
