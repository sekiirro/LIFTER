/** One client as the page knows them. Everything here is a stored fact or is worked out from one; nothing is guessed. */
import type { Look } from '../../../lib/platform-owner/look';
import type { Block } from '../../../lib/platform-owner/downgrade';

export type Pack = {
  id: string;
  version: string;
  name: string;
  days: number;
  tier: number | null;
};
export type Payment = {
  id: string;
  /** null: counted from the start, which has not come yet. */
  due: string | null;
  paid: string | null;
  /** The day it was recorded: where Payments keeps it. */
  booked: string | null;
  minor: number;
  n: number;
  of: number;
  /** What was given back out of it. */
  back: number;
  upgrade?: boolean;
};

export type Bi = { en: string; ar: string };
export type Lang = 'en' | 'ar';
const DAY = 86_400_000;
export const at = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const add = (d: string, n: number) =>
  new Date(at(d) + n * DAY).toISOString().slice(0, 10);
export const between = (a: string, b: string) =>
  Math.round((at(b) - at(a)) / DAY);
const CAIRO = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
/** The day it was in Cairo. */
export const dayOf = (instant: string | number) =>
  CAIRO.format(new Date(instant));

export type Freeze = {
  id: string;
  on: string;
  /** Days asked for. */
  days: number;
  /** Days it really holds: 0 when undone, fewer when it was stopped early. */
  held: number;
  stopped: string | null;
  removed: boolean;
};
export type Checkin = {
  id: string;
  /** Its week in the subscription. */
  k: number;
  /** The day it was asked. */
  on: string;
  /** The last moment the client has to send it. */
  until: string | null;
  sent: string | null;
  /** When its review is due. After a change of coach it is later than 24 hours from sending. Left out: those 24 hours. */
  due?: string | null;
  seen: string | null;
  by: string | null;
  /** What became of the coach's mark: the owner confirms or refuses it. */
  mark: 'reported' | 'confirmed' | 'rejected' | null;
  why: string | null;
  /** Somebody objected, and it is not settled. */
  open: boolean;
  /** Sent, and nobody has to review it now: it waits, and is never late. Only a coach's reader is told. */
  idle?: true;
};
export type Term = {
  id: string;
  how: 'first' | 'renewal' | 'upgrade';
  pack: Pack;
  /** Packages it had before an upgrade. */
  /** Packages before this one in the same term. `smaller`: they moved down from it, not up. */
  was: { name: string; on: string; smaller?: true }[];
  /** null until both first plans are delivered. */
  start: string | null;
  /** The first day after it, with its frozen days given back. */
  end: string | null;
  /** The first day after it as it was bought, without any freeze. */
  contract: string | null;
  /** What was agreed and paid. Absent for a reader who is not told; then nothing about money is drawn. */
  minor?: number;
  cur?: string;
  payments?: Payment[];
  freezes: Freeze[];
  /** Worked out once, by settle(). */
  cells: Cell[];
  checkins: Checkin[];
};
export type Reading = {
  id: string;
  on: string;
  value: number;
  from: 'checkin' | 'manual';
  /** The check-in it came with. */
  week?: string | null;
  by: string | null;
  /** The version a correction is made against. */
  stamp: string;
  /** What it said before each correction, the oldest first. */
  was: { value: number; at: string; by: string | null }[];
};
export type Metric = {
  key: string;
  type: string;
  hue: string;
  name: Bi;
  unit: Bi;
  points: Reading[];
};
/** What staff may add now, with the limits the weekly form sets. */
export type Asked = {
  key: string;
  type: string;
  hue: string;
  name: Bi;
  unit: Bi;
  min: number | null;
  max: number | null;
};
export type Note = {
  id: string;
  by: string;
  name: string | null;
  gone: boolean;
  on: string;
  edited: string | null;
  pinned: string | null;
  text: string;
};
export type Plan = {
  title: Bi;
  /** The newest version the client has. null: none was ever sent. */
  rev: number | null;
  /** The draft holds changes the client has not received. */
  ahead: boolean;
  edited: string;
  sent: string | null;
  days?: { name: Bi; sets: number[] }[];
  food?: {
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
    days: number;
  } | null;
} | null;
export type Person = {
  id: string;
  name: string;
  /** Absent for a reader who is only told who wrote something. */
  role?: string;
  look: Look | null;
  /** Coaches in this workspace now. */
  here: boolean;
};
export type Offer = {
  id: string;
  name: string;
  days: number;
  minor: number;
  cur: string;
};
export type Life =
  | 'pending_approval'
  | 'rejected'
  | 'awaiting_activation'
  | 'future'
  | 'active'
  | 'expiring'
  | 'expired'
  | 'frozen'
  | 'refunded'
  | 'other';
