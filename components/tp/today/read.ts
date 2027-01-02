/**
 * The coach's reads as this page's day (T02-B's contract, R2 to R5, "Today as approved"). Anything not whole is null: a
 * number or a person is never guessed. A part that failed has no number, and the page says so.
 */
import { avatarOf } from '../../../lib/avatars/presets';
import {
  DAY,
  seats,
  zero,
  type Cal,
  type Counts,
  type Day,
  type Figure,
  type Finished,
  type Item,
  type Kind,
  type Owed,
  type Person,
} from './model';
import type { OwedPage, Page, Reading } from './port';
import { dateOn } from './words';

type Raw = Record<string, unknown>;
const raw = (x: unknown): Raw | null =>
  typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Raw) : null;
const num = (x: unknown): x is number =>
  typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
const text = (x: unknown): x is string => typeof x === 'string' && x !== '';
const pair = (x: unknown): { ar: string; en: string } | null => {
  const p = raw(x);
  const ar = p && (text(p.ar) ? p.ar : text(p.en) ? p.en : null);
  const en = p && (text(p.en) ? p.en : text(p.ar) ? p.ar : null);
  return ar && en ? { ar, en } : null;
};
class Broken extends Error {}
const need = <T>(x: T | null | undefined | false): T => {
  if (x === null || x === undefined || x === false) throw new Broken();
  return x;
};
const list = (x: unknown) => need(Array.isArray(x) && (x as unknown[]));
const safely = <T>(f: () => T): T | null => {
  try {
    return f();
  } catch (e) {
    if (e instanceof Broken) return null;
    throw e;
  }
};

/* ── time ── */
const parts = new Intl.DateTimeFormat('en-CA-u-ca-iso8601-nu-latn', {
  timeZone: 'Africa/Cairo',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});
/** The wall clock of Cairo at one instant, as if it were UTC. */
const wallMs = (ms: number) => {
  const p = Object.fromEntries(
    parts.formatToParts(ms).map((x) => [x.type, x.value]),
  );
  return Date.UTC(
    +p.year!,
    +p.month! - 1,
    +p.day!,
    +p.hour!,
    +p.minute!,
    +p.second!,
  );
};
const MIN = 60_000;
/** Minutes of the wall clock from the midnight that began today in Cairo. */
export function clockOf(asOf: string) {
  const at = Date.parse(asOf);
  if (!Number.isFinite(at)) throw new Broken();
  const now = wallMs(at);
  const midnight = Math.floor(now / (DAY * MIN)) * DAY * MIN;
  const minute = (iso: unknown) => {
    const ms = text(iso) ? Date.parse(iso) : NaN;
    if (!Number.isFinite(ms)) throw new Broken();
    return (wallMs(ms) - midnight) / MIN;
  };
  const offset = (ms: number) => Math.round((wallMs(ms) - ms) / MIN);
  /** Changes of summer time between the earliest time shown and a week ahead. */
  const shifts = (earliest: number): Cal['shifts'] => {
    const out: { at: number; by: number }[] = [];
    const first = at + (Math.max(earliest, -400 * DAY) - DAY) * MIN;
    for (let ms = first; ms < at + 9 * DAY * MIN; ms += DAY * MIN) {
      const by = offset(ms + DAY * MIN) - offset(ms);
      if (!by) continue;
      let a = ms;
      let b = ms + DAY * MIN;
      while (b - a > MIN) {
        const mid = Math.floor((a + b) / 2);
        if (offset(mid) === offset(ms)) a = mid;
        else b = mid;
      }
      /* The first minute after the change; going back, the hour that comes twice ends there. */
      out.push({
        at: (wallMs(b) - midnight) / MIN + (by < 0 ? -by : 0),
        by,
      });
    }
    return out.length ? out : undefined;
  };
  return {
    now: (now - midnight) / MIN,
    today: new Date(midnight).toISOString().slice(0, 10),
    minute,
    shifts,
    dayOf: (date: unknown) => {
      const ms = text(date) ? Date.parse(`${date}T00:00:00Z`) : NaN;
      if (!Number.isFinite(ms)) throw new Broken();
      return Math.round((ms - midnight) / (DAY * MIN));
    },
    /** The instant of a minute of the wall clock, for a question about one stretch of the day. */
    instant: (m: number) => {
      const wall = midnight + m * MIN;
      const guess = wall - offset(at) * MIN;
      return new Date(wall - offset(guess) * MIN).toISOString();
    },
  };
}
type Clock = ReturnType<typeof clockOf>;

