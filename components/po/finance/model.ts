/**
 * The money of the platform owner's three pages, as the pages read it. No sums are kept: everything on screen is worked out here
 * from the same lines, so a number and the drawing beside it can't disagree.
 *
 * - A payment counts on the day it was recorded, a refund on the day it takes effect (`on`). The day the client paid is `paidOn`.
 * - Clients pay the workspace. The owner's part is fixed with each payment, and it is earned, never "received".
 * - Money in another currency has no EGP value until its own rate is there. Currencies are never added up.
 * - Totals are rounded once for each currency, as in the report behind them (po_reporting_aggregate).
 */
import type { Figure } from '../people/figure';

export type Cur = 'EGP' | 'USD' | 'SAR';
export type Why = 'new' | 'renewal' | 'next' | 'upgrade';
export type Workspace = {
  id: string;
  name: string;
  finish: number;
  /** What the owner gets from new subscriptions, in hundredths of a percent. Each payment has its own. */
  share: number;
};
export type Client = {
  id: string;
  name: string;
  ws: string;
  pack: string;
  since: string;
};
/** What the server needs to hear back to be sure it is still the same instalment. */
export type Ref = {
  ob: string;
  sub: string;
  raw: number;
  rev: number;
  tail: string | null;
};
type Part = {
  id: string;
  client: string;
  ws: string;
  why: Why;
  seq: number;
  of: number;
  minor: number;
  cur: Cur;
  /** The owner's part, in the currency of the payment. */
  share: number;
  pack?: string;
  /** The purchase it belongs to, when that has more than one part. */
  plan?: string;
  ref?: Ref;
};
export type Payment = Part & {
  /** EGP for one unit, times 10,000. Null until the day has a rate. */
  rate: number | null;
  /** The same in EGP before rounding. */
  egp?: number;
  mine?: number;
  /** The day it counts on. */
  on: string;
  /** The day the client paid, when that is another one. */
  paidOn?: string;
  /** The day whose rate it needs. Only while the rate is missing. */
  day?: string;
  /** The bank can still send that rate, so nobody types one yet. */
  bankMay?: boolean;
  /** The day the owner typed the rate, because the bank had none. */
  typed?: string;
  /** When it was due, if that was known. Taking it back brings this day back too. */
  due?: string | null;
  /** Entered here a moment ago. */
  fresh?: boolean;
  /** Recorded by mistake and taken back. The record stays. */
  undone?: string;
  /** The server would refuse to take this one back. */
  kept?: boolean;
};
/** Money that went back: a refund, or a payment of an earlier month that was taken back in this one. */
export type Refund = {
  id: string;
  pay: string;
  client: string;
  ws: string;
  minor: number;
  cur: Cur;
  rate: number | null;
  share: number;
  on: string;
  egp?: number;
  mine?: number;
  pack?: string;
  undo?: boolean;
  bankMay?: boolean;
  typed?: string;
  /** One refund can give back several payments. They carry the same one. */
  op?: string;
  /** Why it went back, in the owner's words. */
  said?: string;
  /** The smaller package they moved to with it. */
  moved?: string;
  /** The coach it was about, and the points it cost them, times 100. */
  coach?: string;
  points?: number;
  /** The purchase it belongs to. */
  sub?: string;
};
export type Due = Part & {
  /** Null while the plan has not started: its date counts from that day. */
  on: string | null;
  /** Can't be recorded: its plan has not started, or money was given back on it. */
  waits?: 'plan' | 'back';
};
export type Step = {
  seq: number;
  minor: number;
  due: string | null;
  paid: string | null;
};
export type Line = {
  id: string;
  kind: 'extra' | 'cut';
  minor: number;
  why: string;
  on: string;
};
export type Pay = {
  base: number | null;
  lines: Line[];
  paid: string | null;
  /** Everything together, as the server gives it. Without one it is added up here. */
  total?: number | null;
  /** The currency of this month, where it is not the one of today. */
  cur?: Cur;
  /** Which version of the base salary this is; the next one has to name it. */
  rev?: number;
  market?: string;
  /** The salary before this month, to be offered again. */
  last?: { month: string; minor: number; cur: Cur; market: string } | null;
  /** Points have a value in another currency than the salary. */
  clash?: Cur;
  /** A coach's points month, closing day and first month a new value may start; the server says them. Absent for sales. */
  pointsMonth?: string;
  closesOn?: string;
  valuesFrom?: string | null;
  /** That points month is still running: nothing can be marked as paid before it ends. */
  running?: boolean;
};
export type Staff = {
  id: string;
  name: string;
  role: 'coach' | 'sales';
  ws: string[];
  cur: Cur;
  joined: string;
  look: Figure;
  pay: Record<string, Pay>;
};
/** One reason points were given or taken, and how many times. `id` starts with `old:` for another month's. */
export type Group = { id: string; c: number; n: number };
/** What last month's points mean for one salary. All points are hundredths. */
export type Points = {
  month: string;
  net: number;
  /** The month's own points, without corrections that belong to older months. */
  own: number;
  older: { month: string; net: number; minor: number }[];
  value: { minor: number; cur: Cur } | null;
  /** Worth this much, final or not. */
  minor: number;
  /** Workspaces that have not closed the month. It only matters once the points have a value. */
  open: string[];
  groups: Group[];
  /** Monthly results are in. */
  results: boolean;
};
/** What one point is worth for one person, from a month on. */
export type Price = {
  person: string;
  from: string;
  minor: number;
  cur: Cur;
  rev?: number;
};
/** A value being typed. Nothing of it is kept until it is saved. */
export type PriceDraft = { cur: Cur; minor: number; who: string; from: string };
export type PastMoney = {
  month: string;
  ws: string;
  net: number;
  share: number;
  count: number;
};
export type PastPay = {
  person: string;
  month: string;
  minor: number | null;
  cur: Cur;
  paid: string | null;
};

