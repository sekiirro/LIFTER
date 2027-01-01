/**
 * What the Performance view of Team knows and how it counts. One workspace, one Cairo month, and the five months before it.
 * Every figure opens down to the check-ins, plans and entries behind it. The rules are the database's (spec 027,
 * po_performance_read); nothing here is a score.
 */
import type { DisputeWhy, PointKind, Settled } from './people';

export const HOUR = 3_600_000,
  DAY = 24 * HOUR;

/** The platform owner's answer to a follow-up a coach recorded. */
export type Answer = 'none' | 'waiting' | 'confirmed' | 'rejected';
export type CheckIn = {
  id: string;
  clientId: string;
  client: string;
  /** Responsible when the 24 hours ended. Null: nobody was. */
  coach: string | null;
  planned: number;
  sent: number | null;
  done: { at: number; by: string } | null;
  answer: Answer;
  reason?: string;
  /** The month the half point taken for it counts in. Nothing: it cost nothing. */
  cost?: string;
  dispute?: {
    id: string;
    why: DisputeWhy;
    at: number;
    state: 'open' | Settled;
    more?: string;
  };
};
/** in: followed up inside 24 hours. late: after them, or not accepted. open: they are over and nobody did. on: still inside them. unsent: the client never sent it. */
export type State = 'in' | 'late' | 'open' | 'on' | 'unsent';
export const STATES: readonly State[] = ['open', 'late', 'in', 'on', 'unsent'];
export const dueOf = (c: CheckIn) => (c.sent === null ? null : c.sent + DAY);
export function stateOf(c: CheckIn, now: number): State {
  const due = dueOf(c);
  if (due === null) return 'unsent';
  if (c.done)
    return c.done.at <= due && c.answer !== 'rejected' ? 'in' : 'late';
  return now > due ? 'open' : 'on';
}
/** The platform owner gave the deduction back, so it was not the coach's. It stays on the list and leaves the percentage. */
const givenBack = (c: CheckIn) => c.dispute?.state === 'valid';

export type Why =
  | 'client_caused_delay'
  | 'system_issue'
  | 'wrong_trainer'
  | 'duplicate'
  | 'po_exception';
export const WHYS: readonly Why[] = [
  'client_caused_delay',
  'system_issue',
  'wrong_trainer',
  'duplicate',
  'po_exception',
];
export type Strike = {
  id: string;
  coach: string;
  at: number;
  void: boolean;
  log: {
    did: 'void' | 'reinstate' | 'reattribute';
    why: Why;
    at: number;
    to?: string;
  }[];
};
export type Revision = {
  n: number;
  good: number;
  bad: number;
  plus: number;
  minus: number;
  at: number;
};
export type Results = { transformation: Revision[]; feedback: Revision[] };
/** What one result is worth, in hundredths, when nothing was written yet. */
export type Worth = { change: number; good: number; bad: number };
export const USUAL: Worth = { change: 100, good: 100, bad: -100 };
export type Funnel = {
  id: string;
  links: number;
  registered: number;
  approved: number;
  paid: number;
  /** Hundredths of a point, signed. */
  earned: number;
  refunds: number;
  taken: number;
  given: number;
};
export type Refund = {
  id: string;
  purchase: string;
  clientId: string;
  client: string;
  at: number;
};
export type Closed = { at: number; by: string | null };
/** One coach in one month. `back`: late or open ones whose deduction was given back. Reply time in minutes. */
export type MonthMark = {
  in: number;
  late: number;
  open: number;
  back: number;
  replies: number;
  middle: number | null;
  average: number | null;
};
export type Part = { kind: PointKind; n: number; c: number };

export type HeldCoverRow = {
  id: string;
  assignmentId: string;
  performer: string;
  covered: string;
  month: string;
  reason: string | null;
  at: number;
};
export type CoveragePairRow = {
  performer: string;
  covered: string;
  earned: number;
  held: number;
  confirmed: number;
  revoked: number;
};

