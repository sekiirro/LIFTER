/** The coach's server, invented for the preview: it can be slow, lose a reply, or say that somebody was first.
 *  `?case=` picks what goes wrong. Nothing here leaves the browser; food requests live in this tab's own storage. */
import { sheetOf } from './sheets';
import { ASKS, type Ask } from './food-data';
import { amountOf } from '../portion';
import { LIBRARY } from './library';
import { changeMain, type Place } from '../order';
import type {
  AskRow,
  Band,
  CheckinPort,
  Closed,
  Detail,
  FoodPage,
  FoodPort,
  Page,
  Pick,
  Query,
  Row,
  Saving,
} from '../port';
import { BUSY, crowd, EDGE } from './people';
import { fold } from '../say';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const urgent = (a: Row, b: Row) => (a.due ?? 1e9) - (b.due ?? 1e9);

export function checkinServer(kase: string): CheckinPort {
  const all = (
    kase === 'edge'
      ? EDGE
      : kase === 'late'
        ? crowd(200, true)
        : kase === 'calm'
          ? BUSY.filter((r) => (r.due ?? 0) > 0)
          : kase === 'one'
            ? BUSY.slice(5, 6)
            : kase === 'colleagues'
              ? BUSY.filter((r) => !r.mine)
              : kase === 'empty'
                ? []
                : [...BUSY]
  ).toSorted(urgent);
  const done = new Set<string>();
  let trouble = kase,
    reads = 0;
  const count = (rows: Row[]) => {
    const n: Record<Band, number> = { late: 0, today: 0, later: 0, none: 0 };
    for (const r of rows) n[r.band]++;
    return n;
  };
  const page = (q: Query): Page => {
    const open = all.filter((r) => !done.has(r.id)),
      mine = open.filter((r) => r.mine),
      f = fold(q.find),
      hit = (q.mine ? mine : open).filter(
        (r) => !f || fold(`${r.name} ${r.telegram ?? ''}`).includes(f),
      );
    return {
      rows: hit.slice(0, q.take),
      total: hit.length,
      totals: { gym: open.length, mine: mine.length, ...count(hit) },
    };
  };
  return {
    page,
    async read(q) {
      await wait(kase === 'slow' ? 2600 : q.find ? 160 : 60);
      if (kase === 'failed' && reads++ < 1) throw new Error('unread');
      return page(q);
    },
    async one(id) {
      return (
        all.find((r) => r.id === id && !done.has(id)) ?? {
          ended: done.has(id) ? 'done' : 'gone',
          client: null,
        }
      );
    },
    async open(r) {
      await wait(kase === 'slow' ? 2200 : 240);
      if (trouble === 'unread') {
        trouble = '';
        throw new Error('unread');
      }
      return sheetOf(r.id, r.week ?? 1);
    },
    async review({ id, cover }) {
      await wait(kase === 'slow' ? 1800 : 380);
      if (trouble === 'lost') {
        trouble = '';
        done.add(id);
        throw new Error('no reply');
      }
      if (trouble === 'failed-review') {
        trouble = '';
        return { how: 'failed' };
      }
      if (trouble === 'denied') return { how: 'denied' };
      done.add(id);
      if (trouble === 'taken') {
        trouble = '';
        return { how: 'taken' };
      }
      return {
        how: 'done',
        ...(cover
          ? {
              cover:
                kase === 'held'
                  ? { status: 'held', points: 0, reason: 'waiting_for_check' }
                  : kase === 'uncounted'
                    ? {
                        status: 'none',
                        points: 0,
                        reason: 'no_responsible_coach',
                      }
                    : { status: 'earned', points: 0.5 },
            }
          : {}),
      };
    },
    async state(id) {
      await wait(500);
      if (kase === 'unsure' && trouble === 'unsure') {
        trouble = '';
        throw new Error('no reply');
      }
      return done.has(id) ? 'done' : 'open';
    },
  };
}