export type BoundedDayRow = {
  ws: string;
  day: string;
  gross: number;
  back: number;
  net: number;
  share: number;
  count: number;
};

export type BoundedWaitingFxRow = {
  ws: string;
  cur: 'USD' | 'SAR';
  day: string;
  minor: number;
  share: number;
  bankMay: boolean;
  count: number;
};

export type BoundedMonthSummary = {
  totalLines: number;
  totals: Sum;
  byWorkspace: Record<string, Sum>;
  byDay: BoundedDayRow[];
  waitingFx: BoundedWaitingFxRow[];
};

export type BoundedLateSummary = {
  count: number;
  oldestId: string | null;
  byCurrency: { cur: Cur; share: number }[];
};

export type BoundedOpenSummary = {
  totalDues: number;
  lateByWorkspace: Record<string, BoundedLateSummary>;
  dueByDay: { ws: string; day: string; count: number }[];
};

export type Book = {
  today: string;
  /** Nothing happened before this month. */
  first: string;
  workspaces: Workspace[];
  clients: Record<string, Client>;
  plans: Record<string, Step[]>;
  payments: Payment[];
  refunds: Refund[];
  dues: Due[];
  /** Exact server-aggregated open dues summary when open dues exceed 1,000. */
  openSummary?: BoundedOpenSummary;
  staff: Staff[];
  /** By person and salary month. */
  points: Record<string, Points>;
  prices: Price[];
  /** Late check-ins still under review, in the month whose points are being paid. */
  reviews: Record<string, number>;
  /** The months whose lines are here. Without a list, all of them. */
  months?: string[];
  /** Exact server-aggregated totals for bounded large months (>2,000 lines). */
  monthSummaries?: Record<string, BoundedMonthSummary>;
  /** Totals of the months whose lines are not here. */
  pastMoney?: PastMoney[];
  pastPay?: PastPay[];
  /** The newest saved rate of each currency, EGP for one unit. */
  rates?: Partial<Record<Cur, number>>;
};
export const pointsKey = (person: string, salaryMonth: string) =>
  `${person}|${salaryMonth}`;