export type Book = {
  now: number;
  ws: string;
  month: string;
  thisMonth: string;
  /** Coaches' points are in the same month's salary and close by themselves as it ends. */
  coachSame?: boolean;
  coachClosesOn?: string;
  /** Every workspace: its first month, and how many check-ins of this month have no follow-up there. */
  spaces: Record<string, { first: string; open: number }>;
  checkins: CheckIn[];
  /** The months the trend covers, oldest first. */
  months: string[];
  /** `${coach}|${month}`; nobody is ''. */
  trend: Record<string, MonthMark>;
  strikes: Strike[];
  results: Record<string, Results>;
  worth: Record<string, Worth>;
  /** `${person}|${month}` in hundredths, as they count. */
  points: Record<string, number>;
  parts: Record<string, Part[]>;
  funnel: Funnel[];
  /** By month. */
  closed: Record<string, Closed>;
  refunds: Refund[];
  heldCovers?: HeldCoverRow[];
  coveragePairs?: CoveragePairRow[];
};

/* ------------------------------------------------------------ the calendar */
const FIELDS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const cairo = new Map<number, string>();
/** The Cairo day, 'YYYY-MM-DD'. Kept per hour, because one page asks for thousands. */
export function cairoDay(t: number): string {
  const h = Math.floor(t / HOUR);
  let day = cairo.get(h);
  if (!day) {
    day = FIELDS.format(h * HOUR);
    cairo.set(h, day);
  }
  return day;
}
export const monthAt = (t: number) => cairoDay(t).slice(0, 7);
export const dayAt = (t: number) => Number(cairoDay(t).slice(8));
export const daysIn = (m: string) => {
  const [y, n] = m.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, n, 0)).getUTCDate();
};
export const shift = (m: string, by: number) => {
  const [y, n] = m.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, n - 1 + by, 1)).toISOString().slice(0, 7);
};
/** The day a check-in stands on: the end of its 24 hours, or the day it was planned when it never came. */
export const placeOf = (c: CheckIn) => dueOf(c) ?? c.planned;

export type Phase = 'running' | 'ended' | 'closed';
export const phaseOf = (b: Book, m = b.month): Phase =>
  b.closed[m] ? 'closed' : m >= b.thisMonth ? 'running' : 'ended';
/** A month nobody closes closes itself on the first, two months later. */
export const closesItself = (m: string) => `${shift(m, 2)}-01`;
/** Where a deduction made now counts, when its own month is closed: the running month, never an earlier one that is still open (FR-014). */
export const openMonth = (b: Book, m: string) => {
  if (!b.closed[m]) return m;
  const next = shift(m, 1);
  let x = next > b.thisMonth ? next : b.thisMonth;
  while (b.closed[x]) x = shift(x, 1);
  return x;
};

/* --------------------------------------------------------------- one coach */
export type Counts = Record<State, number> & {
  /** Their 24 hours are over. */
  due: number;
  /** Those of them that count for or against the coach. */
  fair: number;
  behind: number;
};
export function countOf(list: readonly CheckIn[], now: number): Counts {
  const n = { in: 0, late: 0, open: 0, on: 0, unsent: 0 };
  let back = 0;
  for (const c of list) {
    const s = stateOf(c, now);
    n[s]++;
    if ((s === 'late' || s === 'open') && givenBack(c)) back++;
  }
  const due = n.in + n.late + n.open;
  return { ...n, due, fair: due - back, behind: n.late + n.open };
}
/** Fewer than this many say little about anybody, so they are shown and never ranked or compared. */
export const ENOUGH = 5;
/** In time, out of those that count. Null when there is nothing to divide by. */
export const rateOf = (n: { in: number; fair: number }) =>
  n.fair > 0 ? n.in / n.fair : null;
