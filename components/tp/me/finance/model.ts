/** My work, points and salary of one coach (T02-G). Shapes as /api/coach-points (R9), /api/coach-salary (R10) and coach_my_work answer. */
export type Kind =
  | 'plan_nutrition'
  | 'plan_workout'
  | 'activation'
  | 'checkin_coverage'
  | 'coverage_clawback'
  | 'coverage_restore'
  | 'checkin_delay'
  | 'plan_delay'
  | 'dispute'
  | 'refund'
  | 'manual'
  | 'results';
export type Event = {
  id: string;
  ws: string;
  kind: Kind;
  /** Signed decimal text, as the server sends it. */
  points: string;
  at: string;
  month: string;
  original?: string | null;
  client?: { name: string } | null;
  week?: string | null;
  of?: string | null;
  dispute?: { state: string; back: string | null } | null;
  /** Asked of T02-B (N1): a missed deadline and a refused review share one kind today. */
  cause?: 'missed' | 'refused' | null;
};
export type Sums = { up: number; down: number; n: number };
export type Gym = { ws: string; name: string; left: boolean } & Sums;
export type Pending = {
  ws: string;
  state: 'held' | 'revoked';
  points: string;
  month: string;
  week: string | null;
  /** When the coach answered. */
  at: string;
  client: { name: string } | null;
};
/** Every total is the server's. `events` is one page of at most 50, newest first; nothing is added up from it. */
export type MonthPoints = {
  month: string;
  /** Halves, signed. */
  net: number;
  up: number;
  down: number;
  count: number;
  /** How many lines earned and how many took off. */
  ups: number;
  downs: number;
  closed: boolean;
  /** The salary that takes these points, as recorded; null when no salary takes them by itself. */
  salaryMonth: string | null;
  gyms: Gym[];
  reasons: ({ key: Reason } & Sums)[];
  days: { d: number; net: number; n: number }[];
  events: Event[];
  pending: Pending[];
};
export type PointsStatus =
  'open' | 'waiting' | 'ready' | 'paid' | 'no_value' | 'elsewhere';
export type Pay = {
  month: string;
  status: 'ok' | 'failed';
  basic: string | null;
  currency: string;
  approved: boolean;
  approvedTotal: string | null;
  /** The day the owner marked it paid: the only date there is. Never called the day of the transfer. */
  markedPaidOn?: string | null;
  incentives: string;
  deductions: string;
  /** The month whose points this salary holds, as the server names it. The page never works it out. */
  pointsFrom: string | null;
  pointsStatus: PointsStatus;
  pointsAmount: string | null;
  /** N2, the owner decides: payroll's own figure before approval. Never worked out here. */
  pointsExpected?: string | null;
  adjustments: { amountMinor: string; reason: string | null; on: string }[];
};
export type Work = {
  ws: string;
  checkin: number;
  food: number;
  plan: number;
  late: number;
  /** The month's check-ins; null when they could not be read. */
  month: { sent: number; done: number } | null;
};
/** The work of one gym, or why it is not here. `none`: the coach has no work there any more. */
export type WorkRead = Work | 'loading' | 'failed' | 'none';
export type Me = {
  now: string;
  /** Oldest first, the running month last. */
  points: MonthPoints[];
  pay: Pay[];
};
export type Filter = {
  ws?: string;
  why?: Reason;
  sign?: 1 | -1;
  day?: number;
};
/** One page of lines, and where the next one begins (null: that was all). null instead of a page: it could not be read. */
export type LinesPort = (
  month: string,
  f: Filter,
  after: string | null,
) => Promise<{ lines: Event[]; next: string | null } | null>;

/** Points are halves: whole numbers of halves, never floating sums. */
export const halves = (p: string) => Math.round(Number(p) * 2);
export const sum = (es: readonly { points: string }[]) =>
  es.reduce((a, e) => a + halves(e.points), 0);
export const signed = (h: number) => {
  const v = Math.abs(h) / 2;
  return h === 0 ? '0' : `${h < 0 ? '−' : '+'}${v}`;
};
export const minor = (v: string | null) =>
  v === null ? 0 : Math.round(Number(v) * 100);
export const money = (m: number) =>
  (m / 100).toLocaleString('en-US', {
    minimumFractionDigits: m % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  });
export const known = (p: Pay) =>
  minor(p.basic) + minor(p.incentives) - minor(p.deductions);
const CAIRO = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });
const seen = new Map<string, { month: string; day: number }>();
/** The Cairo day of a moment. The server sends UTC, so a late evening belongs to the next day there. */
export const cairo = (at: string) => {
  let c = seen.get(at);
  if (!c) {
    const d = at.length > 10 ? CAIRO.format(new Date(at)) : at;
    c = { month: d.slice(0, 7), day: Number(d.slice(8, 10)) };
    seen.set(at, c);
  }
  return c;
};
export const daysIn = (month: string) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** Where a line stands in the month it counts for. Written down before or after that month, it stands at its edge. */
export const dayIn = (e: { at: string }, month: string) => {
  const c = cairo(e.at);
  return c.month === month ? c.day : c.month < month ? 1 : daysIn(month);
};

/** Why a point came or went, in the order a person asks. */
export const REASONS = [
  'plans',
  'cover',
  'results',
  'back',
  'hand',
  'missed',
  'refused',
  'delay',
  'planLate',
  'refund',
] as const;
export type Reason = (typeof REASONS)[number];
export const reasonOf = (e: Event): Reason => {
  switch (e.kind) {
    case 'plan_nutrition':
    case 'plan_workout':
    case 'activation':
      return 'plans';
    case 'checkin_coverage':
      return 'cover';
    case 'coverage_clawback':
      return 'refused';
    case 'checkin_delay':
      return e.cause ?? 'delay';
    case 'coverage_restore':
    case 'dispute':
      return 'back';
    case 'plan_delay':
      return 'planLate';
    case 'refund':
      return 'refund';
    case 'results':
      return 'results';
    default:
      return 'hand';
  }
};
export const fits = (e: Event, month: string, f: Filter) =>
  (!f.ws || e.ws === f.ws) &&
  (!f.why || reasonOf(e) === f.why) &&
  (!f.sign || halves(e.points) * f.sign > 0) &&
  (!f.day || dayIn(e, month) === f.day);
/** Lines that tell one story: a correction and what it corrects, a refusal and its cover. */
export const linked = (all: readonly Event[], e: Event) =>
  all.filter(
    (x) =>
      x.id !== e.id &&
      (x.of === e.id || e.of === x.id || (!!x.of && x.of === e.of)),
  );