export const isHere = (book: Book, month: string) =>
  !book.months || book.months.includes(month);

/** What can be done about one purchase, as the server gives it. */
export type Offer = {
  id: string;
  name: string;
  days: number;
  price: number;
  /** What the client adds, and the owner's part of it. */
  add: number;
  share: number;
  /** The last day of the new plan, once it has started. */
  until: string | null;
};
export type Purchase = {
  cur: Cur;
  pack: string;
  /** How long that package is: two lengths can share one name. */ days: number;
  refund: {
    /** Can still be given back. */ left: number;
    /** Already given back. */ back: number;
    rev: number;
    /** Not paid yet: a refund of everything cancels it. */ owes: number;
    unpaid: number;
    /** Paid for renewals, which are purchases of their own. */ renewed: number;
    /** The plan has ended already, so nothing more can end. */ ended: boolean;
    /** Whose points it may cost. `own`: this client's coach. */
    coaches: { id: string; name: string; own: boolean }[];
  };
  upgrade: {
    rev: number;
    /** Everything not paid yet, renewals too: an upgrade waits for it. */ owes: number;
    /** Why there is nothing to choose. */
    why: 'closed' | 'owes' | 'frozen' | 'expired' | 'none' | null;
    /** What went back and lowers what counts: from the renewed term they are in, or from the first purchase. */ back: number;
    offers: Offer[];
  };
};

/* ------------------------------------------------------ the salary month */

/**
 * Where a salary month stands, by the calendar in Cairo: ready on its last day, final from the day after, and from the second day in
 * Priorities as long as somebody is not paid. Final is not paid: one is about the numbers, the other about the money.
 */
export type Stage = 'running' | 'review' | 'final';
export const stageOf = (month: string, today: string): Stage => {
  if (today.slice(0, 7) > month) return 'final';
  return today === `${month}-${lengthOf(month)}` ? 'review' : 'running';
};

/* ----------------------------------------------------------------- days */

const DAY = 86_400_000;
export const addDays = (iso: string, n: number) =>
  new Date(Date.parse(iso) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(b) - Date.parse(a)) / DAY);
export const monthOf = (iso: string) => iso.slice(0, 7);
export const shiftMonth = (m: string, by: number) => {
  const [y, n] = m.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, n - 1 + by, 1)).toISOString().slice(0, 7);
};
export const lengthOf = (m: string) =>
  new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 0)).getUTCDate();
/** The points month of one salary: the server's for a coach, the month before for everybody else. */
export const pointsMonthOf = (salaryMonth: string, s?: Pick<Staff, 'pay'>) =>
  s?.pay[salaryMonth]?.pointsMonth ?? shiftMonth(salaryMonth, -1);
/** The twelve months of the year view: up to and with this one. */
export const yearOf = (book: Pick<Book, 'today'>) =>
  Array.from({ length: 12 }, (_, i) => shiftMonth(monthOf(book.today), i - 11));

/* ---------------------------------------------------------------- money */

/** Half away from zero, like the database. */
export const round = (n: number) =>
  Math.sign(n) * Math.round(Math.abs(Number(n.toFixed(6))));
export const egpOf = (minor: number, rate: number | null) =>
  rate === null ? null : round((minor * rate) / 10_000);
export const shareOf = (minor: number, bp: number) =>
  Math.round((minor * bp) / 10_000);
export const RATE_ONE = 10_000;
type Priced = {
  minor: number;
  share: number;
  rate: number | null;
  egp?: number;
  mine?: number;
};
const allOf = (p: Priced) => p.egp ?? egpOf(p.minor, p.rate);
export const mineOf = (p: Priced) => p.mine ?? egpOf(p.share, p.rate);
/** The percentage every one of these was recorded at, or null when they are not all the same. */
export function rateOf(
  list: readonly { minor: number; share: number; cur: Cur }[],
): number | null {
  if (!list.length) return null;
  let low = -Infinity,
    high = Infinity;
  /* The part was rounded to a whole piaster, so each payment only says between which two percentages it can be. */
  for (const p of list) {
    low = Math.max(low, ((p.share - 0.51) / p.minor) * 100);
    high = Math.min(high, ((p.share + 0.51) / p.minor) * 100);
  }
  if (low > high) return null;
  for (let digits = 0; digits < 3; digits++) {
    const step = 10 ** digits,
      at = Math.ceil(low * step - 1e-9) / step;
    if (at <= high + 1e-9) return at;
  }
  return null;
}

