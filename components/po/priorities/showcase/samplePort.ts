/** Answers for the sample as the server would: narrowed, counted and cut over everything that waits, never over what is shown. */
import { zoneOf } from '../owner/Spread';
import { FIRST, PAGE, type Board, type BoardPort } from '../owner/store';
import { DAY, personOf, type Item, type Person, type Row } from '../model';
import { cairoDay } from '../parts';
import { sampleFor, type Scene } from './ownerSamples';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Settled and read in this tab, for as long as it lives. */
const done = new Map<string, Set<string>>();
const read = new Map<string, Set<string>>();
const of = (map: Map<string, Set<string>>, ws: string) => {
  const had = map.get(ws) ?? new Set<string>();
  map.set(ws, had);
  return had;
};
export const settle = (ws: string, id: string) => of(done, ws).add(id);

const plain = (s: string) =>
  s.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');

export function samplePort(
  ws: string,
  scene: Scene,
  now: number,
  base: string,
): BoardPort & { first: Board } {
  const all = sampleFor(ws, scene, now, base);
  const gone = of(done, ws);
  const seen = of(read, ws);
  const fresh = (p: { fresh?: boolean; event?: string }) =>
    !!p.fresh && !seen.has(p.event ?? '');
  const matches = (
    p: Pick<Person | Row, 'id' | 'name' | 'handle' | 'fresh' | 'event'>,
    q: { search: string; fresh: boolean },
  ) =>
    !gone.has(p.id) &&
    (!q.fresh || fresh(p)) &&
    (!q.search ||
      plain(`${p.name} ${p.handle ?? ''}`).includes(plain(q.search)));
  const cut = (i: Item, q: { search: string; fresh: boolean }): Item | null => {
    if ('rows' in i) {
      const rows = i.rows
        .filter((r) => matches(r, q))
        .map((r) => ({ ...r, fresh: fresh(r) }));
      const owed = new Map<string, bigint>();
      for (const r of rows)
        owed.set(r.currency, (owed.get(r.currency) ?? 0n) + BigInt(r.minor));
      return rows.length
        ? ({
            ...i,
            rows: rows.toSorted((a, b) => b.days - a.days).slice(0, FIRST),
            n: rows.length,
            fresh: rows.filter((r) => r.fresh).length,
            since: now - Math.max(...rows.map((r) => r.days)) * DAY,
            owed: [...owed].map(([currency, minor]) => ({
              currency,
              minor: String(minor),
            })),
          } as Item)
        : null;
    }
    if (!('people' in i) || i.kind === 'smaller') return i;
    const people = i.people
      .filter((p) => matches(p, q))
      .map((p) => ({ ...p, fresh: fresh(p) }));
    if (!people.length) return null;
    const common = {
      n: people.length,
      fresh: people.filter((p) => p.fresh).length,
      people: people.slice(0, FIRST),
    };
    if (i.kind === 'ending')
      return {
        ...i,
        ...common,
        days: i.days.map((d) => ({
          ...d,
          n: people.filter((p) => cairoDay(p.at!) === d.day).length,
        })),
      };
    const spread = Array.from({ length: 31 }, () => 0);
    for (const p of people)
      spread[Math.min(30, Math.floor((now - p.at!) / DAY))]! += 1;
    return { ...i, ...common, since: people[0]!.at, spread };
  };
  const full = { search: '', fresh: false };
  const board = (q: {
    search: string;
    fresh: boolean;
    item?: string;
  }): Board => {
    const rows = all.items.flatMap((i) => {
      const got = cut(i, q);
      return got
        ? [
            scene === 'part' && got.key === 'checkin:c0' && !healed
              ? { ...got, broken: true }
              : got,
          ]
        : [];
    });
    const where = q.item
      ? all.items
          .flatMap((i) =>
            'rows' in i
              ? i.rows.map((r) => ({ key: i.key, person: personOf(r, now) }))
              : 'people' in i && i.kind !== 'smaller'
                ? i.people.map((person) => ({ key: i.key, person }))
                : [],
          )
          .find(
            ({ person: p }) =>
              (p.event === q.item || p.id === q.item) && !gone.has(p.id),
          )
      : undefined;
    return {
      asOf: now,
      rows,
      coaches: [...all.coaches.values()],
      fresh: all.items.reduce(
        (n, i) => n + (cut(i, { ...full, search: q.search })?.fresh ?? 0),
        0,
      ),
      ...(q.item ? { asked: where ?? null } : {}),
    };
  };
  let healed = false;
  let asked = 0;
  return {
    first: board(full),
    board: async (q) => {
      asked++;
      await wait(scene === 'loading' ? 60_000 : scene === 'slow' ? 2200 : 260);
      if (scene === 'failed' && asked < 2) return null;
      if (scene === 'stale' && asked < 2) return null;
      if (scene === 'deaf' && (q.search || q.fresh) && asked < 3) return null;
      if (scene === 'part') healed = true;
      return board(q);
    },
    people: async ({ row, part, skip, ...q }) => {
      await wait(scene === 'slow' ? 1800 : 320);
      if (scene === 'deaf') return null;
      const i = all.items.find((x) => x.key === row);
      const list =
        i && 'rows' in i
          ? i.rows
              .toSorted((a, b) => b.days - a.days)
              .map((r) => personOf(r, now))
          : i && 'people' in i && i.kind !== 'smaller'
            ? i.people
            : [];
      return list
        .filter((p) => matches(p, q))
        .filter((p) =>
          part === 'all'
            ? true
            : part.startsWith('z')
              ? zoneOf((now - p.at!) / DAY) === Number(part.slice(1))
              : cairoDay(p.at!) === part.slice(1),
        )
        .slice(skip, skip + PAGE)
        .map((p) => ({ ...p, fresh: fresh(p) }));
    },
    read: async (events) => {
      await wait(80);
      for (const e of events) seen.add(e);
      return true;
    },
    hrefOf: (i) => `${base}/list?workspace=${ws}&kind=${i.kind}&who=${i.ws}`,
  };
}
