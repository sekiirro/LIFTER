/** What the database says about a client, checked field by field, as the page's own model. Anything unreadable makes the whole file unreadable. */
import { parseLook } from '../../../lib/platform-owner/look';
import {
  LIVES,
  named,
  settle,
  type Asked,
  type Bi,
  type Checkin,
  type Client,
  type Life,
  type Metric,
  type Past,
  type Person,
  type Reading,
  type ReadingPage,
  type Term,
  type TermPage,
} from './model';

export type Raw = Record<string, unknown>;
export const rec = (v: unknown): Raw =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {};
export const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.map(rec) : []);
export const str = (v: unknown): string | null =>
  typeof v === 'string' && v !== '' ? v : null;
const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;
const day = (v: unknown): string | null =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null;
class Unreadable extends Error {}
const must = <T>(v: T | null | undefined, what: string): T => {
  if (v === null || v === undefined) throw new Unreadable(what);
  return v;
};
/** Words in both languages; one that is missing borrows the other. */
export function bi(v: unknown): Bi | null {
  if (typeof v === 'string') return v.trim() ? { en: v, ar: v } : null;
  const o = rec(v),
    en = str(o.en),
    ar = str(o.ar);
  return en || ar ? { en: en ?? ar!, ar: ar ?? en! } : null;
}

export function weeksFrom(v: unknown): Omit<Checkin, 'k'>[] {
  return list(v).map((w) => ({
    id: must(str(w.id), 'week'),
    on: must(day(w.on), 'week.on'),
    until: str(w.until),
    sent: str(w.sent),
    due: str(w.due),
    seen: str(w.seen),
    by: str(w.by),
    mark:
      w.mark === 'reported' || w.mark === 'confirmed' || w.mark === 'rejected'
        ? w.mark
        : null,
    why: str(w.why),
    open: w.open === true,
  }));
}
export function termFrom(t: Raw): Omit<Term, 'cells' | 'checkins'> {
  const p = rec(t.pack);
  return {
    id: must(str(t.id), 'term'),
    how: t.how === 'renewal' || t.how === 'upgrade' ? t.how : 'first',
    pack: {
      id: must(str(p.id), 'pack'),
      version: must(str(p.version), 'pack.version'),
      name: must(str(p.name), 'pack.name'),
      days: must(num(p.days), 'pack.days'),
      tier: num(p.tier),
    },
    was: list(t.was).map((w) => ({
      name: str(w.name) ?? '',
      on: must(day(w.on), 'was.on'),
      ...(w.smaller === true ? { smaller: true as const } : {}),
    })),
    start: day(t.start),
    end: day(t.end),
    contract: day(t.contract),
    minor: must(num(t.price), 'price'),
    cur: must(str(t.cur), 'cur'),
    payments: list(t.payments).map((x) => ({
      id: must(str(x.id), 'payment'),
      due: day(x.due),
      paid: day(x.paid),
      booked: day(x.booked),
      minor: must(num(x.minor), 'payment.minor'),
      n: num(x.n) ?? 1,
      of: num(x.of) ?? 1,
      back: num(x.back) ?? 0,
      ...(x.upgrade === true ? { upgrade: true } : {}),
    })),
    freezes: list(t.freezes).map((f) => ({
      id: must(str(f.id), 'freeze'),
      on: must(day(f.on), 'freeze.on'),
      days: must(num(f.days), 'freeze.days'),
      held: must(num(f.held), 'freeze.held'),
      stopped: day(f.stopped),
      removed: f.removed === true,
    })),
  };
}
const unitOf = (r: Raw): Bi => {
  const en = str(r.unit_en),
    ar = str(r.unit_ar);
  return { en: en ?? ar ?? '', ar: ar ?? en ?? '' };
};
const readingFrom = (r: Raw): Reading => ({
  id: must(str(r.id), 'reading'),
  on: must(day(r.on), 'reading.on'),
  value: must(num(r.value), 'reading.value'),
  from: r.from === 'manual' ? 'manual' : 'checkin',
  by: str(r.by),
  week: str(r.week),
  stamp: must(str(r.stamp), 'reading.stamp'),
  was: list(r.was).map((w) => ({
    value: must(num(w.value), 'was'),
    at: must(str(w.at), 'was.at'),
    by: str(w.by),
  })),
});
const whole = (v: unknown) => Math.max(0, Math.trunc(num(v) ?? 0));
const pastFrom = (v: unknown, here: number): Past => {
  const p = rec(v);
  return {
    terms: whole(p.terms),
    count: num(p.count) ?? here,
    since: day(p.since),
    money: list(p.money).map((m) => ({
      cur: must(str(m.cur), 'past.cur'),
      minor: must(num(m.minor), 'past.minor'),
    })),
    pays: whole(p.pays),
    reviews: whole(p.reviews),
    ice: (Array.isArray(p.ice) ? p.ice : []).flatMap((x: unknown) =>
      Array.isArray(x) && day(x[0]) && num(x[1])
        ? [[day(x[0])!, num(x[1])!] as [string, number]]
        : [],
    ),
    readings: day(p.readings),
  };
};
const checked = <T>(what: string, f: () => T): T | null => {
  try {
    return f();
  } catch (e) {
    if (!(e instanceof Unreadable)) throw e;
    console.error(`${what} unreadable:`, e.message);
    return null;
  }
};
export const termPageFrom = (raw: unknown): TermPage | null =>
  checked('older subscriptions', () => {
    const p = rec(raw);
    return p.status === 'ok'
      ? {
          terms: list(p.terms).map(termFrom),
          weeks: weeksFrom(p.weeks),
          more: whole(p.more),
          at: str(p.at),
        }
      : null;
  });