export const LIVES: readonly Life[] = [
  'pending_approval',
  'rejected',
  'awaiting_activation',
  'future',
  'active',
  'expiring',
  'expired',
  'frozen',
  'refunded',
  'other',
];
export type Event = { id: string; on: string; what: string };
export type FormChoice = { id: string; title: Bi; version: number };
export type Client = {
  id: string;
  ws: string;
  wsName: string;
  name: string;
  username: string | null;
  telegram: string | null;
  code: string;
  joined: string;
  /** The moment and the Cairo day everything below was read. */
  now: number;
  today: string;
  life: Life;
  approved: boolean;
  closed: boolean;
  me: string;
  coach: string | null;
  /** Somebody coaches this client, also when this reader is not told who. Absent: `coach` says it all. */
  assigned?: boolean;
  /** Where the reader may call them. Absent: this reader is not given it. */
  phone?: string | null;
  people: Record<string, Person>;
  /** Who wrote the older readings that were opened, where they come without the rest of the team. */
  authors?: Record<string, Person>;
  goal: 'fat_loss' | 'muscle_gain' | 'maintenance' | null;
  near: string | null;
  /** The day the weekly count starts from. */
  from: string | null;
  /** Oldest first. */
  terms: Term[];
  weeks: Omit<Checkin, 'k'>[];
  metrics: Metric[];
  asked: Asked[];
  notes: Note[];
  /** There are older notes than the ones here. */
  moreNotes: boolean;
  /** Notes could not be read. */
  notesFailed: boolean;
  workout: Plan;
  nutrition: Plan;
  plansFailed: boolean;
  intake: {
    state: 'none' | 'assigned' | 'sent';
    form: Bi | null;
    choices: FormChoice[];
    failed: boolean;
  };
  events: Event[];
  /** What happened so far could not be read. */
  eventsFailed?: boolean;
  twins: { id: string; ws: string; wsName: string; username: string | null }[];
  refund: { on: string; minor?: number; cur?: string } | null;
  past: Past;
  sub: {
    id: string;
    freezeRev: number;
    renewRev: number;
    offers: Offer[];
    /** A smaller package they agreed on, for the next renewal or for a day (`on`). `state`: as it stands today. */
    next: {
      id: string;
      offer: string;
      name: string;
      minor: number;
      /** The price when it was chosen. */ seen?: number;
      cur: string;
      state: 'ready' | 'price' | 'higher' | 'gone' | 'due' | 'blocked';
      on: string | null;
      days: number;
      /* From here on: what goes back, for the one reader who arranges it. */
      why?: Block | null;
      left?: number;
      /** What the rule gives back today, and gave when it was agreed. */
      suggested?: number | null;
      agreed?: number | null;
      /** Another amount, when the owner wrote one, and why. */
      give?: number | null;
      reason?: string | null;
      paid?: number;
      share?: number;
    } | null;
    /** false: how it stands could not be read, so nothing can be recorded. */
    known: boolean;
  } | null;
};
/** The same file with everything in it, as the readers of a gym's owner and of the Platform Owner give it. */
export type OwnerTerm = Term &
  Required<Pick<Term, 'minor' | 'cur' | 'payments'>>;
type Sub = NonNullable<Client['sub']>;
export type OwnerClient = Omit<
  Client,
  'terms' | 'past' | 'refund' | 'people' | 'sub'
> & {
  terms: OwnerTerm[];
  past: Required<Past>;
  refund: Required<NonNullable<Client['refund']>> | null;
  people: Record<string, Required<Person>>;
  sub:
    | (Omit<Sub, 'next'> & { next: Required<NonNullable<Sub['next']>> | null })
    | null;
};

/**
 * What is older than what the page holds, and what all of it comes to. Every sum here was made by the database over the whole
 * history, so no figure depends on how much of it was read so far.
 */