/* ── food requests ── */
type Saved = Omit<Pick, 'food'> & { food: string };
type FoodState = {
  /** By request. The seed's own drafts count until something is written here. */
  pick: Record<string, Saved | null>;
  closed: Record<string, Closed>;
  trouble: string;
};
const KEY = 'tp-desk-food-2';
const store = {
  get(kase: string): FoodState {
    const fresh: FoodState = { pick: {}, closed: {}, trouble: kase };
    if (typeof window === 'undefined') return fresh;
    try {
      return (
        (JSON.parse(
          sessionStorage.getItem(`${KEY}:${kase}`) ?? 'null',
        ) as FoodState | null) ?? fresh
      );
    } catch {
      return fresh;
    }
  },
  put: (kase: string, s: FoodState) =>
    sessionStorage.setItem(`${KEY}:${kase}`, JSON.stringify(s)),
};
export function foodServer(kase: string): FoodPort {
  let reads = 0;
  const base =
    kase === 'empty'
      ? []
      : kase === 'one'
        ? ASKS.slice(1, 2)
        : kase === 'colleagues'
          ? ASKS.filter((a) => !a.mine)
          : kase === 'many'
            ? Array.from({ length: 100 }, (_, i) => ({
                ...ASKS[i % ASKS.length]!,
                id: `${ASKS[i % ASKS.length]!.id}${i || ''}`,
                age: 6000 - i * 55,
              }))
            : kase === 'busy' || !kase
              ? ASKS.filter((a) => !a.edge)
              : ASKS;
  const all = [...base].sort((a, b) => b.age - a.age);
  const nowOf = (a: Ask): Place | null => (a.since ? a.since.now : a.asked);
  const draftOf = (a: Ask, s = store.get(kase)): Detail['draft'] => {
    const saved = s.pick[a.id];
    if (saved === undefined)
      return a.draft ? (kase === 'nodraft' ? 'unknown' : a.draft) : null;
    const now = nowOf(a),
      food = saved && LIBRARY.find((f) => f.id === saved.food),
      next = now && food && changeMain(now, food, saved.q, saved.keepOld);
    return next && next !== 'same' ? next : null;
  };
  const row = (a: Ask, s = store.get(kase)): AskRow => ({
    id: a.id,
    name: a.name,
    mine: a.mine,
    look: a.look,
    telegram: a.telegram,
    phone: a.phone,
    age: a.age,
    meal: a.meal,
    day: a.day,
    text: a.text,
    food: a.asked.main.food.names,
    amount: amountOf(a.asked.main.food, a.asked.main.q),
    options: a.asked.options.length,
    prepared: !!draftOf(a, s),
    changed: a.since ? (a.since.now ? 'other' : 'gone') : null,
  });
  const page = (q: Query): FoodPage => {
    const s = store.get(kase),
      open = all.filter((a) => !s.closed[a.id]).map((a) => row(a, s)),
      mine = open.filter((a) => a.mine),
      f = fold(q.find),
      hit = (q.mine ? mine : open).filter(
        (a) => !f || fold(`${a.name} ${a.food.ar} ${a.food.en}`).includes(f),
      );
    return {
      rows: hit.slice(0, q.take),
      total: hit.length,
      gym: open.length,
      mine: mine.length,
    };
  };
  const change = (f: (s: FoodState) => void) => {
    const s = store.get(kase);
    f(s);
    store.put(kase, s);
  };
  const find = (id: string) => all.find((x) => x.id === id);
  return {
    page,
    foods: async () => LIBRARY,
    async read(q) {
      await wait(kase === 'slow' ? 2600 : q.find ? 160 : 60);
      if (kase === 'failed' && reads++ < 1) throw new Error('unread');
      return page(q);
    },
    async open(id) {
      await wait(kase === 'slow' ? 2200 : 180);
      const a = find(id),
        s = store.get(kase);
      if (!a || s.closed[id]) return 'closed';
      if (s.trouble === 'unopened') {
        change((x) => (x.trouble = ''));
        throw new Error('unread');
      }
      return {
        now: nowOf(a),
        draft: draftOf(a, s),
        note: a.note ?? null,
        total: a.total,
        others: a.others ?? 0,
        noValues: !!a.noValues,
      };
    },
    async state(id) {
      await wait(300);
      const s = store.get(kase),
        a = find(id);
      if (kase === 'unsure' && s.trouble === 'unsure') {
        change((x) => (x.trouble = ''));
        throw new Error('no reply');
      }
      const closed = s.closed[id] ?? null,
        draft = a ? draftOf(a, s) : null;
      return {
        closed,
        draft: !!draft,
        food:
          closed === 'published' && draft && draft !== 'unknown'
            ? {
                name: draft.main.food.names,
                amount: amountOf(draft.main.food, draft.main.q),
              }
            : null,
      };
    },
    async decline(id: string): Promise<'done' | 'taken'> {
      await wait(380);
      const s = store.get(kase);
      if (s.closed[id]) return s.closed[id] === 'declined' ? 'done' : 'taken';
      if (s.trouble === 'taken') {
        change((x) => ((x.trouble = ''), (x.closed[id] = 'published')));
        return 'taken';
      }
      if (s.trouble === 'lost') {
        change((x) => ((x.trouble = ''), (x.closed[id] = 'declined')));
        throw new Error('no reply');
      }
      change((x) => (x.closed[id] = 'declined'));
      return 'done';
    },
    /** `prepare_main_food_change`: writes the draft, never the plan. */
    async prepare(id: string, p: Pick): Promise<Saving> {
      await wait(kase === 'slow' ? 1800 : 420);
      const s = store.get(kase),
        a = find(id);
      if (!a || s.closed[id]) return { status: 'closed' };
      if (s.trouble === 'conflict') {
        change((x) => (x.trouble = ''));
        return { status: 'stale' };
      }
      const now = nowOf(a),
        next = now && changeMain(now, p.food, p.q, p.keepOld);
      if (!next || next === 'same') return { status: 'stale' };
      if ((next.out?.id ?? null) !== p.out) return { status: 'out' };
      const save = () =>
        change((x) => (x.pick[id] = { ...p, food: p.food.id }));
      if (s.trouble === 'lost-save') {
        change((x) => (x.trouble = ''));
        save();
        throw new Error('no reply');
      }
      save();
      return { status: 'prepared' };
    },
  };
}
