'use client';

/**
 * The Line of one workspace, for the person who runs it. It knows what is on the board, what it was narrowed to, what was
 * read, and where the reader stood when a record took them away. Where the answers come from is the port's business.
 */
import { useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { subscribeReadMarks } from '../../../../lib/priorities/invalidate';
import { useDeckPage } from '../../deck/context';
import { PrioritiesContext, type Done, type Priorities } from '../context';
import { rowOf, type Item, type Person } from '../model';
import { planFor, type Coach } from './ownerPlan';
import { ownerWords } from './words';

export type Board = {
  /** The moment all of it was true. */
  asOf: number;
  rows: Item[];
  coaches: Coach[];
  /** Everything not opened yet, whatever the board was narrowed to. */
  fresh: number;
  /** What the address asked for. null: it is not waiting any more. Left out: nothing was asked. */
  asked?: { key: string; person: Person } | null;
};
export type Narrow = { search: string; fresh: boolean };
export type BoardPort = {
  board: (q: Narrow & { item?: string }) => Promise<Board | null>;
  people: (
    q: Narrow & { row: string; part: string; skip: number },
  ) => Promise<Person[] | null>;
  /** Marks these as read. False: it was not saved. */
  read: (events: string[]) => Promise<boolean>;
  hrefOf: (item: Item) => string;
};

const EVERY = 5 * 60_000;
/** Older than this, the page came out of the browser's memory. */
const KEPT_MS = 20_000;

type Shelf = ReadonlyMap<string, Person[]>;
const EMPTY_SHELF: Shelf = new Map();
/** What one question for people answers with, at most. */
export const PAGE = 20;
/** What a row brings along. */
export const FIRST = 8;

/* ------------------------------------------------- where the reader stood */
type Stood = {
  key: string;
  id: string;
  name: string;
  /** Who stood around them, in order, so the way back can stand on the next one. */
  order: string[];
  top: number;
  loaded: Shelf;
};
const stood = new Map<string, Stood>();
/** Going back through the browser is a return; choosing Priorities in the menu is a new visit. */
let popped = -Infinity;
if (typeof window !== 'undefined') {
  const now = () => (popped = performance.now());
  window.addEventListener('popstate', now, true);
  /* Where the browser has it, this one comes first: the router may draw the page before `popstate` is told. */
  (window as { navigation?: EventTarget }).navigation?.addEventListener(
    'navigate',
    (e) => {
      if (
        (e as Event & { navigationType?: string }).navigationType === 'traverse'
      )
        now();
    },
  );
}
/** For tests. */
export const forgetPlaces = () => stood.clear();

const peopleIn = (i: Item): readonly { id: string; name: string }[] =>
  'rows' in i ? i.rows : 'people' in i && i.kind !== 'smaller' ? i.people : [];
/**
 * What came with the page may already lack the person: one of the first few leaves them only by being settled. Then it is
 * said with the first picture, and nothing moves later. Further down only a new answer can tell.
 */
function doneIn(
  first: Board | null | undefined,
  from: Stood,
): Priorities['back'] {
  const row = first?.rows.find((r) => r.key === from.key);
  if (!row) return null;
  const here = new Set(peopleIn(row).map((p) => p.id));
  const at = from.order.indexOf(from.id);
  if (here.has(from.id) || at >= FIRST || at < 0) return null;
  return {
    key: row.key,
    id:
      from.order.slice(at + 1).find((id) => here.has(id)) ??
      from.order.slice(0, at).findLast((id) => here.has(id)),
    settled: from.name,
  };
}
/** Everybody of a row who is here, as they stand in its card. */
function inOrder(row: Item, shelf: Shelf) {
  const all = new Map<string, { id: string; at?: number | null }>();
  for (const p of peopleIn(row)) all.set(p.id, p);
  for (const [key, list] of shelf)
    if (key.startsWith(`${row.key}|`)) for (const p of list) all.set(p.id, p);
  const list = [...all.values()];
  return 'rows' in row
    ? list
    : list.sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
}
const eventsOf = (i: Item) =>
  'people' in i && i.kind !== 'smaller'
    ? i.people.flatMap((p) => (p.fresh && p.event ? [p.event] : []))
    : 'rows' in i
      ? i.rows.flatMap((r) => (r.fresh && r.event ? [r.event] : []))
      : [];
const address = (set: Record<string, string | null>) => {
  const url = new URL(location.href);
  for (const [name, value] of Object.entries(set))
    if (value) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
  window.history.replaceState(null, '', url);
};

export function OwnerBoard({
  ws,
  first,
  port,
  children,
}: {
  ws: string;
  /** Came with the page. null: it could not be read. Left out: it is still on its way. */
  first?: Board | null;
  port: BoardPort;
  children: ReactNode;
}) {
  const { locale } = useDeckPage();
  const w = ownerWords(locale);
  const params = useSearchParams();
  const named = params.get('item');

  const [place] = useState(() => {
    const had = stood.get(ws);
    const back =
      params.get('at') === 'back' ||
      (typeof window !== 'undefined' && performance.now() - popped < 3000);
    return had && back ? had : null;
  });
  /* Used up once it is on the screen: a render that React throws away must not lose it. */
  useEffect(() => {
    stood.delete(ws);
    if (new URL(location.href).searchParams.has('at')) address({ at: null });
  }, [ws]);
  /* Before anything on the board is measured. */
  useLayoutEffect(() => {
    if (place) window.scrollTo({ top: place.top, behavior: 'instant' });
  }, [place]);

  const [board, setBoard] = useState<Board | null>(first ?? null);
  const [status, setStatus] = useState<Priorities['status']>(
    first ? 'ready' : first === null ? 'failed' : 'loading',
  );
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [back, setBack] = useState<Priorities['back']>(() =>
    place ? (doneIn(first, place) ?? { key: place.key, id: place.id }) : null,
  );
  const [last, setLast] = useState<Done | null>(null);
  /* Everything past the first few, by row and part. Emptied with every new question. */
  const [shelf, setShelf] = useState<Shelf>(() => place?.loaded ?? EMPTY_SHELF);
  const era = useRef(0);

  /* ---------------------------------------------------------- narrowing */
  const [narrow, setNarrow] = useState<Narrow>(() => ({
    search: params.get('q')?.slice(0, 80) ?? '',
    fresh: params.get('new') === '1',
  }));
  const isNarrow = !!narrow.search || narrow.fresh;
  const [view, setView] = useState<{ of: Narrow; board: Board } | null>(null);
  const [findBusy, setFindBusy] = useState(false);
  const [findFailed, setFindFailed] = useState(false);
  const [askAgain, setAskAgain] = useState(0);
  useEffect(() => {
    if (!narrow.search && !narrow.fresh) return;
    let off = false;
    void (async () => {
      setFindBusy(true);
      setFindFailed(false);
      const got = await port.board(narrow).catch(() => null);
      /* An answer to an older question is dropped. */
      if (off) return;
      setFindBusy(false);
      setFindFailed(!got);
      if (got) setView({ of: narrow, board: got });
    })();
    return () => {
      off = true;
      setFindBusy(false);
    };
  }, [narrow, port, askAgain]);
  const change = useCallback((next: Partial<Narrow>) => {
    era.current++;
    setShelf(EMPTY_SHELF);
    setBack(null);
    setNarrow((old) => ({ ...old, ...next }));
    if (next.search !== undefined) address({ q: next.search || null });
    if (next.fresh !== undefined) address({ new: next.fresh ? '1' : null });
  }, []);

  /* ------------------------------------------------------------ reading */
  const reading = useRef(0);
  const latest = useRef({ board, place, back, shelf, narrow });
  useEffect(() => {
    latest.current = { board, place, back, shelf, narrow };
  });
  const again = useCallback(
    async (item?: string) => {
      const n = ++reading.current;
      await null;
      setBusy(true);
      const { shelf: held, narrow: under } = latest.current;
      const of = era.current;
      const narrowed = under.search || under.fresh;
      const [got, kept, found] = await Promise.all([
        port.board({ search: '', fresh: false, item }).catch(() => null),
        refill(port, held, under),
        narrowed ? port.board(under).catch(() => null) : null,
      ]);
      if (n !== reading.current) return;
      setBusy(false);
      if (!got) {
        setStale(!!latest.current.board);
        if (!latest.current.board) setStatus('failed');
        return;
      }
      /* What was opened further down stays open, without whoever is done by now. */
      if (of === era.current) {
        setShelf(kept);
        if (found) setView({ of: under, board: found });
      }
      setStale(false);
      setStatus('ready');
      setBoard(got.asked ? withPerson(got, got.asked) : got);
      if (item && got.asked)
        setBack({ key: got.asked.key, id: got.asked.person.id });
      if (item && got.asked === null) {
        address({ item: null });
        setLast({
          id: Date.now(),
          item: got.rows[0] ?? EMPTY,
          n: 1,
          says: w.gone,
          alone: true,
        });
      }
      /* Back from a record that is settled now: stand on the next one of the same row. */
      const { place: from, back: here } = latest.current;
      if (!from || !here || here.key !== from.key || here.settled) return;
      const row = (found ?? got).rows.find((r) => r.key === from.key);
      if (!row) {
        const was = latest.current.board?.rows.find((r) => r.key === from.key);
        setBack(null);
        setLast({
          id: Date.now(),
          item: was ?? EMPTY,
          n: 1,
          says: w.settled(
            from.name,
            (from.key.split(':')[0] ?? 'checkin') as Item['kind'],
          ),
        });
        return;
      }
      const list = inOrder(row, kept);
      if (list.some((p) => p.id === from.id)) return;
      /* Not among those that are here does not mean settled when there are more than are here. */
      if (row.kind !== 'capacity' && countIn(row) > list.length) {
        const more = await port
          .board({ search: '', fresh: false, item: from.id })
          .catch(() => null);
        if (n !== reading.current || more?.asked) return;
      }
      const left = new Set(list.map((p) => p.id));
      const at = from.order.indexOf(from.id);
      setBack({
        key: row.key,
        id:
          from.order.slice(at + 1).find((id) => left.has(id)) ??
          from.order.slice(0, at).findLast((id) => left.has(id)),
        settled: from.name,
      });
    },
    [port, w],
  );
  /* What came with the page is used as it is. It is read again when it is old, when nothing came, and after a return. */
  const start = useRef(false);
  useEffect(() => {
    if (start.current) return;
    start.current = true;
    if (
      first === undefined ||
      place ||
      Date.now() - (first?.asOf ?? 0) > KEPT_MS
    )
      if (first !== null) queueMicrotask(() => void again());
  }, [first, place, again]);
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') void again();
    }, EVERY);
    return () => clearInterval(id);
  }, [again]);
  /* Marked in the bell above it: the number and the dots here follow. */
  useEffect(
    () => subscribeReadMarks((id) => void (id === ws && again())),
    [ws, again],
  );

  /* -------------------------------------------------- what is asked for */
  const placeOf = useCallback(
    (asked: string) => {
      for (const r of board?.rows ?? []) {
        if (r.key === asked) return r.key;
        const list =
          'rows' in r
            ? r.rows
            : 'people' in r && r.kind !== 'smaller'
              ? r.people
              : [];
        if (list.some((p) => p.event === asked)) return r.key;
      }
      return board?.asked ? board.asked.key : null;
    },
    [board],
  );
  /* An address that names something the board does not show: it may stand further down, or be gone. */
  const [wanted, setWanted] = useState<string | null>(null);
  if (named && named !== wanted && board) {
    setWanted(named);
    const key = placeOf(named);
    const row = board.rows.find((r) => r.key === key);
    const list = row
      ? 'rows' in row
        ? row.rows
        : 'people' in row && row.kind !== 'smaller'
          ? row.people
          : []
      : [];
    const person = list.find((p) => p.event === named);
    if (key) setBack({ key, id: person?.id });
  }
  useEffect(() => {
    if (!wanted || !board || placeOf(wanted)) return;
    if (board.asked === null) {
      address({ item: null });
      return;
    }
    queueMicrotask(() => void again(wanted));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one question for one address
  }, [wanted]);

  /* ---------------------------------------------------------- the page */
  const shown = isNarrow && view && !findFailed ? view.board : board;
  const coaches = shown?.coaches ?? board?.coaches;
  const plan = useMemo(
    () => planFor(new Map((coaches ?? []).map((c) => [c.id, c]))),
    [coaches],
  );
  const seen = useCallback(
    (key: string) => {
      const row = (shown ?? board)?.rows.find((r) => r.key === key);
      const events = row ? eventsOf(row) : [];
      if (!events.length) return;
      const off = new Set(events);
      const clear = (b: Board | null): Board | null =>
        b && {
          ...b,
          fresh: Math.max(0, b.fresh - events.length),
          rows: b.rows.map((r) => (r.key === key ? readIn(r, off) : r)),
        };
      /* Not saved, also when the connection dropped: they stay unopened. */
      void port
        .read(events)
        .catch(() => false)
        .then((ok) => {
          if (!ok) return;
          setBoard(clear);
          setView((v) => v && { ...v, board: clear(v.board)! });
        });
    },
    [shown, board, port],
  );
  const page: Priorities = {
    plan,
    now: board?.asOf ?? 0,
    status,
    stale,
    busy,
    items:
      isNarrow && (findFailed || !view)
        ? findFailed
          ? NONE
          : (board?.rows ?? NONE)
        : (shown?.rows ?? NONE),
    ...(isNarrow ? { all: board?.rows ?? NONE } : {}),
    last,
    dismiss: () => setLast(null),
    retry: () => void again(),
    rowsFailed: (key) => !!shown?.rows.find((r) => r.key === key)?.broken,
    retryRows: () => again(),
    seen,
    hrefOf: port.hrefOf,
    leave: (item, p) => {
      stood.set(ws, {
        key: item.key,
        id: p.id,
        name: p.name,
        order: inOrder(item, shelf).map((x) => x.id),
        top: window.scrollY,
        loaded: shelf,
      });
    },
    back,
    placeOf,
    find: {
      text: narrow.search,
      set: (search) =>
        search === narrow.search
          ? setAskAgain((x) => x + 1)
          : change({ search }),
      busy: findBusy,
      failed: findFailed,
    },
    news: {
      /* While a name is looked for, only of what was found. */
      n:
        (narrow.search && !findFailed && view ? view.board : board)?.fresh ?? 0,
      on: narrow.fresh,
      set: (fresh) => change({ fresh }),
    },
    load: async (item, part, skip) => {
      const of = era.current;
      const got = await port
        .people({ ...narrow, row: item.key, part, skip })
        .catch(() => null);
      /* Asked under another search: this belongs to nobody any more. */
      if (got && of === era.current)
        setShelf((s) => {
          const key = `${item.key}|${part}`;
          return new Map(s).set(key, [...(s.get(key) ?? []), ...got]);
        });
      return !!got;
    },
    loaded: shelf,
    remember: true,
  };
  return <PrioritiesContext value={page}>{children}</PrioritiesContext>;
}