export type Past = {
  /** Subscriptions before the first one here. */
  terms: number;
  /** All of them, and the first day of the first one. */
  count: number;
  since: string | null;
  /** Received and not given back, over every subscription. A client who paid in two currencies has two. */
  money?: { cur: string; minor: number }[];
  /** Still open in what is not here. */
  pays?: number;
  reviews: number;
  /** The frozen days of older subscriptions: the weekly count needs them. */
  ice: [on: string, days: number][];
  /** Readings before this day are not here. Null: all of them are. */
  readings: string | null;
};
export type TermPage = {
  terms: Omit<Term, 'cells' | 'checkins'>[];
  weeks: Omit<Checkin, 'k'>[];
  more: number;
  /** The subscription that was looked for. */
  at: string | null;
};
export type ReadingPage = {
  points: Record<string, Reading[]>;
  from: string | null;
  /** Who wrote these, where that is not known from the file. */
  people?: Record<string, Person>;
};
export type OwnerTermPage = Omit<TermPage, 'terms'> & {
  terms: Omit<OwnerTerm, 'cells' | 'checkins'>[];
};

export type WeekState = 'answered' | 'waiting' | 'late' | 'missed';
export type Cell =
  | {
      type: 'week';
      k: number;
      from: string;
      to: string;
      len: number;
      /** The day the check-in of this week is asked. null: the subscription ends before it. */
      ask: string | null;
      state: WeekState | 'now' | 'ahead' | 'unasked';
      part: number;
      x: Checkin | null;
    }
  | { type: 'ice'; k: number; from: string; to: string; len: number };

/** How a week is drawn. */
export type DiscState =
  | WeekState
  /** Sent, and nobody has to review it now. */
  | 'sent'
  | 'now'
  | 'ahead'
  | 'unasked'
  | 'ice';
export const stateOf = (c: Cell): DiscState =>
  c.type === 'ice' ? 'ice' : c.x?.idle ? 'sent' : c.state;
/** When the review of one that was sent is due. */
export const dueOf = (x: Pick<Checkin, 'sent' | 'due'>) =>
  x.due ? Date.parse(x.due) : Date.parse(x.sent!) + DAY;
/** How much of the 24 hours a review has is used up. Over 1: late. */
export const spentOf = (x: Pick<Checkin, 'sent' | 'due'>, now: number) =>
  Math.max(0, 1 + (now - dueOf(x)) / DAY);

export function weekState(x: Checkin, now: number): WeekState | 'now' {
  if (!x.sent) return x.until && Date.parse(x.until) > now ? 'now' : 'missed';
  if (x.seen && x.mark !== 'rejected') return 'answered';
  return !x.idle && now > dueOf(x) ? 'late' : 'waiting';
}
/** Somebody still has to review it. One the Platform Owner has judged as not reviewed is settled: it stays red, and asks for nothing. */
export const isOwed = (x: Checkin, now: number) =>
  x.mark !== 'rejected' &&
  !x.idle &&
  ['waiting', 'late'].includes(weekState(x, now));
/** Every day the count stands still, over the whole file. */
type Ice = [on: string, days: number][];
/**
 * A subscription as its weeks, on the count the check-ins are asked by: every seventh day that is not frozen, from the day the first
 * plans arrived. A renewal does not restart that count, so its first and last weeks can be short.
 */
