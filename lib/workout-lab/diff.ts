/* What changed between two programs, exercise by exercise, and how to put one change back. Identity first: an exercise
   that kept its id is the same row even when it was replaced, moved or renumbered. */
import {
  rirOf,
  working,
  warmups,
  type Day,
  type Id,
  type Item,
  type Program,
  type Range,
} from './types';

export type What =
  | 'ex'
  | 'sets'
  | 'warm'
  | 'reps'
  | 'rir'
  | 'rest'
  | 'note'
  | 'alts'
  | 'load'
  | 'tempo'
  | 'technique'
  | 'side'
  | 'group'
  | 'day';
export type ItemChange =
  | { kind: 'added'; id: Id; now: Item; index: number }
  | { kind: 'removed'; id: Id; was: Item; index: number }
  | {
      kind: 'changed';
      id: Id;
      was: Item;
      now: Item;
      what: What[];
      fromDay: Id | null;
    };
export type DayChange = {
  id: Id;
  kind: 'added' | 'removed' | 'changed';
  now: Day | null;
  was: Day | null;
  at: number;
  /** The day's own name, note, or being a rest day. */
  own: ('title' | 'note' | 'kind' | 'order')[];
  items: ItemChange[];
  /** The same exercises in another order. */
  reordered: boolean;
};

const range = (a: Range | null, b: Range | null) =>
  a?.min === b?.min && a?.max === b?.max;
export function whatChanged(was: Item, now: Item): What[] {
  if (was === now) return [];
  const out: What[] = [];
  if (was.ex !== now.ex) out.push('ex');
  if (working(was) !== working(now)) out.push('sets');
  if (warmups(was) !== warmups(now)) out.push('warm');
  if (!range(was.reps, now.reps) || !range(was.seconds, now.seconds))
    out.push('reps');
  if (String(rirOf(was)) !== String(rirOf(now))) out.push('rir');
  if (was.rest !== now.rest) out.push('rest');
  if (was.note !== now.note) out.push('note');
  if (was.alts.join() !== now.alts.join()) out.push('alts');
  const loads = (i: Item) =>
    JSON.stringify(
      i.sets
        .filter((s) => s.kind === 'working')
        .map((s) => [s.load, s.reps ?? null]),
    );
  if (working(was) === working(now) && loads(was) !== loads(now))
    out.push('load');
  if ((was.tempo?.join() ?? '') !== (now.tempo?.join() ?? ''))
    out.push('tempo');
  if (
    JSON.stringify(was.technique ?? null) !==
    JSON.stringify(now.technique ?? null)
  )
    out.push('technique');
  if ((was.perSide ?? null) !== (now.perSide ?? null)) out.push('side');
  if (Boolean(was.group) !== Boolean(now.group)) out.push('group');
  return out;
}