/* ------------------------------------------------------------- reading */

export type Sum = {
  /** After refunds, EGP. */ net: number;
  gross: number;
  back: number;
  share: number;
  count: number;
};
/** One missing rate: a currency on a day, and every payment that waits for it. */
export type Waiting = {
  id: string;
  cur: Exclude<Cur, 'EGP'>;
  day: string;
  minor: number;
  share: number;
  pays: Payment[];
  /** Payments that were taken back in a later month. They need the rate of the day they were taken back. */
  undone: Refund[];
  /** The bank can still send it. */
  bankMay: boolean;
};
/** Last month's points on their way into one salary. */
export type PointsPart = {
  month: string;
  net: number;
  /** Money for one point, when it has a value. */ price: number | null;
  cur: Cur | null;
  /** Workspaces that have not closed the month yet. */ open: string[];
  /** In the salary now. */ minor: number;
  /** What will come once it is closed. */ later: number;
  groups: Group[];
  results: boolean;
};
export type SalaryRow = {
  staff: Staff;
  pay: Pay;
  extra: number;
  cut: number;
  part: PointsPart | null;
  net: number | null;
};
export type View = Sum & {
  month: string;
  running: boolean;
  ws: string | null;
  pays: Payment[];
  refunds: Refund[];
  byWs: (Sum & { ws: Workspace; waiting: Waiting[] })[];
  waiting: Waiting[];
  /** Exact server-aggregated daily totals when the month is in bounded mode (>2,000 lines). */
  boundedDays?: BoundedDayRow[];
  /** Exact global/per-workspace late dues summary (server-aggregated when open dues > 1,000). */
  lateSummary?: BoundedLateSummary;
  dues: Due[];
  salaries: {
    rows: SalaryRow[];
    total: number;
    paid: number;
    unpaid: number;
    unset: number;
    /** Paid in another currency: shown, never added. */ apart: {
      cur: Cur;
      minor: number;
    }[];
  };
  /** The share minus the salaries. Not profit: nothing else LIFTER spends is recorded. */ left: number;
};
export const lineSum = (p: Pay, kind: Line['kind']) =>
  p.lines.reduce((n, l) => n + (l.kind === kind ? l.minor : 0), 0);
export const priceIn = (
  prices: readonly Price[],
  person: string,
  month: string,
): Price | null =>
  prices
    .filter((p) => p.person === person && p.from <= month)
    .sort((a, b) => b.from.localeCompare(a.from))[0] ?? null;
/** Half away from zero, in whole minor units. */
export const times = (points: number, minor: number) => {
  const n = Math.abs(points) * minor;
  return Math.sign(points) * Math.floor((n + 50) / 100);
};