/* ── people and tasks ── */
/* The ground behind a drawing says nothing; it only tells two people with the same drawing apart. */
const GROUNDS = [0, 3, 2, 5, 8, 1, 4, 10, 6, 7, 9];
export const groundOf = (id: string) => {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return GROUNDS[h % GROUNDS.length]!;
};
const person = (id: string, r: Raw): Person => ({
  id,
  name: need(text(r.name) && r.name),
  telegram: text(r.telegram) ? r.telegram : null,
  look: {
    ...avatarOf(text(r.drawing) ? r.drawing : null),
    ground: groundOf(id),
  },
});
const peopleFrom = (x: unknown): Record<string, Person> =>
  Object.fromEntries(
    Object.entries(need(raw(x))).map(([id, r]) => [
      id,
      person(id, need(raw(r))),
    ]),
  );
const KINDS = ['checkin', 'plan', 'food'] as const;
const kindOf = (x: unknown): Kind => need(KINDS.find((k) => k === x));

export function itemFrom(x: unknown, who: string, c: Clock): Item {
  const r = need(raw(x));
  const kind = kindOf(r.kind);
  const ref = need(text(r.ref) && r.ref);
  const base = {
    id: `${kind}:${ref}`,
    who,
    kind,
    from: c.minute(r.from ?? r.asked_at ?? r.sent_at),
    due:
      r.due_at === null || r.due_at === undefined ? null : c.minute(r.due_at),
    ...(r.fresh === true ? { fresh: true } : {}),
  };
  if (kind === 'checkin')
    return {
      ...base,
      ...(num(r.week)
        ? { week: r.week }
        : text(r.on)
          ? { on: dateOn({ today: c.today }, c.dayOf(r.on)) }
          : {}),
    };
  if (kind === 'plan') {
    const h = need(raw(r.halves));
    return {
      ...base,
      halves: { workout: h.workout === true, food: h.nutrition === true },
    };
  }
  const prepared = r.state === 'prepared' ? pair(r.prepared_food) : null;
  return {
    ...base,
    due: null,
    food: need(pair(r.food)),
    words: typeof r.request_text === 'string' ? r.request_text : '',
    plan: need(text(r.plan_id) && r.plan_id),
    ...(text(r.item_id) ? { row: r.item_id } : {}),
    ...(prepared ? { prepared } : {}),
  };
}
const doneFrom = (r: Raw, who: string, c: Clock): Finished => {
  const kind = kindOf(r.kind);
  return {
    id: `dn-${kind}:${need(text(r.ref) && r.ref)}`,
    who,
    kind,
    at: c.minute(r.at),
  };
};

/* ── the first screen ── */
const SOURCES = ['checkin', 'plan', 'food', 'done', 'owed'] as const;
export type FirstScreen = Day & { stamp: string };

/**
 * Always the whole first screen: how many clients wait counts each once over all kinds, so one part asked for alone could
 * not be added to the rest truthfully. `had` only lends the forms already on the page, which are a read of their own.
 */