export function cellsFor(
  t: Pick<Term, 'start' | 'end' | 'pack'>,
  from: string | null,
  ice: Ice,
  asked: Omit<Checkin, 'k'>[],
  today: string,
  now: number,
): { cells: Cell[]; checkins: Checkin[] } {
  const cells: Cell[] = [],
    checkins: Checkin[] = [];
  if (!t.start || !t.end) {
    for (let i = 0; i < Math.ceil(t.pack.days / 7); i++)
      cells.push({
        type: 'week',
        k: i + 1,
        from: today,
        to: today,
        len: 7,
        ask: null,
        state: 'ahead',
        part: 0,
        x: null,
      });
    return { cells, checkins };
  }
  const zero = from && from <= t.start ? from : t.start,
    s = [...ice]
      .filter((i) => i[1] > 0)
      .sort((a, b) => a[0].localeCompare(b[0]));
  const frozen = (d: string) => s.some(([on, n]) => d >= on && d < add(on, n));
  const byDay = new Map(asked.map((x) => [x.on, x]));
  /* How far the count is on the first day. */
  let count = between(zero, t.start);
  for (const [on, n] of s) {
    const a = on > zero ? on : zero,
      e = add(on, n),
      b = e < t.start ? e : t.start;
    if (b > a) count -= between(a, b);
  }
  let k = 1,
    begin = t.start,
    len = 0,
    d = t.start;
  const close = (to: string, ask: string | null) => {
    const raw = ask ? byDay.get(ask) : undefined,
      x = raw ? { ...raw, k } : null;
    if (x) checkins.push(x);
    const part =
      begin > today
        ? 0
        : to < today
          ? 1
          : (between(begin, today) + 1) / (between(begin, to) + 1);
    cells.push({
      type: 'week',
      k,
      from: begin,
      to,
      len,
      ask,
      x,
      part: x ? 1 : part,
      state: x
        ? weekState(x, now)
        : begin > today
          ? 'ahead'
          : to >= today || ask === today
            ? 'now'
            : 'unasked',
    });
    for (const [on, n] of s)
      if (on >= begin && on <= to)
        cells.push({ type: 'ice', k, from: on, to: add(on, n - 1), len: n });
    k++;
    len = 0;
  };
  for (; d < t.end; d = add(d, 1)) {
    if (!frozen(d)) {
      if (count > 0 && count % 7 === 0 && d > begin && len > 0) {
        close(add(d, -1), d);
        begin = d;
      }
      count++;
      len++;
    }
  }
  /* The last one is asked on the day after the end, and only when something follows. */
  close(add(t.end, -1), count % 7 === 0 && byDay.has(t.end) ? t.end : null);
  return { cells, checkins };
}
/**
 * Puts one check-in that has no ask day into the weeks of a subscription: into the week it falls into, or the nearest one that has
 * none. A settled one goes no further than the week beside it. Only where there is no room at all does one that waits for a review
 * take the place of one that does not.
 */
function place(
  into: Pick<Term, 'cells' | 'checkins'>,
  raw: Omit<Checkin, 'k'>,
  today: string,
  now: number,
) {
  const weeks = into.cells.filter((c) => c.type === 'week'),
    found = weeks.findIndex((w) => raw.on >= w.from && raw.on <= w.to),
    at = found < 0 ? weeks.length - 1 : found,
    owed = isOwed({ ...raw, k: 0 }, now),
    /* The nearest first, and of two as near the earlier one. */
    near = weeks
      .map((w, i) => ({ w, far: Math.abs(i - at), i }))
      .sort((p, q) => p.far - q.far || p.i - q.i),
    week = (
      near.find(
        ({ w, far }) => !w.x && (owed || (far < 2 && w.from <= today)),
      ) ?? (owed ? near.find(({ w }) => !isOwed(w.x!, now)) : undefined)
    )?.w;
  if (!week) return;
  const x = { ...raw, k: week.k };
  if (week.x) into.checkins.splice(into.checkins.indexOf(week.x), 1);
  Object.assign(week, { x, part: 1, state: weekState(x, now) });
  into.checkins.push(x);
  into.checkins.sort((p, q) => p.k - q.k);
}
/**
 * Check-ins asked on a day that is not an ask day any more: the subscription was frozen later that same day, a freeze was taken back,
 * or it was renewed on that day. The client has them and somebody may still have to review them, so none that waits is lost: each
 * stands in the subscription it was asked in, or in the last one before it.
 */
function strays(
  terms: Pick<Term, 'start' | 'end' | 'cells' | 'checkins'>[],
  asked: Omit<Checkin, 'k'>[],
  today: string,
  now: number,
) {
  const has = new Set(terms.flatMap((t) => t.checkins.map((x) => x.id))),
    begun = terms.filter((t) => t.start && t.end);
  for (const raw of asked.filter((x) => !has.has(x.id)).sort(byDay)) {
    const home =
      begun.find((t) => raw.on > t.start! && raw.on <= t.end!) ??
      begun.find((t) => raw.on === t.start) ??
      (isOwed({ ...raw, k: 0 }, now)
        ? begun.filter((t) => t.start! < raw.on).at(-1)
        : undefined);
    if (home) place(home, raw, today, now);
  }
}
/** One subscription as the lists draw it, with the check-ins that have no ask day. The file settles all of them together. */
export function weeksOfTerm(
  t: Pick<Term, 'start' | 'end' | 'pack'>,
  from: string | null,
  ice: Ice,
  asked: Omit<Checkin, 'k'>[],
  today: string,
  now: number,
) {
  const one = {
    start: t.start,
    end: t.end,
    ...cellsFor(t, from, ice, asked, today, now),
  };
  strays([one], asked, today, now);
  return { cells: one.cells, checkins: one.checkins };
}
export const iceOf = (terms: Pick<Term, 'freezes'>[]): Ice =>
  terms.flatMap((t) => t.freezes.map((f): [string, number] => [f.on, f.held]));