export const fairOf = (m: MonthMark) => m.in + m.late + m.open - m.back;
export const rateIn = (m: MonthMark | undefined) =>
  m ? rateOf({ in: m.in, fair: fairOf(m) }) : null;

/** From the client's answer to the follow-up, in milliseconds, for every follow-up that stands. */
export const repliesOf = (list: readonly CheckIn[]) =>
  list
    .filter((c) => c.sent !== null && c.done && c.answer !== 'rejected')
    .map((c) => Math.max(0, c.done!.at - c.sent!))
    .sort((a, b) => a - b);
export const middle = (l: readonly number[]) =>
  l.length ? (l[(l.length - 1) >> 1]! + l[l.length >> 1]!) / 2 : null;
export const average = (l: readonly number[]) =>
  l.length ? l.reduce((n, x) => n + x, 0) / l.length : null;

/** One column of a chart: a day, a stretch of the reply time, or a month. */
export type Mark = {
  in: number;
  late: number;
  open: number;
  on: number;
  n: number;
};
const none = (): Mark => ({ in: 0, late: 0, open: 0, on: 0, n: 0 });
export function daysOf(
  list: readonly CheckIn[],
  m: string,
  now: number,
): Mark[] {
  const days = Array.from({ length: daysIn(m) }, none);
  for (const c of list) {
    const s = stateOf(c, now);
    if (s === 'unsent') continue;
    const d = days[dayAt(placeOf(c)) - 1]!;
    d[s]++;
    d.n++;
  }
  return days;
}
/** The reply time in steps of two hours up to the 24, then by day. The last step has no follow-up yet. */
export const STEPS = 16;
export const stepOf = (c: CheckIn, now: number): number | null => {
  if (c.sent === null) return null;
  /* A follow-up the owner did not agree with is no answer, here as everywhere else. */
  if (!c.done || c.answer === 'rejected')
    return now > c.sent + DAY ? STEPS - 1 : null;
  const h = (c.done.at - c.sent) / HOUR;
  return h <= 24
    ? Math.min(11, Math.max(0, Math.floor(h / 2)))
    : h <= 48
      ? 12
      : h <= 72
        ? 13
        : 14;
};
export function replyMarks(list: readonly CheckIn[], now: number): Mark[] {
  const steps = Array.from({ length: STEPS }, none);
  for (const c of list) {
    const i = stepOf(c, now),
      s = stateOf(c, now);
    if (i === null || s === 'unsent') continue;
    steps[i]![s]++;
    steps[i]!.n++;
  }
  return steps;
}
export const monthMarks = (b: Book, coach: string): Mark[] =>
  b.months.map((m) => {
    const x = b.trend[`${coach}|${m}`];
    return x
      ? {
          in: x.in,
          late: x.late,
          open: x.open,
          on: 0,
          n: x.in + x.late + x.open,
        }
      : none();
  });

/** One column far above all the others would press every other lane flat. It is cut instead, visibly, with its number over it. */
export function scaleOf(marks: readonly Mark[]): { max: number; cut: boolean } {
  const n = marks
      .map((d) => d.n)
      .filter(Boolean)
      .sort((a, b) => a - b),
    top = n[n.length - 1] ?? 0,
    usual = n[Math.floor((n.length - 1) * 0.9)] ?? 0,
    base = Math.max(8, Math.ceil(usual * 1.4)) * 1.5;
  return top > base
    ? { max: Math.max(8, ...n.filter((x) => x <= base)), cut: true }
    : { max: Math.max(6, top), cut: false };
}
export const here = (b: Book) =>
  b.checkins.filter((c) => monthAt(placeOf(c)) === b.month);

export const LOST = 90 * DAY;
export const strikesOf = (b: Book, coach: string) =>
  b.strikes.filter((s) => s.coach === coach).sort((x, y) => y.at - x.at);
export const counted = (l: readonly Strike[]) =>
  l.filter((s) => !s.void).length;
