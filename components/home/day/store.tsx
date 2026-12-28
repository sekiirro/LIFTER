'use client';

/**
 * What the first page remembers while you go and come back: which question is on, who was opened, who was settled. The numbers
 * are the server's: after a decision the page asks for them again and never adds money up by itself.
 */
import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { recall, thing, type Kept } from './memory';
import type { Answer, Day, Item, Money } from './model';

/** Who waits, and the month, as they are after a decision. A part that could not be read is left out. */
export type After = {
  you?: Day['you'];
  team?: Day['team'];
  money?: Money | null;
};
/** Where the page asks and answers. The portal gives the server's; the sample page gives invented ones. */
export type DayPort = {
  /** Everything again. null: still nothing. */
  again(): Promise<Day | null>;
  /** Records the first payment on a day and lets the person in. The same `key` never counts twice. */
  approve(item: Item, on: string, key: string): Promise<Answer>;
  /** Records one instalment of somebody who is already in. Another command than `approve`, with its own checks. */
  record(item: Item, on: string, key: string): Promise<Answer>;
  /** The same thing as it is now, or null when it no longer waits. */
  look(item: Item): Promise<Item | null>;
  /** What a decision changed. null: could not be read. */
  after(): Promise<After | null>;
  /** The frame counts again. Without it, the frame's own way. */
  count?(): void;
  /** The browser may bring back a page it kept. Is this one too old to be believed? */
  old?(first: Day): boolean;
};

/** The same day without the ones that are done. */
export function without(day: Day, done: ReadonlySet<string>): Day {
  if (!day.you || !done.size) return day;
  const gone = day.you.items.filter((i) => done.has(i.id));
  if (!gone.length) return day;
  const less = (kinds: readonly Item['kind'][]) =>
    gone.filter((i) => kinds.includes(i.kind)).length;
  return {
    ...day,
    you: {
      items: day.you.items.filter((i) => !done.has(i.id)),
      approvals: day.you.approvals - less(['approval']),
      payments: day.you.payments - less(['payment']),
      works: day.you.works - less(['checkin', 'plan', 'swap']),
    },
  };
}
/** What did not change stays the very same object, so nothing that shows it is drawn again. */
export function same<T>(was: T, now: T): T {
  if (Object.is(was, now)) return was;
  if (Array.isArray(was) && Array.isArray(now)) {
    const next = now.map((x, i) => (i < was.length ? same(was[i], x) : x));
    return (
      next.length === was.length && next.every((x, i) => x === was[i])
        ? was
        : next
    ) as T;
  }
  if (was && now && typeof was === 'object' && typeof now === 'object') {
    const a = was as Record<string, unknown>;
    const b = now as Record<string, unknown>;
    const next = Object.fromEntries(
      Object.entries(b).map(([k, v]) => [k, k in a ? same(a[k], v) : v]),
    );
    return (
      Object.keys(a).length === Object.keys(next).length &&
      Object.entries(next).every(([k, v]) => v === a[k])
        ? was
        : next
    ) as T;
  }
  return now;
}
/** The same people keep their objects, wherever in the list they stand now. */
function sameYou(was: Day['you'], now: Day['you']): Day['you'] {
  if (!was || !now) return now;
  const had = new Map(was.items.map((i) => [i.id, i]));
  return same(was, {
    ...now,
    items: now.items.map((i) => {
      const old = had.get(i.id);
      return old ? same(old, i) : i;
    }),
  });
}
/** Coming back to the window asks again, but not at every glance. */
const FRESH = 60_000;

function useMake(first: Day, port: DayPort, kept: Kept) {
  const [read, setRead] = useState(first);
  const [done, setDone] = useState<ReadonlySet<string>>(
    () =>
      new Set(
        first.you?.items
          .filter((i) => kept.settled.has(thing(i)))
          .map((i) => i.id),
      ),
  );
  /** A decision went through and the month could not be read after it. */
  const [behind, setBehind] = useState(false);
  const [asking, setAsking] = useState(false);
  const day = useMemo(() => without(read, done), [read, done]);
  const settle = useCallback(
    (items: readonly Item[]) => {
      for (const i of items) kept.settled.add(thing(i));
      setDone((d) => new Set([...d, ...items.map((i) => i.id)]));
    },
    [kept],
  );
  /** One thing as it is now, in place of what the page had. */
  const renew = useCallback((item: Item) => {
    setRead((d) =>
      d.you
        ? {
            ...d,
            you: {
              ...d.you,
              items: d.you.items.map((i) => (i.id === item.id ? item : i)),
            },
          }
        : d,
    );
  }, []);
  /** Only the last question is answered, and never one that was asked before a decision. */
  const asked = useRef(0);
  const at = useRef(0);
  useEffect(() => {
    at.current = Date.now();
  }, []);
  const again = useCallback(
    async (silent = false) => {
      const mine = ++asked.current;
      at.current = Date.now();
      if (!silent) setAsking(true);
      const next = await port.again().catch(() => null);
      if (mine !== asked.current) return;
      setAsking(false);
      /* A quiet question that failed says nothing: what is on the screen was true a minute ago. */
      if (!next || (silent && next.missing.length)) return;
      startTransition(() => {
        setRead((d) => ({
          ...(same(d, next) as Day),
          you: sameYou(d.you, next.you),
        }));
        setDone(new Set());
        setBehind(false);
      });
    },
    [port],
  );
  useEffect(() => {
    if (!port.old?.(first)) return;
    const x = setTimeout(() => void again(true));
    return () => clearTimeout(x);
    // Once, for the page as it was opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** What was decided is known to the server; now the page gets its numbers. `rest` lets the receipt be drawn first. */
  const after = useCallback(
    async (rest: number) => {
      const mine = ++asked.current;
      setAsking(false);
      const [next] = await Promise.all([
        port.after().catch(() => null),
        new Promise((r) => setTimeout(r, rest)),
      ]);
      if (mine !== asked.current) return;
      startTransition(() => {
        setRead((d) => ({
          ...d,
          you: next?.you ? sameYou(d.you, next.you) : d.you,
          team: next?.team ? same(d.team, next.team) : d.team,
          money: next?.money ? same(d.money, next.money) : d.money,
        }));
        /* The new list is without them already. */
        if (next?.you) setDone(new Set());
        setBehind(!next?.money);
      });
    },
    [port],
  );
  /** Has it been a while since the last answer? */
  const old = useCallback(() => Date.now() - at.current > FRESH, []);
  return useMemo(
    () => ({
      day,
      settle,
      renew,
      asking,
      behind,
      again,
      after,
      old,
      port,
      kept,
    }),
    [day, settle, renew, asking, behind, again, after, old, port, kept],
  );
}
export type DayStore = ReturnType<typeof useMake>;
const Ctx = createContext<DayStore | null>(null);
export const useDay = () => useContext(Ctx)!;
export function DayProvider({
  first,
  port,
  who,
  children,
}: {
  first: Day;
  port: DayPort;
  /** The account the page was opened with. What is kept is never another one's. */
  who: string;
  children: ReactNode;
}) {
  const kept = useMemo(() => recall(who, first.gym.id), [who, first.gym.id]);
  return (
    <Ctx.Provider value={useMake(first, port, kept)}>{children}</Ctx.Provider>
  );
}