/** Puts every check-in into its week. Called whenever the facts are new. */
export function settle<
  T extends Omit<Term, 'cells' | 'checkins'>,
  C extends Omit<Client, 'terms'> & { terms: T[] },
>(
  c: C & { terms: T[] },
): Omit<C, 'terms'> & { terms: (T & Pick<Term, 'cells' | 'checkins'>)[] } {
  const ice = [...c.past.ice, ...iceOf(c.terms)],
    terms = c.terms.map((t) => ({
      ...t,
      ...cellsFor(t, c.from, ice, c.weeks, c.today, c.now),
    }));
  strays(terms, c.weeks, c.today, c.now);
  return { ...c, terms };
}

/* ---- a long history, in pieces */
const byDay = (a: { on: string; id: string }, b: { on: string; id: string }) =>
  a.on < b.on || (a.on === b.on && a.id < b.id) ? -1 : 1;
const together = <T extends { id: string; on: string }>(
  old: T[],
  fresh: T[],
): T[] => {
  const ids = new Set(fresh.map((x) => x.id));
  return [...old.filter((x) => !ids.has(x.id)), ...fresh].sort(byDay);
};
/** Older subscriptions in front of the ones the page has. */
export function withTerms(c: Client, page: TermPage): Client {
  const first = page.terms.find((t) => t.start)?.start;
  return settle({
    ...c,
    terms: [...page.terms, ...c.terms],
    weeks: together(page.weeks, c.weeks),
    past: {
      ...c.past,
      terms: page.more,
      ice: first ? c.past.ice.filter(([on]) => on < first) : [],
    },
  });
}
export function withReadings(c: Client, page: ReadingPage): Client {
  return {
    ...c,
    metrics: c.metrics.map((m) => ({
      ...m,
      points: together(page.points[m.type] ?? [], m.points),
    })),
    past: { ...c.past, readings: page.from },
    ...(page.people ? { authors: { ...c.authors, ...page.people } } : {}),
  };
}
/** The file as it was read now, with the older pieces that were opened before. What the new reading brings always wins. */
export function joined(fresh: Client, was: Client): Client {
  if (fresh.id !== was.id) return fresh;
  let c = fresh;
  const first = fresh.terms.find((t) => t.start)?.start,
    ids = new Set(fresh.terms.map((t) => t.id)),
    old = first
      ? was.terms.filter((t) => t.start && t.start < first && !ids.has(t.id))
      : [];
  /* More than there can be: subscriptions were put together since. The old ones are read again when they are asked for. */
  if (old.length && old.length <= fresh.past.terms)
    c = withTerms(c, {
      terms: old,
      weeks: was.weeks.filter((w) => w.on < first!),
      more: fresh.past.terms - old.length,
      at: null,
    });
  const from = fresh.past.readings;
  if (from && (!was.past.readings || was.past.readings < from))
    c = withReadings(c, {
      points: Object.fromEntries(
        was.metrics.map((m) => [m.type, m.points.filter((p) => p.on < from)]),
      ),
      from: was.past.readings,
      ...(was.authors ? { people: was.authors } : {}),
    });
  return c;
}

/* ---- reading a file */
export const currentTerm = (c: Client): Term | null =>
  [...c.terms].reverse().find((t) => !t.start || t.start <= c.today) ??
  c.terms[0] ??
  null;
export const iceNow = (c: Client): Freeze | null =>
  c.terms
    .flatMap((t) => t.freezes)
    .find(
      (f) => f.held > 0 && f.on <= c.today && c.today < add(f.on, f.held),
    ) ?? null;
/**
 * How many days are left, today included, once the end is near: the last seven, and the last three are urgent (owner, 2026-12-28).
 * Null while nothing ends soon, while it is frozen, and when a renewal already follows.
 */