/** Everybody a new value touches. Somebody already paid keeps this month as it was: theirs starts with the next points. */
export function rowsFor(
  book: Book,
  d: PriceDraft,
  salaryMonth: string,
): Price[] {
  return book.staff
    .filter(
      (s) =>
        s.cur === d.cur && (d.who === 'all' ? s.ws.length > 0 : s.id === d.who),
    )
    .map((s) => {
      const free = firstFree(s, salaryMonth);
      return {
        person: s.id,
        from: free && d.from < free ? free : d.from,
        minor: d.minor,
        cur: d.cur,
      };
    });
}
/** The first points month still open to a new value, where something holds it back. */
function firstFree(s: Staff, salaryMonth: string): string | null {
  const pay = s.pay[salaryMonth],
    next = shiftMonth(pointsMonthOf(salaryMonth, s), 1),
    paid = pay?.paid ? next : null;
  return (
    [paid, pay?.valuesFrom ?? null]
      .filter((m) => m !== null)
      .sort()
      .at(-1) ?? null
  );
}
export function pointsPart(
  book: Book,
  s: Staff,
  salaryMonth: string,
  trial?: PriceDraft | null,
): PointsPart | null {
  const p = book.points[pointsKey(s.id, salaryMonth)];
  if (!p) return null;
  let { value, minor, open } = p;
  if (
    trial &&
    !s.pay[salaryMonth]?.paid &&
    trial.from <= p.month &&
    rowsFor(book, trial, salaryMonth).some(
      (r) => r.person === s.id && r.from <= p.month,
    )
  ) {
    value = trial.minor > 0 ? { minor: trial.minor, cur: trial.cur } : null;
    minor = Math.max(
      0,
      times(p.own, trial.minor) + p.older.reduce((n, o) => n + o.minor, 0),
    );
  }
  if (s.pay[salaryMonth]?.paid || (!value && !minor)) open = [];
  return {
    month: p.month,
    net: p.net,
    price: value?.minor ?? null,
    cur: value?.cur ?? null,
    open,
    minor: open.length ? 0 : minor,
    later: open.length ? minor : 0,
    groups: p.groups,
    results: p.results,
  };
}

/** Lines of one month, found once and kept for as long as the book is the same one. */
const byMonth = new WeakMap<object, Map<string, { on: string }[]>>();
function linesOf<T extends { on: string }>(list: T[], month: string): T[] {
  let m = byMonth.get(list);
  if (!m) {
    m = new Map();
    for (const x of list) {
      const k = monthOf(x.on),
        l = m.get(k);
      if (l) l.push(x);
      else m.set(k, [x]);
    }
    byMonth.set(list, m);
  }
  return (m.get(month) ?? []) as T[];
}

/** Money and its owner's part, rounded once for each currency. */
function sumOf(ps: Payment[], rs: Refund[]): Sum {
  const by = new Map<Cur, { gross: number; back: number; share: number }>();
  let count = 0;
  const at = (c: Cur) => {
    let q = by.get(c);
    if (!q) by.set(c, (q = { gross: 0, back: 0, share: 0 }));
    return q;
  };
  for (const p of ps) {
    const e = allOf(p);
    if (e === null) continue;
    const q = at(p.cur);
    q.gross += e;
    q.share += mineOf(p)!;
    count += 1;
  }
  for (const x of rs) {
    const e = allOf(x);
    if (e === null) continue;
    const q = at(x.cur);
    q.back += e;
    q.share -= mineOf(x)!;
  }
  const out: Sum = { net: 0, gross: 0, back: 0, share: 0, count };
  for (const q of by.values()) {
    out.gross += round(q.gross);
    out.back += round(q.back);
    out.net += round(q.gross - q.back);
    out.share += round(q.share);
  }
  return out;
}

/** What waits for a rate, once for each currency: every day has its own bank rate, but the owner reads one amount. */
export const owedIn = (
  list: readonly Waiting[],
): { cur: Cur; share: number }[] => {
  const m = new Map<Cur, number>();
  for (const w of list) m.set(w.cur, (m.get(w.cur) ?? 0) + w.share);
  return [...m].map(([cur, share]) => ({ cur, share }));
};