export function diffPrograms(was: Program, now: Program): DayChange[] {
  const wasDay = new Map(was.days.map((d, i) => [d.id, { d, i }]));
  const nowDay = new Map(now.days.map((d, i) => [d.id, { d, i }]));
  const wasItem = new Map(
    was.days.flatMap((d) =>
      d.items.map((x) => [x.id, { x, day: d.id }] as const),
    ),
  );
  const nowIds = new Set(now.days.flatMap((d) => d.items.map((x) => x.id)));
  const kept = now.days.filter((d) => wasDay.has(d.id)).map((d) => d.id);
  const before = was.days.filter((d) => nowDay.has(d.id)).map((d) => d.id);
  const out: DayChange[] = [];
  now.days.forEach((day, at) => {
    const old = wasDay.get(day.id)?.d ?? null;
    const items: ItemChange[] = [];
    day.items.forEach((x, index) => {
      const o = wasItem.get(x.id);
      if (!o)
        return void items.push({ kind: 'added', id: x.id, now: x, index });
      const what = whatChanged(o.x, x);
      const moved = o.day !== day.id;
      if (moved) what.push('day');
      if (what.length)
        items.push({
          kind: 'changed',
          id: x.id,
          was: o.x,
          now: x,
          what,
          fromDay: moved ? o.day : null,
        });
    });
    old?.items.forEach((x, index) => {
      if (!nowIds.has(x.id))
        items.push({ kind: 'removed', id: x.id, was: x, index });
    });
    const own: DayChange['own'] = [];
    if (old) {
      if (old.title !== day.title) own.push('title');
      if (old.note !== day.note) own.push('note');
      if (old.kind !== day.kind) own.push('kind');
      if (kept.indexOf(day.id) !== before.indexOf(day.id)) own.push('order');
    }
    const same = (d: Day) =>
      d.items
        .map((x) => x.id)
        .filter((id) => nowIds.has(id) && wasItem.has(id));
    const stay = new Set(day.items.map((x) => x.id));
    const oldOrder = old ? same(old).filter((id) => stay.has(id)) : [];
    const oldSet = new Set(oldOrder);
    const reordered =
      oldOrder.join() !==
      day.items
        .map((x) => x.id)
        .filter((id) => oldSet.has(id))
        .join();
    if (!old || own.length || items.length || reordered)
      out.push({
        id: day.id,
        kind: old ? 'changed' : 'added',
        now: day,
        was: old,
        at,
        own,
        items,
        reordered,
      });
  });
  was.days.forEach((day, at) => {
    if (!nowDay.has(day.id))
      out.push({
        id: day.id,
        kind: 'removed',
        now: null,
        was: day,
        at,
        own: [],
        items: [],
        reordered: false,
      });
  });
  return out.sort((a, b) => a.at - b.at || (a.kind === 'removed' ? 1 : -1));
}
/** How many things a coach would say changed. */
export const countChanges = (days: readonly DayChange[]) =>
  days.reduce(
    (n, d) =>
      n +
      (d.kind === 'changed'
        ? d.items.length + d.own.length + (d.reordered ? 1 : 0)
        : 1),
    0,
  );

/** Puts one exercise back as it was. */
export function putBack(
  was: Program,
  now: Program,
  c: ItemChange,
  dayId: Id,
): Program {
  if (c.kind === 'added')
    return {
      ...now,
      days: now.days.map((d) =>
        d.items.some((x) => x.id === c.id)
          ? { ...d, items: d.items.filter((x) => x.id !== c.id) }
          : d,
      ),
    };
  const home = c.kind === 'changed' && c.fromDay ? c.fromDay : dayId;
  const old = was.days.find((d) => d.items.some((x) => x.id === c.id));
  const index = old?.items.findIndex((x) => x.id === c.id) ?? 0;
  if (c.kind === 'changed' && !c.fromDay)
    return {
      ...now,
      days: now.days.map((d) => ({
        ...d,
        items: d.items.map((x) => (x.id === c.id ? c.was : x)),
      })),
    };
  if (!now.days.some((d) => d.id === home && d.kind === 'session')) return now;
  return {
    ...now,
    days: now.days.map((d) => {
      const rest = d.items.filter((x) => x.id !== c.id);
      return d.id === home
        ? {
            ...d,
            items: [...rest.slice(0, index), c.was, ...rest.slice(index)],
          }
        : rest.length === d.items.length
          ? d
          : { ...d, items: rest };
    }),
  };
}

/* ---- before publishing ---- */
export type Stop = {
  kind: 'no_days' | 'empty_day' | 'intake' | 'subscription';
  dayId?: Id;
};
export type Look = { kind: 'no_sets' | 'no_reps' | 'no_rest'; ids: Id[] };
/** What the publish rule refuses, and what a coach would probably want to see first. */
export function checkProgram(p: Program): { stops: Stop[]; looks: Look[] } {
  const stops: Stop[] = [];
  const sessions = p.days.filter((d) => d.kind === 'session');
  if (!sessions.length) stops.push({ kind: 'no_days' });
  for (const d of sessions)
    if (!d.items.length) stops.push({ kind: 'empty_day', dayId: d.id });
  const all = sessions.flatMap((d) => d.items);
  const looks: Look[] = [
    {
      kind: 'no_sets' as const,
      ids: all.filter((i) => !working(i)).map((i) => i.id),
    },
    {
      kind: 'no_reps' as const,
      ids: all
        .filter((i) => working(i) && !i.reps && !i.seconds)
        .map((i) => i.id),
    },
    {
      kind: 'no_rest' as const,
      ids: all.filter((i) => working(i) && i.rest === null).map((i) => i.id),
    },
  ].filter((l) => l.ids.length);
  return { stops, looks };
}
