import type { Look } from '../../../lib/platform-owner/look';

/** Today of one coach, as plain data and pure rules. Times are minutes from Cairo midnight of today, so 14:30 is 870. */
export type Kind = 'checkin' | 'plan' | 'food';
export type Band = 'late' | 'today' | 'later';
export type Figure = Band | 'done';

export type Person = {
  id: string;
  name: string;
  look: Look;
  telegram: string | null;
};
export type Item = {
  id: string;
  who: string;
  kind: Kind;
  /** Week of the check-in, or the food the client wants changed. */
  week?: number;
  /** Its date, said when it has no number in the client's subscription of today. */
  on?: { ar: string; en: string; short: string };
  food?: { ar: string; en: string };
  /** The client's own words with a food request; the reason is part of them. */
  words?: string;
  /** Sent, or the start of this coach's time after a change of coach. */
  from: number;
  /** Stored deadline; null for food, which has none. */
  due: number | null;
  fresh?: boolean;
  /** Food only: the plan and the row in it, for the planner. */
  plan?: string;
  row?: string;
  /** A food was chosen, the plan is not published yet: still open. */
  prepared?: { ar: string; en: string };
  /** First plan: which half is already with the client. */
  halves?: { workout: boolean; food: boolean };
};
export type Finished = { id: string; who: string; kind: Kind; at: number };
export type Owed = {
  id: string;
  who: string;
  form: { ar: string; en: string };
  must: boolean;
  due: number;
};
export type Counts = Record<Kind, number>;
export type Totals = Record<Figure, Counts>;
export type Source = Kind | 'owed' | 'done';
/** Today in Cairo, and the changes of summer time near it: at this minute of the wall clock it jumped by so many. */
export type Cal = { today: string; shifts?: { at: number; by: number }[] };
export type Day = {
  /** When the server said so; another one means every part may have changed. */
  stamp?: string;
  now: number;
  cal: Cal;
  people: Record<string, Person>;
  /** What is loaded so far, in ranked order. `totals` and `heads` are the truth. */
  items: Item[];
  /** Open items known only by number: per client and kind, beyond the ones in `items`. */
  unseen?: Record<string, number>;
  finished: Finished[];
  totals: Totals;
  /** Clients behind those items: one person may wait for two things. */
  heads: Record<Figure | 'all', number>;
  /** Deadlines of today per hour, when there are too many to stand one by one: still ahead, and already missed. */
  hours?: { open: number[]; late: number[]; done?: number[] };
  /** Open work per coming day, tomorrow first. */
  days: { day: number; n: number }[];
  owed: Owed[];
  owedTotal: number;
  failed: Source[];
};

export const DAY = 1440;
export const SOON = 180;
export const sum = (c: Counts) => c.checkin + c.plan + c.food;
export const zero = (): Counts => ({ checkin: 0, plan: 0, food: 0 });

export const bandOf = (i: Item, now: number): Band =>
  i.due === null
    ? 'later'
    : i.due < now
      ? 'late'
      : i.due < DAY
        ? 'today'
        : 'later';

export function count(
  items: Item[],
  finished: Finished[],
  now: number,
): Totals {
  const t: Totals = {
    late: zero(),
    today: zero(),
    later: zero(),
    done: zero(),
  };
  for (const i of items) t[bandOf(i, now)][i.kind] += 1;
  for (const f of finished) t.done[f.kind] += 1;
  return t;
}

/** How much of the coach's own time is used up, 0 to 1. Late is all of it; no deadline is no share. */
export function used(i: Item, now: number): number | null {
  if (i.due === null) return null;
  if (i.due <= now) return 1;
  return Math.min(1, Math.max(0.04, (now - i.from) / (i.due - i.from)));
}

export type Seat = {
  who: string;
  lead: Item;
  /** What else the same person is owed. */
  more: Item[];
  /** In the "finished" line: when. */
  at?: number;
};

/** One person once, in the order they need an answer: deadline first, then the longest waiting without one. */
export function seats(
  items: Item[],
  now: number,
  figure: Figure | null,
  finished: Finished[],
): Seat[] {
  if (figure === 'done')
    return [...finished]
      .sort((a, b) => b.at - a.at)
      .map((f) => ({
        who: f.who,
        lead: { id: f.id, who: f.who, kind: f.kind, from: f.at, due: null },
        more: [],
        at: f.at,
      }));
  const order = [...items].sort(
    (a, b) =>
      (a.due ?? Infinity) - (b.due ?? Infinity) ||
      a.from - b.from ||
      (a.id < b.id ? -1 : 1),
  );
  const by = new Map<string, Item[]>();
  for (const i of order) by.set(i.who, [...(by.get(i.who) ?? []), i]);
  const out: Seat[] = [];
  for (const [who, own] of by) {
    const lead = figure ? own.find((i) => bandOf(i, now) === figure) : own[0];
    if (lead) out.push({ who, lead, more: own.filter((i) => i !== lead) });
  }
  return figure
    ? out.sort(
        (a, b) =>
          (a.lead.due ?? Infinity) - (b.lead.due ?? Infinity) ||
          a.lead.from - b.lead.from,
      )
    : out;
}

/** An answer joins what is on the page. What is known only by number shrinks by what has arrived. */
export function absorb(
  day: Day,
  p: {
    items: Item[];
    finished: Finished[];
    people: Record<string, Person>;
    owes?: Record<string, number>;
  },
): Day {
  const ids = new Set(p.items.map((i) => i.id));
  const done = new Set(p.finished.map((f) => f.id));
  const items = [...day.items.filter((i) => !ids.has(i.id)), ...p.items];
  const each = (all: Item[]) => {
    const n: Record<string, number> = {};
    for (const i of all) n[i.who] = (n[i.who] ?? 0) + 1;
    return n;
  };
  const had = each(day.items);
  const has = each(items);
  const unseen: Record<string, number> = {};
  for (const who of Object.keys(has)) {
    const all = p.owes?.[who] ?? (had[who] ?? 0) + (day.unseen?.[who] ?? 0);
    if (all > has[who]!) unseen[who] = all - has[who]!;
  }
  return {
    ...day,
    people: { ...day.people, ...p.people },
    items,
    unseen,
    finished: [...day.finished.filter((f) => !done.has(f.id)), ...p.finished],
  };
}

export type Mark = { at: number; ids: string[]; feet: number[] };

/** Marks that would touch become one mark with a number, never wider than one mark; each minute keeps its own foot. */
export function marks(list: { id: string; at: number }[], gap: number): Mark[] {
  const out: Mark[] = [];
  for (const x of [...list].sort((a, b) => a.at - b.at)) {
    const last = out[out.length - 1];
    if (last && x.at - last.feet[0]! < gap) {
      last.ids.push(x.id);
      last.feet.push(x.at);
      last.at = (last.feet[0]! + x.at) / 2;
    } else out.push({ at: x.at, ids: [x.id], feet: [x.at] });
  }
  return out;
}

/** Overdue forms: the required ones first, then the oldest. */
export const byNeed = (all: Owed[]) =>
  [...all].sort((a, b) => Number(b.must) - Number(a.must) || a.due - b.due);