export const markOf = (n: number) => (n >= 9 ? 9 : n >= 6 ? 6 : n >= 3 ? 3 : 0);

export const last = (l: readonly Revision[]) => l[l.length - 1];
/** Hundredths of a point. */
export const worthOf = (r: Revision | undefined) =>
  r ? r.good * r.plus + r.bad * r.minus : 0;
const BLANK: Results = { transformation: [], feedback: [] };
export const resultsOf = (b: Book, coach: string): Results =>
  b.results[coach] ?? BLANK;
/** Net points of a month in this workspace as they count. Hundredths. */
export const pointsOf = (b: Book, person: string, m = b.month) =>
  b.points[`${person}|${m}`] ?? 0;

/* --------------------------------------------------------- waiting for you */
export const waitingOf = (b: Book, m?: string) => ({
  follow: b.checkins.filter(
    (c) =>
      c.answer === 'waiting' && c.done && (!m || monthAt(placeOf(c)) === m),
  ),
  disputes: b.checkins.filter(
    (c) => c.dispute?.state === 'open' && (!m || monthAt(placeOf(c)) === m),
  ),
  refunds: m ? [] : b.refunds,
});

/* --------------------------------------------------------- where the page is */
export type Tab = 'checkins' | 'results' | 'plans' | 'points';
export const TABS: readonly Tab[] = ['checkins', 'results', 'plans', 'points'];
/** What the marks stand on: the days of the month, the time a reply took, or the last six months. */
export type Lens = 'days' | 'reply' | 'months';
export const LENSES: readonly Lens[] = ['days', 'reply', 'months'];
/** `work`: clients that wait first. The others are chosen by hand and never kept. */
export type Sort =
  'work' | 'rate' | 'reply' | 'clients' | 'plans' | 'points' | 'name';
export const SORTS: readonly Sort[] = [
  'work',
  'rate',
  'reply',
  'clients',
  'plans',
  'points',
  'name',
];
export type Spot = {
  ws: string;
  month: string;
  role: 'coach' | 'sales';
  lens: Lens;
  sort: Sort;
  /** Only coaches with check-ins that wait. */
  waiting: boolean;
  who: string | null;
  /** Beside them: another coach, or `before` for their own month before. */
  vs: string | null;
  tab: Tab;
  /** A day, or a step of the reply time, that was chosen on the chart. */
  day: number | null;
  step: number | null;
  only: State | null;
  sheet: 'you' | 'close' | null;
};
export const START: Spot = {
  ws: '',
  month: '',
  role: 'coach',
  lens: 'days',
  sort: 'work',
  waiting: false,
  who: null,
  vs: null,
  tab: 'checkins',
  day: null,
  step: null,
  only: null,
  sheet: null,
};
export const isMonth = (x: unknown): x is string =>
  typeof x === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(x);