export function dayFrom(x: unknown, had?: Day): FirstScreen | null {
  return safely(() => {
    const d = need(raw(x));
    if (d.status !== 'ok') throw new Broken();
    const stamp = need(text(d.as_of) && d.as_of);
    const c = clockOf(stamp);
    const sources = need(raw(d.sources));
    const bad = SOURCES.filter((s) => sources[s] !== 'ok');
    const people = peopleFrom(d.clients);
    const who = (id: unknown) => {
      const s = need(text(id) && id);
      need(people[s]);
      return s;
    };
    const items = new Map<string, Item>();
    const unseen: Record<string, number> = {};
    const add = (i: Item) => items.set(i.id, i);
    for (const p of list(d.people)) {
      const r = need(raw(p));
      const id = who(r.client);
      const more = list(r.more ?? []);
      add(itemFrom(r.lead, id, c));
      more.forEach((m) => add(itemFrom(m, id, c)));
      const others = Object.values(need(raw(r.others ?? {})));
      const beyond =
        others.reduce<number>((a, n) => a + need(num(n) && n), 0) - more.length;
      if (beyond > 0) unseen[id] = beyond;
    }
    const next = raw(d.next_due);
    if (next) add(itemFrom(next.item ?? next, who(next.client), c));
    const finished: Finished[] = [];
    if (d.marks !== null && d.marks !== undefined)
      for (const m of list(d.marks)) {
        const r = need(raw(m));
        if (r.state === 'done') finished.push(doneFrom(r, who(r.client), c));
        else add(itemFrom(r, who(r.client), c));
      }
    const hours =
      d.marks === null
        ? list(d.hours).map((h) => {
            const r = need(raw(h));
            return {
              open: need(num(r.open) && r.open),
              late: need(num(r.missed) && r.missed),
            };
          })
        : null;

    const totals = need(raw(d.totals));
    const cross = need(raw(totals.cross));
    const counts = (band: string): Counts => {
      const r = need(raw(cross[band]));
      const out = zero();
      for (const k of KINDS)
        /* A kind that failed has no number; `failed` says which. */
        if (r[k] !== null) out[k] = need(num(r[k]) && (r[k] as number));
        else if (!bad.includes(k) && !(band === 'done' && bad.includes('done')))
          throw new Broken();
      return out;
    };
    const plus = (a: Counts, b: Counts): Counts => ({
      checkin: a.checkin + b.checkin,
      plan: a.plan + b.plan,
      food: a.food + b.food,
    });
    const heads = need(raw(d.heads));
    /* Each is a count of different clients, so none can be worked out from the others. While a part is missing the server
       gives none; the page then says "at least" and speaks only of the people it shows. */
    const partial = bad.some((x) => x !== 'owed');
    const head = (k: string, f: Figure | null) =>
      heads[k] === null && partial
        ? seats([...items.values()], c.now, f, finished).length
        : need(num(heads[k]) && [heads[k] as number])[0]!;
    const day: FirstScreen = {
      stamp,
      now: c.now,
      cal: { today: c.today },
      people: {
        ...Object.fromEntries(
          (had?.owed ?? []).flatMap((o) =>
            had!.people[o.who] ? [[o.who, had!.people[o.who]!]] : [],
          ),
        ),
        ...people,
      },
      items: [...items.values()],
      unseen,
      finished,
      totals: {
        late: counts('late'),
        today: counts('today'),
        later: plus(counts('later'), counts('undated')),
        done: counts('done'),
      },
      heads: {
        all: head('open', null),
        late: head('late', 'late'),
        today: head('today', 'today'),
        later: head('ahead', 'later'),
        done: head('done', 'done'),
      },
      ...(hours
        ? {
            hours: {
              open: hours.map((h) => h.open),
              late: hours.map((h) => h.late),
            },
          }
        : {}),
      days: Array.from({ length: 7 }, (_, k) => ({ day: k + 1, n: 0 })),
      owed: had?.owed ?? [],
      owedTotal: num(d.owed) ? d.owed : (had?.owedTotal ?? 0),
      failed: bad,
    };
    for (const x of list(d.days)) {
      const r = need(raw(x));
      const at = day.days.find((k) => k.day === c.dayOf(r.day));
      if (at) at.n = need(num(r.count) && r.count);
    }
    const earliest = Math.min(
      0,
      ...day.items.flatMap((i) => [i.from, i.due ?? 0]),
    );
    const shifts = c.shifts(earliest);
    if (shifts) day.cal.shifts = shifts;
    return day;
  });
}

