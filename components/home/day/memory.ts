/**
 * What outlives the page. Leaving Home takes it off the screen, so what was chosen and what was sent without an answer live
 * here, for one account in one gym. Request keys also survive a reload: the same wish always has the same key, or an answer
 * that got lost could be recorded twice.
 */
import type { Item } from './model';

export type Sent = { item: Item; on: string };
export type Kept = {
  /** Which coach, which day, which package, and the day chosen for somebody. */
  notes: Map<string, string>;
  /** What was sent and never answered. It is asked again before anything else can be done with it. */
  unheard: Map<string, Sent>;
  /** Settled from here. A page that comes back from the browser's memory may still list them. */
  settled: Set<string>;
  /** Whom to stand on when the page opens again; taking it forgets it. */
  leave(id: string): void;
  back(): string | null;
  keyFor(item: Item, on: string): string;
};

/** One thing in one version: an instalment that was opened again after a correction is another one. */
export const thing = (i: Item) => `${i.id}:${i.pay?.revision ?? ''}`;
/** The same person, amount, version and day is the same wish. */
export const wish = (i: Item, on: string) =>
  [i.kind, i.id, i.amountMinor, i.currency, i.pay?.revision ?? '', on].join(
    ':',
  );

const all = new Map<string, Kept>();
export function recall(
  who: string,
  gym: string,
  make: () => string = () => crypto.randomUUID(),
): Kept {
  const name = `wo-home:${who}:${gym}`;
  const had = all.get(name);
  if (had) return had;
  const store = () => {
    try {
      return typeof window === 'undefined' ? null : window.sessionStorage;
    } catch {
      return null;
    }
  };
  let keys: Record<string, string> | null = null;
  const read = () => {
    if (keys) return keys;
    try {
      const x: unknown = JSON.parse(store()?.getItem(name) ?? '{}');
      keys =
        x && typeof x === 'object' && !Array.isArray(x)
          ? (x as Record<string, string>)
          : {};
    } catch {
      keys = {};
    }
    return keys;
  };
  let last: string | null = null;
  const kept: Kept = {
    notes: new Map(),
    unheard: new Map(),
    settled: new Set(),
    leave(id) {
      last = id;
    },
    back() {
      const id = last;
      last = null;
      return id;
    },
    keyFor(item, on) {
      const id = wish(item, on);
      const known = read();
      const key = known[id];
      if (typeof key === 'string' && key) return key;
      const fresh = make();
      known[id] = fresh;
      try {
        store()?.setItem(name, JSON.stringify(known));
      } catch {
        /* Without storage the key still lives as long as this tab. */
      }
      return fresh;
    },
  };
  /* On the server every request starts empty; nothing of one person may be there for the next. */
  if (typeof window !== 'undefined') all.set(name, kept);
  return kept;
}
/** For tests: as after a reload. */
export const forget = () => all.clear();
