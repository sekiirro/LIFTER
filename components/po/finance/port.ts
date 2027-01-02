/** What the pages ask of whoever keeps the money: the Lab's server, or the sample behind the showcase. */
import type {
  Book,
  BoundedMonthSummary,
  BoundedOpenSummary,
  Cur,
  Due,
  PastMoney,
  PastPay,
  Pay,
  Payment,
  Points,
  Price,
  Purchase,
  Refund,
  Staff,
  Step,
  Client,
  Workspace,
} from './model';

/** One month as it is now. */
export type Month = {
  payments: Payment[];
  refunds: Refund[];
  pay: Record<string, Pay>;
  points: Record<string, Points>;
  /** Late check-ins still under review, by workspace. */
  reviews: Record<string, number>;
  /** Present when the month exceeded the bounded threshold (>2,000 lines) and uses exact server totals. */
  summary?: BoundedMonthSummary;
};
/** Whatever was read together. It replaces what the book had about the same things. */
export type Slice = {
  today: string;
  clients: Record<string, Client>;
  plans: Record<string, Step[]>;
  months: Record<string, Month>;
  people: Omit<Staff, 'pay'>[];
  prices: Price[];
  rates?: Book['rates'];
  open?: {
    workspaces: Workspace[];
    dues: Due[];
    summary?: BoundedOpenSummary;
  };
  year?: { first: string; money: PastMoney[]; pay: PastPay[] };
};
/**
 * changed: it is not as the page showed it any more. blocked: the points month is still open. lost: nobody can say whether it
 * arrived. Whatever the reason, nothing was half done.
 */
export type Why =
  'changed' | 'blocked' | 'denied' | 'refused' | 'lost' | 'failed';
export type Answer<T = object> = ({ ok: true } & T) | { ok: false; why: Why };

export type BaseRow = {
  id: string;
  minor: number;
  cur: Cur;
  market: string;
  rev: number;
  key: string;
};
export type PayRow = { id: string; minor: number; cur: Cur; key: string };
export type PriceRow = Price & { rev: number; key: string };
/** Everything a refund or an upgrade is checked against: what the page showed when it was pressed. */
export type RefundRow = {
  ws: string;
  client: string;
  sub: string;
  minor: number;
  cur: Cur;
  /** What the page said would happen: true ends the plan, false keeps it. */
  whole: boolean;
  about: 'coach' | 'other';
  /** Needed for `other`. */
  reason: string;
  coach: string | null;
  /** Times 100. */
  points: number;
  rev: number;
  back: number;
};
export type UpgradeRow = {
  ws: string;
  client: string;
  sub: string;
  offer: string;
  add: number;
  cur: Cur;
  rev: number;
};
/** A client who is not in the month on screen, and the last time they paid. */
export type Found = {
  client: string;
  name: string;
  ws: string;
  on: string;
  open: string;
};
export type MonthLinesPage = {
  month: string;
  page: number;
  pageSize: number;
  totalMatched: number;
  totalPages: number;
  payments: Payment[];
  refunds: Refund[];
  clients: Record<string, Client>;
  plans: Record<string, Step[]>;
};

export type OpenDuesPage = {
  page: number;
  pageSize: number;
  totalMatched: number;
  totalPages: number;
  dues: Due[];
  clients: Record<string, Client>;
  plans: Record<string, Step[]>;
};

