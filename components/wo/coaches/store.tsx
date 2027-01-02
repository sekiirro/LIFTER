'use client';

/**
 * What waits in one gym while Team or Follow-ups is open. The counts are always the database's own: after a review the page
 * asks again instead of counting down by itself. Where the answers come from is the port's business.
 */
import { useRouter, useSearchParams } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  byAge,
  HOUR,
  NONE,
  type Item,
  type Kind,
  type Reviewed,
  type Where,
  type Work,
} from '../../../lib/team/work';
import { useDeckPage } from '../../po/deck/context';
import { Failed } from './kit';
import { wordsFor, type Words } from './words';

export type Line = { label: string; value: string; unit?: string };
export type WorkPort = {
  work: (q: { search?: string; item?: string }) => Promise<Work | null>;
  /** The next ones after the last that is here. */
  rows: (
    coach: string,
    q: { kind?: Kind; search?: string; after: Item },
  ) => Promise<Item[] | null>;
  /** null: they did not arrive. */
  answers: (i: Item) => Promise<Line[] | null>;
  /** `lost`: nobody knows whether it was saved. */
  review: (i: Item) => Promise<'ok' | 'denied' | 'lost'>;
  reviewed: (coach: string, before?: Reviewed) => Promise<Reviewed[] | null>;
  /** Told after a review, for the counts of the frame. */
  changed?: () => void;
};
export type Act =
  | 'idle'
  | 'busy'
  | 'lost'
  | 'checking'
  /** It was asked, and it had not been saved. */
  | 'unsaved'
  | 'denied'
  | 'closed'
  | 'done';
export type Done = { item: Item; at: number } & Pick<
  Where,
  'you' | 'by' | 'lifter'
>;
export type Go = Record<string, string | undefined>;
export type Desk = {
  l: 'ar' | 'en';
  ar: boolean;
  t: Words;
  ws: string;
  port: WorkPort;
  work: Work;
  /** How long it has waited, at the moment the counts were true. */
  hours: (i: Item) => number;
  acts: Record<string, Act>;
  /** Reviewed while the page is open, and by whom. */
  done: Record<string, Done>;
  review: (i: Item) => void;
  check: (i: Item) => void;
  /** What clients wrote, kept while the page is open. Asked for only when somebody opens one. */
  answers: Record<string, Line[] | 'busy' | 'lost'>;
  read: (i: Item) => void;
  /** Where something of this gym is. */
  to: (page: string, q?: Go) => string;
  /** The address remembers the choice without a new step in the history. */
  note: (page: string, q: Go) => void;
  go: (page: string, q?: Go) => void;
  q: (k: string) => string | null;
};
const DeskContext = createContext<Desk | null>(null);
export const useDesk = () => useContext(DeskContext)!;

const EVERY = 3 * 60_000;
/** Older than this, coming back to the page asks again. */
const KEPT_MS = 30_000;

export const lateOf = (d: Pick<Desk, 'hours'>, i: Item) => d.hours(i) > 24;