/** One month. `until` cuts it at the same day, so a running month is compared with what the last one had reached. */
export function read(
  book: Book,
  month: string,
  ws: string | null = null,
  until?: string,
  trial?: PriceDraft | null,
): View {
  const now = monthOf(book.today),
    last = until ?? (month === now ? book.today : `${month}-31`),
    mine = (x: { on: string; ws: string }) =>
      x.on <= last && (!ws || x.ws === ws);
  const pays = linesOf(book.payments, month).filter(
      (p) => mine(p) && !p.undone,
    ),
    refunds = linesOf(book.refunds, month).filter(mine);
  const wait = (ps: Payment[], rs: Refund[]): Waiting[] => {
    const by = new Map<string, Waiting>();
    const at = (cur: Waiting['cur'], day: string) => {
      const id = `${cur}-${day}`;
      let w = by.get(id);
      if (!w)
        by.set(
          id,
          (w = {
            id,
            cur,
            day,
            minor: 0,
            share: 0,
            pays: [],
            undone: [],
            bankMay: false,
          }),
        );
      return w;
    };
    for (const p of ps) {
      if (p.rate !== null || p.cur === 'EGP') continue;
      const w = at(p.cur, p.day ?? p.on);
      w.minor += p.minor;
      w.share += p.share;
      w.pays.push(p);
      if (p.bankMay) w.bankMay = true;
    }
    /* A refund takes the rate of the payment it gives back. Only what was undone has a day of its own. */
    for (const r of rs) {
      if (!r.undo || r.rate !== null || r.cur === 'EGP') continue;
      const w = at(r.cur, r.on);
      w.minor -= r.minor;
      w.share -= r.share;
      w.undone.push(r);
      if (r.bankMay) w.bankMay = true;
    }
    return [...by.values()].sort((x, y) => x.id.localeCompare(y.id));
  };
  const rows: SalaryRow[] = ws
    ? []
    : book.staff
        .filter((s) => s.pay[month])
        .map((who) => {
          const pay = who.pay[month]!,
            staff =
              pay.cur && pay.cur !== who.cur ? { ...who, cur: pay.cur } : who,
            part = pointsPart(book, who, month, trial),
            extra = lineSum(pay, 'extra'),
            cut = lineSum(pay, 'cut');
          /* The server's own total, plus the difference a value that is only being tried would make. */
          const net =
            pay.base === null
              ? null
              : pay.total === undefined || pay.total === null
                ? pay.base + (part?.minor ?? 0) + extra - cut
                : trial
                  ? pay.total +
                    (part?.minor ?? 0) -
                    (pointsPart(book, who, month)?.minor ?? 0)
                  : pay.total;
          return { staff, pay, extra, cut, part, net };
        });
  const egp = rows.filter((x) => x.staff.cur === 'EGP' && x.net !== null),
    total = egp.reduce((n, x) => n + x.net!, 0);
  const apart = (['USD', 'SAR'] as const).flatMap((cur) => {
    const m = rows
      .filter((x) => x.staff.cur === cur)
      .reduce((n, x) => n + (x.net ?? 0), 0);
    return m ? [{ cur, minor: m }] : [];
  });
  const bounded = book.monthSummaries?.[month];
  const zeroSum = (): Sum => ({
    net: 0,
    gross: 0,
    back: 0,
    share: 0,
    count: 0,
  });
  const sumBoundedDays = (
    rows: readonly BoundedDayRow[],
    wsFilter: string | null,
  ): Sum => {
    const out = zeroSum();
    for (const d of rows) {
      if (d.day > last) continue;
      if (wsFilter && d.ws !== wsFilter) continue;
      out.gross += d.gross;
      out.back += d.back;
      out.net += d.net;
      out.share += d.share;
      out.count += d.count;
    }
    return out;
  };
  const waitingFromBounded = (wsFilter: string | null): Waiting[] => {
    if (!bounded) return [];
    const by = new Map<string, Waiting>();
    for (const row of bounded.waitingFx) {
      if (row.day > last) continue;
      if (wsFilter && row.ws !== wsFilter) continue;
      const id = `${row.cur}-${row.day}`;
      let w = by.get(id);
      if (!w) {
        w = {
          id,
          cur: row.cur,
          day: row.day,
          minor: 0,
          share: 0,
          pays: [],
          undone: [],
          bankMay: false,
        };
        by.set(id, w);
      }
      w.minor += row.minor;
      w.share += row.share;
      if (row.bankMay) w.bankMay = true;
    }
    return [...by.values()].sort((x, y) => x.id.localeCompare(y.id));
  };
  const s = bounded
    ? until
      ? sumBoundedDays(bounded.byDay, ws)
      : ws
        ? (bounded.byWorkspace[ws] ?? zeroSum())
        : bounded.totals
    : sumOf(pays, refunds);
  const of = new Map<string, { ps: Payment[]; rs: Refund[] }>();
  const at = (id: string) => {
    let q = of.get(id);
    if (!q) of.set(id, (q = { ps: [], rs: [] }));
    return q;
  };
  for (const p of pays) at(p.ws).ps.push(p);
  for (const x of refunds) at(x.ws).rs.push(x);
  const filteredDues = book.dues
    .filter((d) => !ws || d.ws === ws)
    .sort(
      (a, b) =>
        (a.on ?? '9').localeCompare(b.on ?? '9') || a.id.localeCompare(b.id),
    );
  const lateSummary: BoundedLateSummary = (() => {
    if (book.openSummary) {
      if (ws) {
        return (
          book.openSummary.lateByWorkspace[ws] ?? {
            count: 0,
            oldestId: null,
            byCurrency: [],
          }
        );
      }
      let count = 0;
      let oldestId: string | null = null;
      const byCur = new Map<Cur, number>();
      for (const entry of Object.values(book.openSummary.lateByWorkspace)) {
        count += entry.count;
        if (!oldestId && entry.oldestId) oldestId = entry.oldestId;
        for (const c of entry.byCurrency) {
          byCur.set(c.cur, (byCur.get(c.cur) ?? 0) + c.share);
        }
      }
      const byCurrency = [...byCur.entries()]
        .map(([cur, share]) => ({ cur, share }))
        .sort((a, b) =>
          a.cur === 'EGP'
            ? -1
            : b.cur === 'EGP'
              ? 1
              : a.cur.localeCompare(b.cur),
        );
      return { count, oldestId, byCurrency };
    }
    const lateDues = filteredDues.filter((d) => d.on && d.on < book.today);
    const byCur = new Map<Cur, number>();
    for (const d of lateDues)
      byCur.set(d.cur, (byCur.get(d.cur) ?? 0) + d.share);
    const byCurrency = [...byCur.entries()]
      .map(([cur, share]) => ({ cur, share }))
      .sort((a, b) =>
        a.cur === 'EGP' ? -1 : b.cur === 'EGP' ? 1 : a.cur.localeCompare(b.cur),
      );
    return {
      count: lateDues.length,
      oldestId: lateDues[0] ? lateDues[0].id.replace(/^d-/, '') : null,
      byCurrency,
    };
  })();
  return {
    ...s,
    month,
    running: month === now,
    ws,
    pays,
    refunds,
    waiting: bounded ? waitingFromBounded(ws) : wait(pays, refunds),
    boundedDays: bounded
      ? bounded.byDay.filter((d) => d.day <= last && (!ws || d.ws === ws))
      : undefined,
    lateSummary,
    byWs: book.workspaces
      .filter((w) => !ws || w.id === ws)
      .map((w) => {
        const q = of.get(w.id) ?? { ps: [], rs: [] };
        const wsSum = bounded
          ? until
            ? sumBoundedDays(bounded.byDay, w.id)
            : (bounded.byWorkspace[w.id] ?? zeroSum())
          : sumOf(q.ps, q.rs);
        return {
          ws: w,
          waiting: bounded ? waitingFromBounded(w.id) : wait(q.ps, q.rs),
          ...wsSum,
        };
      })
      .sort((a, b) => b.net - a.net),
    dues: filteredDues,
    salaries: {
      rows,
      total,
      paid: egp.filter((x) => x.pay.paid).reduce((n, x) => n + x.net!, 0),
      unpaid: rows.filter((x) => x.net !== null && !x.pay.paid).length,
      unset: rows.filter((x) => x.net === null).length,
      apart,
    },
    left: s.share - total,
  };
}
/** The month before, up to the same day while this month is still running. */
export function before(book: Book, month: string, ws: string | null) {
  const m = shiftMonth(month, -1);
  if (m < book.first || !isHere(book, m)) return null;
  const v = read(
    book,
    m,
    ws,
    month === monthOf(book.today) ? `${m}-${book.today.slice(8)}` : undefined,
  );
  return v.count > 0 || v.pays.length > 0 ? v : null;
}
/** One salary in one month, whether its lines are here or only what it came to. */
export function salaryIn(
  book: Book,
  id: string,
  month: string,
): { net: number | null; cur: Cur; paid: string | null } | null {
  if (isHere(book, month)) {
    const s = book.staff.find((q) => q.id === id),
      r = s?.pay[month]
        ? read({ ...book, staff: [s] }, month).salaries.rows[0]
        : null;
    return r ? { net: r.net, cur: r.staff.cur, paid: r.pay.paid } : null;
  }
  const p = book.pastPay?.find((q) => q.person === id && q.month === month);
  return p ? { net: p.minor, cur: p.cur, paid: p.paid } : null;
}
/** The year, month by month. */
export function history(book: Book, ws: string | null) {
  return yearOf(book).map((month) => {
    if (isHere(book, month)) {
      const v = read(book, month, ws);
      return {
        month,
        net: v.net,
        share: v.share,
        salaries: v.salaries.total,
        left: v.left,
        count: v.count,
      };
    }
    const money =
        book.pastMoney?.filter(
          (q) => q.month === month && (!ws || q.ws === ws),
        ) ?? [],
      sum = (k: 'net' | 'share' | 'count') =>
        money.reduce((n, q) => n + q[k], 0),
      share = sum('share');
    const salaries = ws
      ? 0
      : (book.pastPay ?? []).reduce(
          (n, q) =>
            n + (q.month === month && q.cur === 'EGP' ? (q.minor ?? 0) : 0),
          0,
        );
    return {
      month,
      net: sum('net'),
      share,
      salaries,
      left: share - salaries,
      count: sum('count'),
    };
  });
}