export const readingPageFrom = (raw: unknown): ReadingPage | null =>
  checked('older readings', () => {
    const p = rec(raw);
    if (p.status !== 'ok') return null;
    const points: Record<string, Reading[]> = {};
    for (const r of list(p.readings))
      (points[must(str(r.type), 'reading.type')] ??= []).push(readingFrom(r));
    return { points, from: day(p.from) };
  });
/** Everything that comes with the file itself. Goal, plans, notes and forms are read beside it and laid on top. */
export function clientFrom(
  raw: unknown,
  me: string,
  more: Pick<
    Client,
    | 'goal'
    | 'near'
    | 'notes'
    | 'moreNotes'
    | 'notesFailed'
    | 'workout'
    | 'nutrition'
    | 'plansFailed'
    | 'intake'
    | 'events'
    | 'sub'
  >,
): Client | null {
  try {
    const f = rec(raw),
      c = rec(f.client);
    if (f.status !== 'ok') return null;
    const people: Record<string, Person> = {};
    for (const [id, v] of Object.entries(rec(f.people))) {
      const p = rec(v);
      people[id] = {
        id,
        name: str(p.name) ?? '—',
        role: str(p.role) ?? '',
        look: parseLook(p.look),
        here: p.here === true,
      };
    }
    const readings = list(f.readings),
      kinds = rec(f.kinds),
      wanted = list(f.asked);
    const types = [
      ...new Set([
        ...wanted.map((a) => must(str(a.type), 'asked')),
        ...readings.map((r) => must(str(r.type), 'reading.type')),
      ]),
    ];
    const said = named(types),
      words = (t: string): Bi =>
        said[t]!.name ??
        bi(wanted.find((a) => a.type === t)?.label) ??
        bi(rec(kinds[t]).label) ?? {
          en: t,
          ar: t,
        };
    const metrics: Metric[] = types.flatMap((t) => {
      const mine = readings.filter((r) => r.type === t);
      if (!mine.length) return [];
      return [
        {
          key: said[t]!.key,
          hue: said[t]!.hue,
          type: t,
          name: words(t),
          unit: unitOf(rec(kinds[t])),
          points: mine.map(readingFrom),
        },
      ];
    });
    const order = (k: string) =>
      ['weight', 'waist', 'hips', 'chest', 'arm', 'thigh'].indexOf(k) + 1 || 99;
    metrics.sort((a, b) => order(a.key) - order(b.key));
    const asked: Asked[] = wanted.map((a) => {
      const t = a.type as string;
      return {
        key: said[t]!.key,
        hue: said[t]!.hue,
        type: t,
        name: words(t),
        unit: unitOf(a),
        min: num(a.min),
        max: num(a.max),
      };
    });
    const life = LIVES.includes(f.life as Life) ? (f.life as Life) : 'other',
      refund = rec(f.refund);
    return settle({
      ...more,
      id: must(str(c.id), 'id'),
      ws: must(str(c.ws), 'ws'),
      wsName: str(c.ws_name) ?? '',
      name: must(str(c.name), 'name'),
      username: str(c.username),
      telegram: str(c.telegram)?.replace(/^@/, '') ?? null,
      code: str(c.code) ?? '',
      joined: must(day(c.joined), 'joined'),
      now: Date.parse(must(str(f.now), 'now')),
      today: must(day(f.today), 'today'),
      life,
      approved: c.approval === 'approved',
      closed: c.closed === true,
      me,
      coach: str(f.coach),
      people,
      from: day(f.from),
      terms: list(f.terms).map(termFrom),
      past: pastFrom(f.past, list(f.terms).length),
      weeks: weeksFrom(f.weeks),
      metrics,
      asked,
      twins: list(f.twins).map((t) => ({
        id: must(str(t.id), 'twin'),
        ws: must(str(t.ws), 'twin.ws'),
        wsName: str(t.ws_name) ?? '',
        username: str(t.username),
      })),
      refund: day(refund.on)
        ? {
            on: day(refund.on)!,
            minor: num(refund.minor) ?? 0,
            cur: str(refund.cur) ?? '',
          }
        : null,
    });
  } catch (e) {
    if (e instanceof Unreadable) {
      console.error('client file unreadable:', e.message);
      return null;
    }
    throw e;
  }
}
