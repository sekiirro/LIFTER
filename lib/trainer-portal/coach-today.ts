import {
  list,
  rec,
  str,
  termFrom,
  weeksFrom,
} from '../../components/po/clients/live';
import { weeksOfTerm } from '../../components/po/clients/model';

/** Today of a coach (20270331010600): what the database answered, checked before it leaves. Not whole means null. */
export type Raw = Record<string, unknown>;
export const raw = (x: unknown): Raw | null =>
  typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Raw) : null;
export const count = (x: unknown): x is number =>
  typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
const countOrNull = (x: unknown): x is number | null => x === null || count(x);
export const text = (x: unknown): x is string =>
  typeof x === 'string' && x !== '';

export type GymSummary = {
  ws: string;
  unread: number | null;
  open: number | null;
  late: number | null;
  checkin: number | null;
  plan: number | null;
  food: number | null;
  sources: Record<'checkin' | 'plan' | 'food', string>;
};
export type WorkSummary = {
  status: 'ok';
  as_of: string;
  at_least: boolean;
  gyms: GymSummary[];
};
export function summaryFrom(x: unknown): WorkSummary | null {
  const d = raw(x);
  if (!d || d.status !== 'ok' || !text(d.as_of) || !Array.isArray(d.gyms))
    return null;
  const whole = d.gyms.every((g) => {
    const r = raw(g);
    return (
      r &&
      text(r.ws) &&
      raw(r.sources) &&
      [r.unread, r.open, r.late, r.checkin, r.plan, r.food].every(countOrNull)
    );
  });
  return whole && typeof d.at_least === 'boolean' ? (d as WorkSummary) : null;
}

/** The page checks each item itself; here it is the frame of the answer. */
export function todayFrom(x: unknown): Raw | null {
  const d = raw(x);
  return d &&
    d.status === 'ok' &&
    text(d.ws) &&
    text(d.as_of) &&
    raw(d.sources) &&
    raw(d.totals) &&
    raw(d.heads) &&
    raw(d.clients) &&
    Array.isArray(d.people) &&
    Array.isArray(d.hours)
    ? d
    : null;
}

export function workListFrom(x: unknown): Raw | null {
  const d = raw(x);
  return d &&
    d.status === 'ok' &&
    text(d.ws) &&
    count(d.total) &&
    count(d.heads) &&
    count(d.matched) &&
    raw(d.clients) &&
    Array.isArray(d.rows) &&
    (d.next === null || text(d.next))
    ? d
    : null;
}

export type AfterTask = {
  summary: WorkSummary;
  totals: Raw;
  heads: Raw;
  day: { day: string; count: number | null };
  client: { id: string; items: unknown[] };
};
export function afterFrom(x: unknown): AfterTask | null {
  const d = raw(x);
  const summary = d && summaryFrom(d.summary);
  const totals = d && raw(d.totals);
  const heads = d && raw(d.heads);
  const day = d && raw(d.day);
  const client = d && raw(d.client);
  if (!d || d.status !== 'ok' || !summary || !totals || !heads) return null;
  if (!day || !text(day.day) || !countOrNull(day.count)) return null;
  if (!client || !text(client.id) || !Array.isArray(client.items)) return null;
  return {
    summary,
    totals,
    heads,
    day: { day: day.day, count: day.count },
    client: { id: client.id, items: client.items },
  };
}

/** A choice, yes or no and a unit come in both languages; the answer leaves in the reader's one. */
export function previewFrom(x: unknown, locale: 'ar' | 'en'): Raw | null {
  const d = raw(x);
  if (!d) return null;
  if (d.status === 'answered' || d.status === 'gone')
    return { status: d.status };
  if (d.status !== 'ok' || !Array.isArray(d.answers)) return null;
  const one = (v: unknown) => {
    const pair = raw(v);
    return pair ? pair[locale] : v;
  };
  const answers: Raw[] = [];
  for (const v of d.answers) {
    const r = raw(v);
    const q = r && raw(r.q);
    const a = r && one(r.a);
    if (!r || !q || !(typeof a === 'number' || text(a))) return null;
    const unit = one(r.unit);
    answers.push({ ...r, a, ...(text(unit) ? { unit } : {}) });
  }
  return { status: 'ok', ws: d.ws, assignment: d.assignment, answers };
}

type Cells = ReturnType<typeof weeksOfTerm>;
/** Each client's subscription as the file draws it, from the facts of `coach_client_rows`. */
function cellsByClient(rowsRead: unknown): Map<string, Cells> {
  const d = rec(rowsRead);
  const out = new Map<string, Cells>();
  const today = str(d.today);
  const now = Date.parse(str(d.now) ?? '');
  if (d.status !== 'ok' || !today || Number.isNaN(now)) return out;
  for (const r of list(d.rows)) {
    if (!r.term) continue;
    try {
      out.set(
        String(r.id),
        weeksOfTerm(
          termFrom({ price: 0, cur: '-', ...rec(r.term) }),
          str(r.from),
          (Array.isArray(r.ice) ? r.ice : []).map((i): [string, number] => [
            String((i as unknown[])[0]),
            Number((i as unknown[])[1]),
          ]),
          weeksFrom(list(r.weeks).map((w) => ({ ...w, by: null }))),
          today,
          now,
        ),
      );
    } catch {
      /* One client's unreadable facts leave that client's dates, not the whole answer. */
    }
  }
  return out;
}

