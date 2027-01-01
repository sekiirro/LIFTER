/** Where Today gets its day from and where its buttons lead: the server's answers, or the invented days of the showcase. */
import type {
  Day,
  Figure,
  Finished,
  Item,
  Kind,
  Owed,
  Person,
  Source,
} from './model';

/** Two or three answers of one check-in, asked for by a press. Never kept anywhere but on the open panel. */
export type Answer = {
  q: { ar?: string; en?: string };
  a: string;
  unit?: string;
  /** One number at most, against the client's check-in before: "-0.8". */
  delta?: string;
};
export type Reading =
  | { status: 'ok'; answers: Answer[] }
  | { status: 'denied' | 'answered' | 'gone' | 'failed' };

export type Question = {
  /** The page's four figures; "later" is what is due later and what has no deadline. */
  bands: Figure[];
  kinds?: Kind[];
  /** One coming day, counted from today. */
  day?: number;
  /** One stretch of today, in minutes; `to` is not part of it. */
  span?: { from: number; to: number };
  search?: string;
  after?: string | null;
  /** The line shows people, each once; the panel shows tasks. */
  by: 'item' | 'client';
  /** One exact task, with the page it stands on. */
  focus?: string;
  limit?: number;
};
export type Page = {
  /** All of the question without the search; `matched` with it. */
  total: number;
  matched: number;
  items: Item[];
  finished: Finished[];
  people: Record<string, Person>;
  /** By client: how much each of them is owed in all, whatever was asked. */
  owes?: Record<string, number>;
  next: string | null;
  focus?: 'open' | 'done' | 'answered' | 'not_mine' | 'gone';
};
export type OwedPage = {
  total: number;
  rows: Owed[];
  people: Record<string, Person>;
  next: string | null;
};
/** `null`: could not be read. `denied`: this gym is no longer theirs, so nothing of it may stay on the page. */
export type Got<T> = T | null | 'denied';
export type TodayPort = {
  live: boolean;
  /** The first screen again, or only the parts that failed. */
  again: (day: Day, what: Source[] | null) => Promise<Got<Day>>;
  preview: (item: Item) => Promise<Reading>;
  page: (day: Day, q: Question) => Promise<Got<Page>>;
  owed: (day: Day, after: string | null) => Promise<Got<OwedPage>>;
  /** Real addresses. Null in the showcase, where a press only says what would open. */
  to: ((what: 'file' | 'task', who: string, item?: Item) => string) | null;
};
