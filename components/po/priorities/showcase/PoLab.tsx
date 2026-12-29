'use client';

/** Runs the Priorities prototypes on sample data inside the real shell. Nothing here reaches the server. */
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
import { DeckShell } from '../../deck/DeckView';
import { useDeckContext } from '../../deck/context';
import { parsePrefs, type DeckBoot, type DeckPort } from '../../deck/port';
import type { PoPriority } from '../../../../lib/platform-owner/priority-types';
import {
  countOf,
  sampleLab,
  toFeed,
  type Direction,
  type Item,
  type LabState,
} from './samples';

/** The bell counts everything not opened yet, as the server does. */
const unread = (list: readonly PoPriority[]) =>
  list.filter((d) => !d.read).length;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type Done = {
  id: number;
  item: Item;
  n: number;
  /** Only a seat limit can really be put back. */
  undo?: () => void;
  /** Some went through, this person did not. */
  missed?: string;
};
type Lab = {
  direction: Direction;
  state: LabState;
  base: string;
  now: number;
  status: 'loading' | 'ready' | 'failed';
  stale: boolean;
  busy: boolean;
  items: Item[];
  log: Done[];
  last: Done | null;
  dismiss: () => void;
  retry: () => void;
  rowsFailed: (key: string) => boolean;
  retryRows: (key: string) => Promise<void>;
  finish: (item: Item, ids: string[] | number) => Promise<void>;
};
const Context = createContext<Lab | null>(null);
export function useLab(): Lab {
  const lab = useContext(Context);
  if (!lab) throw new Error('Priorities prototype outside its harness');
  return lab;
}

/** The shell keeps its own copy of what is waiting. Tell it when the page has changed something. */
function Tell({ items }: { items: readonly Item[] }) {
  const refresh = useDeckContext()?.refresh;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else void refresh?.();
  }, [items, refresh]);
  return null;
}

export function PrioritiesLab({
  direction,
  state,
  children,
}: {
  direction: Direction;
  state: LabState;
  children: ReactNode;
}) {
  const [now] = useState(() => Date.now());
  const start = useMemo(() => sampleLab(state, now), [state, now]);
  const [items, setItems] = useState(start.items);
  const [status, setStatus] = useState<Lab['status']>('loading');
  const [stale, setStale] = useState(state === 'partial');
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<Done[]>([]);
  const [last, setLast] = useState<Done | null>(null);
  const [badRows, setBadRows] = useState<string | null>(
    state === 'partial'
      ? (start.items.find((i) => i.kind === 'overdue')?.key ?? null)
      : null,
  );
  const live = useRef({ items, broken: state === 'failed' });
  const read = useRef(new Set<string>());
  useEffect(() => {
    live.current.items = items;
  }, [items]);
  useEffect(() => {
    if (state === 'loading') return;
    const t = setTimeout(
      () => setStatus(state === 'failed' ? 'failed' : 'ready'),
      350,
    );
    return () => clearTimeout(t);
  }, [state]);

  const { boot, port } = useMemo(() => {
    const feed = () => {
      const list = toFeed(live.current.items, read.current, now);
      return { items: list, unread: unread(list) };
    };
    const answer = () =>
      live.current.broken || state === 'loading' ? null : feed();
    const boot: DeckBoot = {
      userId: `priorities-${state}`,
      profile: { name: 'Mariam Samy', email: 'owner@example.test' },
      workspaces: start.workspaces,
      total: start.workspaces.length,
      prefs: { ...parsePrefs(undefined), pins: [start.workspaces[0]!.id] },
      facts: Promise.resolve({
        decisions:
          state === 'failed' || state === 'loading'
            ? null
            : {
                items: toFeed(start.items, new Set(), now),
                unread: start.items.length,
              },
        clients: null,
      }),
    };
    const port: DeckPort = {
      decisions: async () => {
        await wait(60);
        return answer();
      },
      markRead: async (key) => {
        read.current.add(key);
        return true;
      },
      findWorkspaces: async (term) =>
        start.workspaces
          .filter((w) => w.label.toLowerCase().includes(term.toLowerCase()))
          .slice(0, 12),
      resolveWorkspace: async (id) =>
        start.workspaces.find((w) => w.id === id) ?? 'missing',
      findClients: async () => [],
      signOut: async () => false,
    };
    return { boot, port };
  }, [start, state, now]);

  const retry = useCallback(async () => {
    setBusy(true);
    await wait(700);
    live.current.broken = false;
    setBusy(false);
    setStale(false);
    setStatus('ready');
    setItems((x) => [...x]);
  }, []);
  const retryRows = useCallback(async () => {
    await wait(600);
    setBadRows(null);
  }, []);

  const finish = useCallback(
    async (item: Item, what: string[] | number) => {
      await wait(520);
      const id = Date.now();
      let done: Done;
      if (typeof what === 'number') {
        done = {
          id,
          item,
          n: what,
          undo: () => {
            setItems((x) => [...x, item]);
            setLog((l) => l.filter((d) => d.id !== id));
            setLast(null);
          },
        };
        setItems((x) => x.filter((i) => i.key !== item.key));
      } else {
        /* The backend answers per person: one can be refused while the rest go through. */
        const refused =
          state === 'partial' && item.kind === 'registration'
            ? what.at(-1)
            : undefined;
        const ok = what.filter((x) => x !== refused);
        const rows = 'rows' in item ? item.rows : [];
        done = {
          id,
          item,
          n: ok.length,
          missed: rows.find((r) => r.id === refused)?.name,
        };
        setItems((x) =>
          x.flatMap((i) => {
            if (i.key !== item.key || !('rows' in i)) return [i];
            const left = i.rows.filter((r) => !ok.includes(r.id));
            return left.length ? [{ ...i, rows: left }] : [];
          }),
        );
      }
      if (done.n) setLog((l) => [...l, done]);
      setLast(done);
    },
    [state],
  );

  const base = `/showcase/priorities/po/${state}`;
  const lab: Lab = {
    direction,
    state,
    base,
    now,
    status,
    stale,
    busy,
    items,
    log,
    last,
    dismiss: () => setLast(null),
    retry: () => void retry(),
    rowsFailed: (key) => badRows === key,
    retryRows,
    finish,
  };
  return (
    <Context.Provider value={lab}>
      <DeckShell boot={boot} port={port} base={base}>
        <Tell items={items} />
        {children}
      </DeckShell>
    </Context.Provider>
  );
}
export { countOf };