/* ── lists, forms, answers ── */
const FOCUS = {
  open: 'open',
  done_by_me: 'done',
  answered_by_other: 'answered',
  not_mine: 'not_mine',
  gone: 'gone',
} as const;
export function pageFrom(x: unknown, stamp: string): Page | null {
  return safely(() => {
    const d = need(raw(x));
    if (d.status !== 'ok') throw new Broken();
    const c = clockOf(stamp);
    const people = peopleFrom(d.clients);
    const items: Item[] = [];
    const finished: Finished[] = [];
    const owes: Record<string, number> = {};
    for (const row of list(d.rows)) {
      const r = need(raw(row));
      const id = need(text(r.client) && r.client);
      need(people[id]);
      /* By client: their first task of these bands, and what else they wait for. */
      if (r.lead) {
        items.push(itemFrom(r.lead, id, c));
        for (const m of list(r.more ?? [])) items.push(itemFrom(m, id, c));
        if (r.others)
          owes[id] = Object.values(need(raw(r.others))).reduce<number>(
            (a, n) => a + need(num(n) && n),
            1,
          );
      } else if (text(r.at)) finished.push(doneFrom(r, id, c));
      else items.push(itemFrom(r, id, c));
    }
    const focus = raw(d.focus)?.state;
    return {
      total: need(num(d.total) && d.total),
      matched: num(d.matched) ? d.matched : need(num(d.total) && d.total),
      items,
      finished,
      people,
      ...(Object.keys(owes).length ? { owes } : {}),
      next: text(d.next) ? d.next : null,
      ...(typeof focus === 'string' && focus in FOCUS
        ? { focus: FOCUS[focus as keyof typeof FOCUS] }
        : {}),
    };
  });
}

/** The forms come as their route gives them (lib/trainer-portal/coach-reads.ts); a failed read has no body at all. */
export function owedFrom(x: unknown, stamp: string): OwedPage | null {
  return safely(() => {
    const d = need(raw(x));
    const c = clockOf(stamp);
    const people: Record<string, Person> = {};
    const rows = list(d.rows).map((row): Owed => {
      const r = need(raw(row));
      const p = need(raw(r.client));
      const id = need(text(p.id) && p.id);
      people[id] = person(id, p);
      return {
        id: need(text(r.assignment) && r.assignment),
        who: id,
        form: pair(r.title) ?? { ar: 'استمارة', en: 'Form' },
        must: r.required === true,
        due: c.minute(r.deadlineAt),
      };
    });
    return {
      total: need(num(d.total) && d.total),
      rows,
      people,
      next: text(d.next) ? d.next : null,
    };
  });
}

export function readingFrom(x: unknown): Reading {
  const d = raw(x);
  const s = d?.status;
  if (s === 'not_permitted') return { status: 'denied' };
  if (s === 'answered' || s === 'gone') return { status: s };
  const answers =
    s === 'ok'
      ? safely(() =>
          list(d!.answers).map((row) => {
            const r = need(raw(row));
            const a =
              typeof r.a === 'number' ? String(r.a) : need(text(r.a) && r.a);
            return {
              q: need(pair(r.q)),
              a: r.cut === true ? `${a.trimEnd()}…` : a,
              ...(text(r.unit) ? { unit: r.unit } : {}),
              ...(text(r.delta) ? { delta: r.delta } : {}),
            };
          }),
        )
      : null;
  return answers ? { status: 'ok', answers } : { status: 'failed' };
}

/** The page's question in the words of the read. */
export function askOf(
  q: import('./port').Question,
  stamp: string,
): URLSearchParams {
  const c = clockOf(stamp);
  const out = new URLSearchParams();
  const bands: Record<Figure, string[]> = {
    late: ['late'],
    today: ['today'],
    later: ['later', 'undated'],
    done: ['done'],
  };
  out.set('bands', q.bands.flatMap((b) => bands[b]).join(','));
  out.set('by', q.by);
  if (q.kinds) out.set('kinds', q.kinds.join(','));
  if (q.span) {
    out.set('from', c.instant(q.span.from));
    out.set('to', c.instant(q.span.to));
  } else if (q.day !== undefined)
    out.set(
      'day',
      new Date(Date.parse(`${c.today}T00:00:00Z`) + q.day * DAY * MIN)
        .toISOString()
        .slice(0, 10),
    );
  if (q.search?.trim()) out.set('search', q.search.trim());
  if (q.after) out.set('after', q.after);
  if (q.focus) out.set('focus', q.focus);
  out.set('limit', String(q.limit ?? 30));
  return out;
}