type Query = { get(k: string): string | null };
const among = <T extends string>(
  l: readonly T[],
  x: string | null,
  or: T,
): T => (l.includes(x as T) ? (x as T) : or);
const small = (x: string | null, from: number, to: number) => {
  const n = x === null || !/^\d{1,2}$/.test(x) ? NaN : Number(x);
  return n >= from && n <= to ? n : null;
};
/** Null: this address is Team's other view. */
export function spotFrom(q: Query): Spot | null {
  if (q.get('view') !== 'performance') return null;
  const month = q.get('month'),
    sheet = q.get('sheet'),
    only = q.get('only'),
    who = q.get('who');
  return {
    ws: q.get('workspace') ?? '',
    month: isMonth(month) ? month : '',
    role: q.get('role') === 'sales' ? 'sales' : 'coach',
    lens: among(LENSES, q.get('lens'), 'days'),
    sort: among(SORTS, q.get('sort'), 'work'),
    waiting: q.get('waiting') === '1',
    who,
    vs: who ? q.get('vs') : null,
    tab: among(TABS, q.get('show'), 'checkins'),
    day: small(q.get('day'), 1, 31),
    step: small(q.get('step'), 0, STEPS - 1),
    only: STATES.includes(only as State) ? (only as State) : null,
    sheet: sheet === 'you' || sheet === 'close' ? sheet : null,
  };
}
export function hrefFor(s: Partial<Spot>): string {
  const q = new URLSearchParams({ view: 'performance' });
  if (s.ws) q.set('workspace', s.ws);
  if (s.month) q.set('month', s.month);
  if (s.role === 'sales') q.set('role', 'sales');
  if (s.lens && s.lens !== 'days') q.set('lens', s.lens);
  if (s.sort && s.sort !== 'work') q.set('sort', s.sort);
  if (s.waiting) q.set('waiting', '1');
  if (s.who) {
    q.set('who', s.who);
    q.set('show', s.tab ?? 'checkins');
    if (s.vs) q.set('vs', s.vs);
    if (s.day) q.set('day', String(s.day));
    if (s.step !== null && s.step !== undefined) q.set('step', String(s.step));
    if (s.only) q.set('only', s.only);
  }
  if (s.sheet) q.set('sheet', s.sheet);
  return `/team?${q}`;
}

/** The addresses the five pages before this one had, and what each of them opens now. */
export function fromOld(path: string, q: Query): string | null {
  const hit = /^\/workforce(?:\/([\w-]+))?\/?$/.exec(path);
  if (!hit) return null;
  const at = hit[1],
    to: Partial<Spot> = {},
    ws = q.get('workspace'),
    m = q.get('month'),
    who = q.get('trainer'),
    until = q.get('to');
  if (ws) to.ws = ws;
  if (isMonth(m)) to.month = m;
  if (who) to.who = who;
  if (at === 'quality') to.tab = 'results';
  if (at === 'strikes') to.tab = 'plans';
  if (at === 'finalize') to.sheet = 'close';
  if (at === 'check-ins') {
    /* Salaries sends the days around the month whose follow-ups wait; the last day is in that month. */
    if (!to.month && until && /^\d{4}-\d{2}-\d{2}$/.test(until))
      to.month = until.slice(0, 7);
    if (!who) to.sheet = 'you';
  }
  return hrefFor(to);
}

