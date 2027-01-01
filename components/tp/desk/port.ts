/** What the two queues ask for, whoever answers: the coach's reads and writes in the app, invented ones in the preview. */
import type { Look } from '../../../lib/platform-owner/look';
import type { LabFood } from '../../../lib/nutrition-lab/types';
import type { NutritionQuantity } from '../../../lib/plans/nutrition/types';
import type { Cover } from '../../../lib/trainer-portal/coach-today';
import type { Sheet } from './answers';
import type { Next, Place } from './order';
import type { Bi } from './say';

export const PAGE = 16;
/** Not this coach's to read any more: told apart from an answer that did not come. */
export class Denied extends Error {}

export type Person = {
  id: string;
  name: string;
  look: Look;
  /** undefined: not asked for, so nothing is said about it. */
  telegram: string | null | undefined;
  phone: string | null | undefined;
  /** The coach's own work. */
  mine: boolean;
  /** The person, where the task has an id of its own. */
  client?: string;
};

/* ── check-ins ── */
export type Band = 'late' | 'today' | 'later' | 'none';
/** One submitted check-in. Times in minutes from the moment of the answer: before it negative, after it positive. */
export type Row = Person & {
  /** null: outside the client's subscription, so its day is said instead. */
  week: number | null;
  /** That day, YYYY-MM-DD. */
  on?: string | null;
  sent: number;
  /** When the responsible coach's time began. Later than `sent` only after the client moved. */
  began: number;
  /** null: nobody is responsible at this moment. */
  due: number | null;
  band: Band;
  /** Weeks directly before this one without a check-in. */
  silent: number;
  first: boolean;
  /** The number of the last answered week before this one, where it is known. */
  last?: number | null;
  /** The review would be for a colleague. */
  cover: boolean;
  /** Mine to answer, though the client has moved to somebody else since. */
  left?: boolean;
  /** The Platform Owner refused a review of it. */
  refused?: { reason: Bi; mine: boolean };
};
export type Totals = Record<Band, number | null> & {
  gym: number;
  mine: number;
};
export type Page = {
  rows: Row[];
  totals: Totals;
  total: number;
  /** The server's clock when it answered. */
  at?: number;
};
export type Query = { mine: boolean; find: string; take: number };
/** What became of a check-in that does not wait any more. */
export type Ended = 'done' | 'taken' | 'gone';
export type CheckinPort = {
  /** From what is already known, at once. Only where something is. */
  page?: (q: Query) => Page;
  read: (q: Query) => Promise<Page>;
  /** Exactly one, also where the list has not come that far. */
  one: (id: string) => Promise<Row | { ended: Ended; client: string | null }>;
  /** The one opening that counts. Only after a press. */
  open: (r: Row) => Promise<Sheet>;
  /** `cover` only for a colleague's one: null means that the server did not say. */
  review: (
    r: Row,
  ) => Promise<
    | { how: 'done'; cover?: Cover | null }
    | { how: 'taken' | 'failed' | 'denied' }
  >;
  state: (id: string) => Promise<'open' | Ended>;
};

/* ── food requests ── */
/** A line of the list: enough to decide whom to open, nothing worked out. */
export type AskRow = Person & {
  age: number;
  meal: Bi;
  day: Bi | null;
  text: string;
  food: Bi;
  amount: Bi;
  options: number;
  prepared: boolean;
  /** The plan was published again since: something else stands there, or nothing. */
  changed: 'other' | 'gone' | null;
};
/** One request, once it is opened. */
export type Detail = {
  /** Where the plan stands now, or null when the food is gone. */
  now: Place | null;
  /** What the client will see once it is published. 'unknown': prepared, but not readable here. */
  draft: Next | 'unknown' | null;
  note: string | null;
  total: { kcal: number; protein: number } | null;
  /** What else stands in the draft and would go out with it. */
  others: number;
  noValues: boolean;
  /** Comes with the opened one only. undefined: the row has it already. */
  phone?: string | null;
};
export type Pick = {
  food: LabFood;
  q: NutritionQuantity;
  keepOld: boolean;
  keepNote: boolean;
  /** The option the coach was told would fall out. */
  out: string | null;
};
/** 'taken': another coach closed it; how is not said. */
export type Closed = 'published' | 'declined' | 'withdrawn' | 'taken';
export type Saving =
  { status: 'prepared' } | { status: 'closed' | 'stale' | 'out' };
export type FoodPage = {
  rows: AskRow[];
  total: number;
  gym: number;
  mine: number;
};
export type FoodPort = {
  page?: (q: Query) => FoodPage;
  read: (q: Query) => Promise<FoodPage>;
  open: (id: string) => Promise<Detail | 'closed'>;
  state: (id: string) => Promise<{
    closed: Closed | null;
    draft: boolean;
    /** Once published: what the client has now. */
    food?: { name: Bi; amount: Bi } | null;
  }>;
  decline: (id: string) => Promise<'done' | 'taken'>;
  prepare: (id: string, p: Pick) => Promise<Saving>;
  /** Every food a coach may choose. Asked for once, when a request is opened. */
  foods: () => Promise<readonly LabFood[]>;
};