/** The same people asked for again, as many as were there. More than a hundred are not carried along. */
async function refill(
  port: BoardPort,
  held: Shelf,
  narrow: Narrow,
): Promise<Shelf> {
  const parts = await Promise.all(
    [...held].slice(-4).map(async ([key, had]) => {
      const [row = '', part = ''] = key.split('|');
      const pages = await Promise.all(
        Array.from(
          { length: Math.min(5, Math.ceil((had.length + FIRST) / PAGE)) },
          (_, i) =>
            port
              .people({ ...narrow, row, part, skip: i * PAGE })
              .catch(() => null),
        ),
      );
      return [
        key,
        pages.some((p) => !p) ? had : pages.flatMap((p) => p!),
      ] as const;
    }),
  );
  return new Map(parts);
}

/** The person an address names, at their own place among the first few. */
function withPerson(b: Board, asked: { key: string; person: Person }): Board {
  const { key, person } = asked;
  return {
    ...b,
    rows: b.rows.map((r) => {
      if (r.key !== key || peopleIn(r).some((p) => p.id === person.id))
        return r;
      const here = { ...person, pinned: true };
      if ('rows' in r)
        return { ...r, rows: [...r.rows, rowOf(here, b.asOf)] } as Item;
      return 'people' in r && r.kind !== 'smaller'
        ? ({ ...r, people: [...r.people, here] } as Item)
        : r;
    }),
  };
}

const NONE: Item[] = [];
const EMPTY: Item = {
  key: '',
  ws: 'you',
  hands: 'you',
  since: null,
  kind: 'checkin',
  people: [],
  n: 0,
};
const countIn = (i: Item) => ('n' in i && i.n ? i.n : peopleIn(i).length);
function readIn(i: Item, off: ReadonlySet<string>): Item {
  const mark = <T extends { event?: string; fresh?: boolean }>(list: T[]) =>
    list.map((p) => (p.event && off.has(p.event) ? { ...p, fresh: false } : p));
  const fresh = Math.max(0, (i.fresh ?? 0) - off.size);
  if ('rows' in i) return { ...i, fresh, rows: mark(i.rows) } as Item;
  if ('people' in i && i.kind !== 'smaller')
    return { ...i, fresh, people: mark(i.people) } as Item;
  return i;
}