/* ---------------------------------------------------------------- days */

export type Day = {
  on: string;
  share: number;
  pays: Payment[];
  /** Expected on this day and not recorded. */ dues: Due[];
  /** All of the month's share by the end of this day. */ sum: number;
};
/** The share, day by day. Refunds are taken off on the day they were made, so the last sum is the month's share. */
export function daysOf(v: View): Day[] {
  const by = new Map<string, { share: number; pays: Payment[]; dues: Due[] }>(),
    at = (on: string) => {
      let q = by.get(on);
      if (!q) by.set(on, (q = { share: 0, pays: [], dues: [] }));
      return q;
    };
  for (const p of v.pays) {
    const q = at(p.on);
    q.pays.push(p);
    if (!v.boundedDays) q.share += mineOf(p) ?? 0;
  }
  if (!v.boundedDays) {
    for (const x of v.refunds) at(x.on).share -= mineOf(x) ?? 0;
  } else {
    for (const d of v.boundedDays) at(d.day).share += d.share;
  }
  for (const d of v.dues) if (d.on) at(d.on).dues.push(d);
  let sum = 0;
  return Array.from({ length: lengthOf(v.month) }, (_, i) => {
    const on = `${v.month}-${String(i + 1).padStart(2, '0')}`,
      q = by.get(on);
    sum += q?.share ?? 0;
    return {
      on,
      share: round(q?.share ?? 0),
      pays: q?.pays ?? [],
      dues: q?.dues ?? [],
      sum: round(sum),
    };
  });
}
/** Everybody paid in pounds, in the order they are covered: those already paid, then the rest as they stand in the team. */
export const inOrder = (v: View) =>
  v.salaries.rows
    .map((x, i) => ({ x, i }))
    .filter(({ x }) => x.staff.cur === 'EGP' && x.net !== null)
    .sort(
      (a, b) =>
        Number(!a.x.pay.paid) - Number(!b.x.pay.paid) ||
        (a.x.pay.paid ?? '').localeCompare(b.x.pay.paid ?? '') ||
        a.i - b.i,
    )
    .map(({ x }) => x);