export type Port = {
  /** Somebody else can change it too, so it is read again after every change and when the window comes back. */
  live: boolean;
  read: (months: string[], all: boolean) => Promise<Slice | null>;
  readLines?: (input: {
    month: string;
    workspaceId?: string | null;
    kind?: 'in' | 'back' | 'undo' | null;
    search?: string | null;
    page?: number;
    pageSize?: number;
  }) => Promise<MonthLinesPage | null>;
  readDues?: (input: {
    workspaceId?: string | null;
    search?: string | null;
    page?: number;
    pageSize?: number;
  }) => Promise<OpenDuesPage | null>;
  record: (
    due: Due,
    on: string,
    key: string,
  ) => Promise<Answer<{ day: string; rev: number; event: string }>>;
  undo: (
    pay: Payment,
    key: string,
  ) => Promise<Answer<{ day: string; rev: number; event: string }>>;
  bases: (
    month: string,
    rows: BaseRow[],
  ) => Promise<Answer<{ revs: Record<string, number> }>>;
  line: (row: {
    id: string;
    month: string;
    kind: 'extra' | 'cut';
    minor: number;
    cur: Cur;
    why: string;
    key: string;
  }) => Promise<Answer<{ line: string }>>;
  pay: (month: string, rows: PayRow[]) => Promise<Answer<{ day: string }>>;
  prices: (rows: PriceRow[]) => Promise<Answer>;
  close: (
    month: string,
    ws: string,
  ) => Promise<Answer<{ unsettled: number; waiting: number }>>;
  /** For the payments of one currency and one day, when the bank has none. In EGP for one unit, times 10,000. */
  rate: (cur: Cur, day: string, rate: number) => Promise<Answer>;
  /** What can be given back or upgraded. Null when it could not be read. */
  purchase: (sub: string) => Promise<Purchase | null>;
  refund: (row: RefundRow, key: string) => Promise<Answer<{ day: string }>>;
  upgrade: (
    row: UpgradeRow,
    key: string,
  ) => Promise<Answer<{ day: string; id: string }>>;
  find: (term: string) => Promise<Found[] | null>;
};

export const emptyBook = (today: string): Book => ({
  today,
  first: today.slice(0, 7),
  workspaces: [],
  clients: {},
  plans: {},
  payments: [],
  refunds: [],
  dues: [],
  staff: [],
  points: {},
  prices: [],
  reviews: {},
  months: [],
  pastMoney: [],
  pastPay: [],
});

/** The book with something newly read laid over it. Months that were not read again stay as they are. */
export function lay(book: Book, s: Slice): Book {
  const read = Object.keys(s.months),
    kept = <T extends { on: string }>(l: T[]) =>
      l.filter((x) => !read.includes(x.on.slice(0, 7)));
  const old = new Map(book.staff.map((p) => [p.id, p])),
    points = Object.fromEntries(
      Object.entries(book.points).filter(([k]) => !read.includes(k.slice(-7))),
    );
  for (const m of read)
    for (const [id, p] of Object.entries(s.months[m]!.points))
      points[`${id}|${m}`] = p;
  const now = s.today.slice(0, 7);
  const monthSummaries: Record<string, BoundedMonthSummary> = {
    ...(book.monthSummaries ?? {}),
  };
  for (const m of read) {
    if (s.months[m]!.summary) monthSummaries[m] = s.months[m]!.summary!;
    else delete monthSummaries[m];
  }
  return {
    ...book,
    today: s.today,
    first: s.year?.first ?? book.first,
    workspaces: s.open?.workspaces ?? book.workspaces,
    dues: s.open?.dues ?? book.dues,
    openSummary: s.open ? s.open.summary : book.openSummary,
    clients: { ...book.clients, ...s.clients },
    plans: { ...book.plans, ...s.plans },
    payments: [
      ...kept(book.payments),
      ...read.flatMap((m) => s.months[m]!.payments),
    ],
    refunds: [
      ...kept(book.refunds),
      ...read.flatMap((m) => s.months[m]!.refunds),
    ],
    staff: s.people.map((p) => {
      const pay = Object.fromEntries(
        Object.entries(old.get(p.id)?.pay ?? {}).filter(
          ([m]) => !read.includes(m),
        ),
      );
      for (const m of read) {
        const q = s.months[m]!.pay[p.id];
        if (q) pay[m] = q;
      }
      return { ...p, pay };
    }),
    points,
    prices: s.prices,
    reviews: s.months[now]?.reviews ?? book.reviews,
    months: [...new Set([...(book.months ?? []), ...read])].sort(),
    monthSummaries: Object.keys(monthSummaries).length
      ? monthSummaries
      : undefined,
    pastMoney: s.year?.money ?? book.pastMoney,
    pastPay: s.year?.pay ?? book.pastPay,
    rates: s.rates ?? book.rates,
  };
}