/* ------------------------------------------------------- from the database */
type Raw = Record<string, unknown>;
const at = (x: unknown) => Date.parse(x as string);
const c100 = (x: unknown) => Math.round(Number(x) * 100);
/** The answer of po_performance_read. Null when it is not one. */
export function readBook(raw: unknown): Book | null {
  const r = raw as Raw | null;
  if (r?.status !== 'ok' || !Array.isArray(r.checkins)) return null;
  const results: Record<string, Results> = {},
    worth: Record<string, Worth> = {},
    parts: Record<string, Part[]> = {};
  for (const x of r.weights as Raw[]) {
    const w = (worth[x.coach as string] ??= { ...USUAL });
    if (x.of === 'transformation') w.change = Number(x.plus);
    else {
      w.good = Number(x.plus);
      w.bad = Number(x.minus);
    }
  }
  for (const x of r.results as Raw[])
    (results[x.coach as string] ??= { transformation: [], feedback: [] })[
      x.of as keyof Results
    ].push({
      n: x.n as number,
      good: x.good as number,
      bad: x.bad as number,
      plus: Number(x.plus),
      minus: Number(x.minus),
      at: at(x.at),
    });
  for (const x of r.parts as Raw[])
    (parts[x.person as string] ??= []).push({
      kind: x.kind as PointKind,
      n: x.n as number,
      c: Number(x.c),
    });
  const months: string[] = [];
  for (
    let m = r.trend_from as string;
    m <= (r.trend_until as string);
    m = shift(m, 1)
  )
    months.push(m);
  return {
    now: at(r.now),
    ws: r.ws as string,
    month: r.month as string,
    thisMonth: r.this_month as string,
    spaces: r.workspaces as Book['spaces'],
    checkins: (r.checkins as Raw[]).map((x) => ({
      id: x.id as string,
      clientId: x.client_id as string,
      client: (x.client as string | undefined) ?? '—',
      coach: (x.coach as string | undefined) ?? null,
      planned: at(`${x.planned as string}T10:00:00Z`),
      sent: x.sent ? at(x.sent) : null,
      done: x.done ? { at: at(x.done), by: (x.by as string) ?? '' } : null,
      answer: x.answer as Answer,
      ...(x.reason ? { reason: x.reason as string } : {}),
      ...(x.cost ? { cost: x.cost as string } : {}),
      ...(x.dispute
        ? {
            dispute: {
              ...(x.dispute as NonNullable<CheckIn['dispute']>),
              at: at((x.dispute as Raw).at),
            },
          }
        : {}),
    })),
    months,
    trend: Object.fromEntries(
      (r.trend as Raw[]).map((x) => [
        `${(x.coach as string | null) ?? ''}|${x.month as string}`,
        {
          in: x.in as number,
          late: x.late as number,
          open: x.open as number,
          back: x.back as number,
          replies: x.replies as number,
          middle: x.middle === null ? null : Number(x.middle),
          average: x.average === null ? null : Number(x.average),
        },
      ]),
    ),
    strikes: (r.strikes as Raw[]).map((x) => ({
      id: x.id as string,
      coach: x.coach as string,
      at: at(x.at),
      void: x.void as boolean,
      log: (x.log as Raw[]).map((l) => ({
        did: l.did as Strike['log'][number]['did'],
        why: l.why as Why,
        at: at(l.at),
        ...(l.to ? { to: l.to as string } : {}),
      })),
    })),
    results,
    worth,
    points: Object.fromEntries(
      (r.points as Raw[]).map((x) => [
        `${x.person as string}|${x.month as string}`,
        Number(x.c),
      ]),
    ),
    parts,
    funnel: (r.funnel as Raw[]).map((x) => ({
      id: x.sales_user_id as string,
      links: Number(x.link_count),
      registered: Number(x.registration_count),
      approved: Number(x.approval_count),
      paid: Number(x.first_payment_count),
      earned: c100(x.acquisition_points),
      refunds: c100(x.refund_reversal_points),
      taken: c100(x.point_deduction_points),
      given: c100(x.po_adjustment_points),
    })),
    closed: Object.fromEntries(
      Object.entries(r.closed as Record<string, Raw>).map(([m, x]) => [
        m,
        { at: at(x.at), by: (x.by as string | null) ?? null },
      ]),
    ),
    refunds: (r.refunds as Raw[]).map((x) => ({
      id: x.id as string,
      purchase: x.purchase as string,
      clientId: x.client_id as string,
      client: (x.client as string | undefined) ?? '—',
      at: at(x.at),
    })),
    ...(Array.isArray(r.held_covers)
      ? {
          heldCovers: (r.held_covers as Raw[]).map((x) => ({
            id: x.id as string,
            assignmentId: x.assignment_id as string,
            performer: x.performer as string,
            covered: x.covered as string,
            month: x.month as string,
            reason: (x.reason as string | null | undefined) ?? null,
            at: at(x.at),
          })),
        }
      : {}),
    ...(Array.isArray(r.coverage_pairs)
      ? {
          coveragePairs: (r.coverage_pairs as Raw[]).map((x) => ({
            performer: x.performer as string,
            covered: x.covered as string,
            earned: Number(x.earned ?? 0),
            held: Number(x.held ?? 0),
            confirmed: Number(x.confirmed ?? 0),
            revoked: Number(x.revoked ?? 0),
          })),
        }
      : {}),
  };
}

export type BookReading =
  { status: 'ok'; book: Book } | { status: 'denied' | 'gone' | 'failed' };