export function WorkDesk({
  ws,
  first,
  port,
  base = '',
  keep,
  title,
  mark,
  children,
}: {
  ws: string;
  /** Came with the page. null: it could not be read. */
  first: Work | null;
  port: WorkPort;
  /** The sample pages stand under their own address. */
  base?: string;
  /** Words of the address that stay from page to page there. */
  keep?: readonly string[];
  /** What the page is called and its sign, for when the first read did not come. */
  title: string;
  mark: ReactNode;
  children: ReactNode;
}) {
  const { locale: l } = useDeckPage();
  const router = useRouter();
  const search = useSearchParams();
  const [work, setWork] = useState(first);
  const [busy, setBusy] = useState(false);
  const [acts, setActs] = useState<Record<string, Act>>({});
  const [done, setDone] = useState<Record<string, Done>>({});
  const [answers, setAnswers] = useState<Desk['answers']>({});
  const reading = useRef(new Set<string>());
  const last = useRef(0);
  const here = useRef(true);
  const ask = useRef(0);
  useEffect(() => {
    here.current = true;
    last.current = Date.now();
    return () => {
      here.current = false;
    };
  }, []);

  /** The newest answer wins; a reading that fails in the background changes nothing on screen. */
  const again = useCallback(
    async (item?: string) => {
      const id = ++ask.current;
      const next = await port.work(item ? { item } : {});
      if (!here.current) return null;
      last.current = Date.now();
      if (next && id === ask.current) setWork(next);
      return next;
    },
    [port],
  );
  const has = !!work;
  const inHand = Object.values(acts).some(
    (a) => a === 'busy' || a === 'checking',
  );
  useEffect(() => {
    if (!has) return;
    const idle = () => document.visibilityState !== 'visible' || inHand;
    const back = () => {
      if (!idle() && Date.now() - last.current > KEPT_MS) void again();
    };
    const beat = window.setInterval(() => !idle() && void again(), EVERY);
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => {
      window.clearInterval(beat);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
    };
  }, [again, has, inHand]);

  const put = useCallback(
    (i: Item, a: Act) => setActs((x) => ({ ...x, [i.id]: a })),
    [],
  );
  /** Asked where it stands, then said. What nobody could tell stays unknown. */
  const settle = useCallback(
    async (i: Item) => {
      const next = await again(i.id);
      if (!here.current) return;
      const at = next?.item;
      if (at?.state === 'reviewed') {
        setDone((d) => ({
          ...d,
          [i.id]: { ...at, item: i, at: at.at ?? next!.asOf },
        }));
        put(i, 'done');
        port.changed?.();
      } else if (at) put(i, at.state === 'closed' ? 'closed' : 'unsaved');
      else put(i, 'lost');
    },
    [again, port, put],
  );
  const acting = useRef(new Set<string>());
  const once = useCallback(async (i: Item, f: () => Promise<void>) => {
    if (acting.current.has(i.id)) return;
    acting.current.add(i.id);
    try {
      await f();
    } finally {
      acting.current.delete(i.id);
    }
  }, []);

  const read = useCallback(
    async (i: Item) => {
      if (reading.current.has(i.id)) return;
      reading.current.add(i.id);
      setAnswers((x) => ({ ...x, [i.id]: 'busy' }));
      const got = await port.answers(i);
      if (!here.current) return;
      /* Lost ones may be asked for again. */
      if (!got) reading.current.delete(i.id);
      setAnswers((x) => ({ ...x, [i.id]: got ?? 'lost' }));
    },
    [port],
  );

  const desk = useMemo((): Desk | null => {
    if (!work) return null;
    const address = (page: string, q: Go = {}) => {
      const p = new URLSearchParams({ workspace: ws });
      for (const k of keep ?? []) if (search.get(k)) p.set(k, search.get(k)!);
      for (const [k, v] of Object.entries(q)) if (v) p.set(k, v);
      return `${base}/${page}?${p}`;
    };
    return {
      l,
      ar: l === 'ar',
      t: wordsFor(l),
      ws,
      port,
      work,
      hours: (i) => Math.max(0, (work.asOf - i.at) / HOUR),
      acts,
      done,
      review: (i) =>
        void once(i, async () => {
          put(i, 'busy');
          const said = await port.review(i);
          if (!here.current) return;
          if (said === 'ok') await settle(i);
          else put(i, said);
        }),
      check: (i) =>
        void once(i, async () => {
          put(i, 'checking');
          await settle(i);
        }),
      answers,
      read: (i) => void read(i),
      to: address,
      note: (page, q) => history.replaceState(null, '', address(page, q)),
      go: (page, q) => router.push(address(page, q)),
      q: (k) => search.get(k),
    };
  }, [
    acts,
    answers,
    base,
    done,
    keep,
    l,
    once,
    port,
    put,
    read,
    router,
    search,
    settle,
    work,
    ws,
  ]);
  const retry = async () => {
    setBusy(true);
    await again();
    if (here.current) setBusy(false);
  };
  if (!work)
    return (
      <Failed
        mark={mark}
        title={title}
        why={wordsFor(l).failedWhy}
        busy={busy}
        onAgain={() => void retry()}
      />
    );
  return <DeskContext.Provider value={desk}>{children}</DeskContext.Provider>;
}

/** The rest of a list, fetched when somebody asks for it. What the counts say is there and what is here never disagree silently. */
export function useMore(
  key: string,
  coach: string,
  q: { kind?: Kind; search?: string },
) {
  const { port } = useDesk();
  const [extra, setExtra] = useState<Record<string, Item[]>>({});
  const [state, setState] = useState<'idle' | 'busy' | 'lost'>('idle');
  const seq = useRef(0);
  const [of, setOf] = useState(key);
  if (of !== key) {
    setOf(key);
    setState('idle');
  }
  const more = async (list: Item[]) => {
    const after = list.at(-1);
    if (!after || state === 'busy') return;
    const id = ++seq.current;
    setState('busy');
    const got = await port.rows(coach, { ...q, after });
    if (id !== seq.current) return;
    if (got) setExtra((x) => ({ ...x, [key]: [...(x[key] ?? []), ...got] }));
    setState(got ? 'idle' : 'lost');
  };
  return { extra: extra[key] ?? NOTHING, more, state };
}
const NOTHING: Item[] = [];
/** One line per client and kind, oldest first, without what was reviewed in the meantime. */
export function joined(
  rows: readonly Item[],
  extra: readonly Item[],
  done: Record<string, Done>,
) {
  const all = new Map<string, Item>();
  for (const i of [...rows, ...extra])
    if (!done[i.id] && !all.has(i.client + i.kind))
      all.set(i.client + i.kind, i);
  return [...all.values()].sort(byAge);
}
export { NONE };
