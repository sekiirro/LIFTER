import {
  bandOf,
  byNeed,
  count,
  DAY,
  seats,
  type Day,
  type Figure,
  type Item,
} from './model';
import type { TodayPort } from './port';
import { ANSWERS, ANSWERS_ELSE, CASES } from './samples';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const LIMIT = 30;

const hourly = (day: Day, from: number) => {
  const h = Math.floor(from / 60);
  return day.hours!.open[h]! + day.hours!.late[h]!;
};

/** The showcase's server: the same questions, answered from an invented day. */
export const samplePort: TodayPort = {
  live: false,
  to: null,
  /* The parts that failed come back from the sample, without what was finished meanwhile. */
  again: async (day, what) => {
    if (!what) return day;
    await wait(600);
    const full = CASES.busy();
    const gone = new Set(day.finished.map((f) => f.id));
    const items = [
      ...day.items,
      ...full.items.filter(
        (i) => (what as string[]).includes(i.kind) && !gone.has(`dn-${i.id}`),
      ),
    ];
    const finished = what.includes('done') ? full.finished : day.finished;
    const heads = (f: Figure | null) =>
      seats(items, day.now, f, finished).length;
    return {
      ...day,
      items,
      finished,
      totals: count(items, finished, day.now),
      failed: day.failed.filter((f) => !what.includes(f)),
      heads: {
        all: heads(null),
        late: heads('late'),
        today: heads('today'),
        later: heads('later'),
        done: finished.length,
      },
      days: day.days.map((d) => ({
        ...d,
        n: items.filter(
          (i) => i.due !== null && Math.floor(i.due / DAY) === d.day,
        ).length,
      })),
      ...(what.includes('owed')
        ? { owed: full.owed, owedTotal: full.owedTotal }
        : {}),
    };
  },
  preview: async (item) => {
    await wait(520);
    return {
      status: 'ok',
      answers: ANSWERS[item.who] ?? ANSWERS_ELSE,
    };
  },
  page: async (day, q) => {
    const start = Number(q.after ?? 0);
    const kindOk = (i: { kind: Item['kind'] }) =>
      !q.kinds || q.kinds.includes(i.kind);
    const nameOk = (who: string) =>
      day.people[who]!.name.toLowerCase().includes(
        (q.search ?? '').trim().toLowerCase(),
      );
    if (q.bands.includes('done')) {
      const all = day.finished
        .filter((f) => kindOk(f) && nameOk(f.who))
        .sort((a, b) => b.at - a.at);
      return {
        total: day.finished.filter(kindOk).length,
        matched: all.length,
        items: [],
        finished: all.slice(start, start + LIMIT),
        people: day.people,
        next: all.length > start + LIMIT ? String(start + LIMIT) : null,
      };
    }
    const own = day.items
      .filter(
        (i) =>
          kindOk(i) &&
          q.bands.includes(bandOf(i, day.now)) &&
          (q.day === undefined ||
            (i.due !== null && Math.floor(i.due / DAY) === q.day)) &&
          (!q.span || (i.due! >= q.span.from && i.due! < q.span.to)),
      )
      .sort(
        (a, b) => (a.due ?? Infinity) - (b.due ?? Infinity) || a.from - b.from,
      );
    const hits = own.filter((i) => nameOk(i.who));
    /* The invented day holds a first page only; pages beyond it repeat its people, so a long list can be walked. */
    const total =
      q.day !== undefined && q.day > 0 && !q.kinds
        ? day.days.find((d) => d.day === q.day)!.n
        : q.span && day.hours && !q.kinds
          ? hourly(day, q.span.from)
          : q.span || q.day !== undefined
            ? own.length
            : q.bands.reduce(
                (a, b) =>
                  a +
                  (['checkin', 'plan', 'food'] as const)
                    .filter((kind) => kindOk({ kind }))
                    .reduce((x, k) => x + day.totals[b][k], 0),
                0,
              );
    const size = q.search ? hits.length : Math.max(total, hits.length);
    const items = Array.from(
      { length: Math.max(0, Math.min(LIMIT, size - start)) },
      (_, n) => {
        const at = start + n;
        const i = hits[at % Math.max(1, hits.length)];
        return i && (at < hits.length ? i : { ...i, id: `${i.id}~${at}` });
      },
    ).filter((i): i is Item => !!i);
    return {
      total,
      matched: size,
      items,
      finished: [],
      people: day.people,
      next: size > start + LIMIT ? String(start + LIMIT) : null,
    };
  },
  owed: async (day: Day, after) => {
    const start = Number(after ?? 0);
    const all = byNeed(day.owed);
    const rows = Array.from(
      { length: Math.max(0, Math.min(LIMIT, day.owedTotal - start)) },
      (_, n) => {
        const o = all[(start + n) % all.length]!;
        return start + n < all.length
          ? o
          : { ...o, id: `${o.id}~${start + n}` };
      },
    );
    return {
      total: day.owedTotal,
      rows,
      people: day.people,
      next: day.owedTotal > start + LIMIT ? String(start + LIMIT) : null,
    };
  },
};
