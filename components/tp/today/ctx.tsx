'use client';
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import type { Day, Item, Person, Seat, Source } from './model';
import type { Answer, Question, Reading, TodayPort } from './port';
import { OPENS, W, type Lang, type Word } from './words';

export type Preview = 'idle' | 'loading' | Reading['status'];
/** The day and what can be done with it. Changes only when the day does, so a choice redraws two panels, not fifteen. */
export type Today = {
  day: Day;
  l: Lang;
  /** A deliberate press: chooses, and may ask for answers. */
  press: (item: Item, ask?: boolean) => void;
  ask: () => void;
  hush: () => void;
  open: (item: Item) => void;
  /** Mockup only: says what would open. */
  away: (what: keyof typeof OPENS, who: string) => void;
  /** Reads the parts that failed again. True when they came back. */
  again: (what: Source[]) => Promise<boolean>;
  port: TodayPort;
  /** The gym is no longer theirs: everything of it leaves the page. */
  denied: () => void;
  /** Fetches people the first screen does not hold, and adds them to the day. */
  load: (q: Question) => Promise<boolean>;
  loadOwed: () => Promise<boolean>;
  /** The coach goes to another page: the address keeps this place for the way back. */
  leave: (item?: Item) => void;
  /** Runs a change and shows what moved from where. */
  move: (change: () => void, how?: { delay?: number; done?: string }) => void;
};
export type Live = { sel: Seat | null; preview: Preview; answers: Answer[] };
const Ctx = createContext<Today | null>(null);
const LiveCtx = createContext<Live>({
  sel: null,
  preview: 'idle',
  answers: [],
});
export function TodayProvider({
  value,
  live,
  children,
}: {
  value: Today;
  live: Live;
  children: ReactNode;
}) {
  return (
    <Ctx.Provider value={value}>
      <LiveCtx.Provider value={live}>{children}</LiveCtx.Provider>
    </Ctx.Provider>
  );
}
export const useToday = () => useContext(Ctx)!;
export const useLive = () => useContext(LiveCtx);

/** Who is being looked at. Kept outside React's tree: a look happens hundreds of times a day. */
let looked: string | null = null;
const lookers = new Set<() => void>();
const listen = (f: () => void) => {
  lookers.add(f);
  return () => void lookers.delete(f);
};
export function look(who: string | null) {
  if (who === looked) return;
  looked = who;
  lookers.forEach((f) => f());
}
export const useLooked = <T,>(pick: (who: string | null) => T): T =>
  useSyncExternalStore(
    listen,
    () => pick(looked),
    () => pick(null),
  );
export const useWords = () => {
  const { l } = useToday();
  return (w: Word) => W[w][l];
};
export const personOf = (day: Day, who: string): Person => day.people[who]!;

/** One stop in the tab order; arrows, Home and End walk through the rest. */
export function useRove() {
  const box = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: KeyboardEvent) => {
    const way = {
      ArrowRight: 1,
      ArrowDown: 1,
      ArrowLeft: -1,
      ArrowUp: -1,
      Home: -99,
      End: 99,
    }[e.key];
    if (!way || !box.current) return;
    const all = [
      ...box.current.querySelectorAll<HTMLElement>('[data-rove]'),
    ].filter((x) => x.offsetParent);
    const at = all.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    e.preventDefault();
    const rtl =
      getComputedStyle(box.current).direction === 'rtl' &&
      e.key.includes('t') &&
      /Left|Right/.test(e.key);
    const next =
      Math.abs(way) === 99
        ? way > 0
          ? all.length - 1
          : 0
        : Math.min(all.length - 1, Math.max(0, at + (rtl ? -way : way)));
    all[next]!.focus();
  };
  return { ref: box, onKeyDown };
}

/** A part that is fetched when it is looked at. `key` names what is missing; null when nothing is. */
export function useMore(key: string | null, run: () => Promise<boolean>) {
  const [got, setGot] = useState<{ key: string; ok: boolean } | null>(null);
  const [turn, setTurn] = useState(0);
  const call = useRef(run);
  useEffect(() => {
    call.current = run;
  });
  useEffect(() => {
    if (!key) return;
    let live = true;
    void call.current().then((ok) => live && setGot({ key, ok }));
    return () => {
      live = false;
    };
  }, [key, turn]);
  const mine = key !== null && got?.key === key ? got : null;
  return {
    state: key === null || mine?.ok ? 'ready' : mine ? 'failed' : 'loading',
    retry: () => {
      setGot(null);
      setTurn((n) => n + 1);
    },
  } as const;
}