export type WeekCell =
  'answered' | 'waiting' | 'late' | 'missed' | 'frozen' | 'unasked';
export type Week = {
  k: number;
  /** Up to eight weeks before this one, oldest first. */
  weeks: WeekCell[];
  /** The first check-in of the subscription. */
  first: boolean;
  missed_before: number;
};
/**
 * The week of each check-in as the client's own file counts it, with the weeks before it. A check-in outside the client's
 * current subscription has none, and neither has one of a client without a subscription.
 */
export function weeksOf(rowsRead: unknown): Map<string, Week> {
  const out = new Map<string, Week>();
  for (const { cells } of cellsByClient(rowsRead).values())
    cells.forEach((cell, at) => {
      if (cell.type !== 'week' || !cell.x) return;
      const before = cells.slice(0, at);
      const asked = before.filter((c) => c.type === 'week');
      let missed = 0;
      while (asked[asked.length - 1 - missed]?.state === 'missed') missed += 1;
      out.set(cell.x.id, {
        k: cell.k,
        weeks: before.slice(-8).map((c): WeekCell => {
          if (c.type === 'ice') return 'frozen';
          return c.state === 'answered' ||
            c.state === 'waiting' ||
            c.state === 'late' ||
            c.state === 'missed'
            ? c.state
            : 'unasked';
        }),
        first: !asked.some((c) => c.ask !== null),
        missed_before: missed,
      });
    });
  return out;
}

type CheckinItem = { item: Raw; client: string };
/** Every check-in item of an answer that can carry a week, with whose it is. */
export function checkinItems(
  x: unknown,
  client = '',
  out: CheckinItem[] = [],
): CheckinItem[] {
  if (Array.isArray(x)) for (const v of x) checkinItems(v, client, out);
  const r = raw(x);
  if (!r) return out;
  const whose = text(r.client) ? r.client : client;
  if (r.kind === 'checkin' && 'week' in r && text(r.ref) && whose)
    out.push({ item: r, client: whose });
  for (const v of Object.values(r))
    if (typeof v === 'object') checkinItems(v, whose, out);
  return out;
}

export type PointEvent = {
  /** Why a check-in point was taken; null when nothing says it. */
  cause?: 'missed' | 'refused' | null;
  id: string;
  ws: string;
  kind: string;
  /** A decimal in words, as the database gives it: points are never summed here. */
  points: string;
  at: string;
  month: string;
  original: string | null;
  of: string | null;
  client: { name: string } | null;
  week: string | null;
  dispute: { state: string; back: string | null } | null;
};
export type MyPoints = {
  status: 'ok';
  from: string;
  to: string;
  total: string;
  months: Array<{
    month: string;
    net: string;
    closed: boolean;
    paid: boolean;
    /** The salary that takes these points; null: none by itself. */
    salary_month?: string | null;
  }>;
  gyms: Array<{ ws: string; name: string; left: boolean; net: string }>;
  clients_counted: number;
  events: PointEvent[];
  next: string | null;
  pending: Array<{
    ws: string;
    state: 'held' | 'revoked';
    reason: 'waiting_for_check' | 'review_refused';
    points: string;
    month: string;
    /** When the coach answered. */
    at?: string;
    week: string | null;
    client: { name: string } | null;
  }>;
};
export function pointsFrom(x: unknown): MyPoints | null {
  const d = raw(x);
  if (!d || d.status !== 'ok' || !text(d.total) || !count(d.clients_counted))
    return null;
  if (d.next !== null && !text(d.next)) return null;
  const every = (v: unknown, keys: string[]) =>
    Array.isArray(v) &&
    v.every((i) => {
      const r = raw(i);
      return r && keys.every((k) => text(r[k]));
    });
  return every(d.months, ['month', 'net']) &&
    every(d.gyms, ['ws', 'net']) &&
    every(d.events, ['id', 'ws', 'kind', 'points', 'at', 'month']) &&
    every(d.pending, ['ws', 'state', 'reason'])
    ? (d as MyPoints)
    : null;
}

/** What a review of a colleague's check-in counted for, as the coach may read it. */
export type Cover = {
  status: 'earned' | 'held' | 'none' | 'confirmed' | 'revoked';
  points: number;
  reason?: string;
};
const STATUSES = ['earned', 'held', 'none', 'confirmed', 'revoked'];
/** The reasons a page may show, as the database names them. Any other stays on the server. */
const REASONS = [
  'was_clients_coach',
  'no_responsible_coach',
  'not_client_submitted',
  'answers_not_opened',
];
/**
 * The cover of one review, from what the database answered. Undefined where there is nothing to say: one's own check-in, and a
 * repeated press with nothing recorded. That a check is waited for is all that is said of a held one.
 */
export function coverOf(
  coverage: unknown,
  replayed: boolean,
): Cover | undefined {
  const c = raw(coverage);
  if (!c || !STATUSES.includes(c.status as string)) return undefined;
  const status = c.status as Cover['status'];
  const points = typeof c.points === 'number' && c.points >= 0 ? c.points : 0;
  if (status === 'held') return { status, points, reason: 'waiting_for_check' };
  if (status !== 'none') return { status, points };
  if (c.reason === 'own_client' || c.reason === 'own_responsibility')
    return undefined;
  if (replayed && c.reason === undefined) return undefined;
  return REASONS.includes(c.reason as string)
    ? { status, points, reason: c.reason as string }
    : { status, points };
}