export function endingIn(c: Client): number | null {
  const t = c.terms[c.terms.length - 1];
  if (
    !['active', 'expiring'].includes(c.life) ||
    !t?.end ||
    !t.start ||
    t.start > c.today
  )
    return null;
  const left = between(c.today, t.end);
  return left >= 1 && left <= 7 ? left : null;
}
export const lastEnd = (c: Client) => c.terms[c.terms.length - 1]?.end ?? null;
/** What is left of one subscription alone. */
export function termLeft(c: Client, t: Term): number {
  if (!t.start || !t.end) return 0;
  const f = iceNow(c);
  return Math.max(0, between(f ? add(f.on, f.held) : c.today, t.end));
}
/** The days they can still use. Frozen days are nobody's: they are not counted down. */
export function usableDays(c: Client): number | null {
  const e = lastEnd(c),
    f = iceNow(c);
  if (!e) return null;
  const from = f ? add(f.on, f.held) : c.today;
  /* Days between two subscriptions belong to neither. */
  const gaps = c.terms.reduce((n, t, i) => {
    const p = c.terms[i - 1];
    return p?.end && t.start && t.start > p.end && t.start > from
      ? n + between(p.end > from ? p.end : from, t.start)
      : n;
  }, 0);
  return Math.max(0, between(from, e) - gaps);
}
/** How long a review usually takes, in hours: the middle one of the last ones. */
export function usualHours(
  list: Checkin[],
  last = 99,
): { hours: number; of: number } | null {
  const h = list
      .filter((x) => x.sent && x.seen && x.mark !== 'rejected')
      .slice(-last)
      .map((x) => (Date.parse(x.seen!) - Date.parse(x.sent!)) / 3_600_000)
      .sort((a, b) => a - b),
    k = h.length >> 1;
  return h.length
    ? {
        hours: Math.round(h.length % 2 ? h[k]! : (h[k - 1]! + h[k]!) / 2),
        of: h.length,
      }
    : null;
}
/** Below this, a change is small and has to look small. In the measurement's own unit. */
export const SPAN: Record<string, number> = {
  weight: 4,
  waist: 4,
  hips: 4,
  chest: 4,
  thigh: 3,
  arm: 2.5,
};
export function scaleOf(key: string, values: number[]): [number, number] {
  const lo = Math.min(...values),
    hi = Math.max(...values),
    more = Math.max(0, (SPAN[key] ?? 4) - (hi - lo)) / 2;
  return [lo - more, hi + more];
}
export const faceOf = (c: Client, id: string | null): Person | null =>
  id ? (c.people[id] ?? c.authors?.[id] ?? null) : null;
export const coachOf = (c: Client) => faceOf(c, c.coach);
/** Overdue as LIFTER counts it: its day has gone by and nothing was received. */
export const isLate = (c: Client, p: Payment) =>
  c.approved && !c.closed && !p.paid && !!p.due && p.due < c.today;
/** The measurements every weekly form can ask for have a name and a colour of their own. Any other one keeps its form's words. */
export const KNOWN: Record<string, { key: string; name: Bi }> = {
  bodyWeight: { key: 'weight', name: { en: 'Weight', ar: 'الوزن' } },
  waist: { key: 'waist', name: { en: 'Waist', ar: 'الوسط' } },
  hips: { key: 'hips', name: { en: 'Hips', ar: 'الأرداف' } },
  chest: { key: 'chest', name: { en: 'Chest', ar: 'الصدر' } },
  arm: { key: 'arm', name: { en: 'Arm', ar: 'الذراع' } },
  thigh: { key: 'thigh', name: { en: 'Thigh', ar: 'الفخذ' } },
};
export const HUES = Object.values(KNOWN).map((k) => k.key);
/** A measurement nobody planned a colour for takes one that is free, the same one every time. */
export function named(
  types: string[],
): Record<string, { key: string; hue: string; name: Bi | null }> {
  const out: Record<string, { key: string; hue: string; name: Bi | null }> = {},
    free = HUES.filter((h) => !types.some((t) => KNOWN[t]?.key === h));
  let i = 0;
  for (const t of types) {
    const k = KNOWN[t];
    out[t] = k
      ? { key: k.key, hue: k.key, name: k.name }
      : {
          key: t,
          hue: (free.length ? free : HUES)[i++ % (free.length || HUES.length)]!,
          name: null,
        };
  }
  return out;
}
