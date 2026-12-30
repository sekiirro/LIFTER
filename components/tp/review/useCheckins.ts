'use client';

/** What the coach's Check-ins page has asked for and what it got. An older answer never lands on a newer question. */
import { useEffect, useMemo, useState } from 'react';
import {
  sampleBoard,
  sampleOpened,
  type Board,
  type Opened,
  type Query,
  type Sample,
} from '../../../lib/trainer-portal/review-board';

export class Refused extends Error {}
async function read<T>(
  workspace: string,
  args: Record<string, string>,
  signal: AbortSignal,
): Promise<T | 'gone'> {
  const r = await fetch(
    `/api/coach-checkins?${new URLSearchParams({ workspace, ...args })}`,
    { signal, cache: 'no-store' },
  );
  if (r.status === 404) return 'gone';
  if (r.status === 401 || r.status === 403) throw new Refused();
  if (!r.ok || r.redirected) throw new Error('unread');
  return (await r.json()) as T;
}
const scopeArgs = (q: Query) => ({
  ...(q.mine ? { mine: '1' } : {}),
  ...(q.search ? { search: q.search } : {}),
});

type Asked = { q: Query; turn: number };
const keyOf = (a: Asked) => JSON.stringify(a);

export function useBoard(
  workspace: string,
  first: { query: Query; board: Board },
  samples: Sample[] | undefined,
  now: number,
  onRefused: () => void,
) {
  const [want, setWant] = useState<Asked>({ q: first.query, turn: 0 });
  const [shown, setShown] = useState({ ...want, board: first.board });
  const [lost, setLost] = useState<string | null>(null);
  const key = keyOf(want);
  const here = samples || key === keyOf({ q: shown.q, turn: shown.turn });
  useEffect(() => {
    if (here || lost === key) return;
    const stop = new AbortController();
    read<Board>(
      workspace,
      {
        read: 'page',
        view: want.q.view,
        sort: want.q.sort,
        page: String(want.q.page),
        ...scopeArgs(want.q),
      },
      stop.signal,
    ).then(
      (board) => {
        if (stop.signal.aborted) return;
        if (board === 'gone') setLost(key);
        else setShown({ ...want, board });
      },
      (e: unknown) => {
        if (stop.signal.aborted) return;
        setLost(key);
        if (e instanceof Refused) onRefused();
      },
    );
    return () => stop.abort();
  }, [here, key, lost, want, workspace, onRefused]);
  const local = useMemo(
    () => (samples ? sampleBoard(samples, want.q, now) : null),
    [samples, want.q, now],
  );
  return {
    q: want.q,
    turn: want.turn,
    /** What the numbers and rows on the page answer: the question before, while a new one is on its way. */
    shown: local ? { q: want.q, board: local } : shown,
    state: here ? 'here' : lost === key ? 'lost' : 'busy',
    ask: (q: Partial<Query>) =>
      setWant((w) => ({ ...w, q: { ...w.q, page: 1, ...q } })),
    /** The same question again: something was saved, or the answer did not come. */
    again: () => {
      setLost(null);
      setWant((w) => ({ ...w, turn: w.turn + 1 }));
    },
  } as const;
}

export type Look =
  | { state: 'busy' }
  | { state: 'lost'; again: () => void }
  | { state: 'gone' }
  | { state: 'here'; opened: Opened };
export function useOpened(
  workspace: string,
  id: string | null,
  q: Query,
  turn: number,
  samples: Sample[] | undefined,
  first: Opened | null,
): Look | null {
  const [tries, setTries] = useState(0);
  const key = id && JSON.stringify([id, q.mine, q.search, turn, tries]);
  const [got, setGot] = useState<{
    key: string | null;
    what: Opened | 'gone' | 'lost';
  } | null>(() =>
    first && first.row.assignmentId === id ? { key, what: first } : null,
  );
  const { mine, search } = q;
  const here = got?.key === key;
  useEffect(() => {
    if (samples || !id || here) return;
    const stop = new AbortController();
    read<Opened>(
      workspace,
      {
        read: 'one',
        id,
        ...(mine ? { mine: '1' } : {}),
        ...(search ? { search } : {}),
      },
      stop.signal,
    ).then(
      (what) => !stop.signal.aborted && setGot({ key, what }),
      () => !stop.signal.aborted && setGot({ key, what: 'lost' }),
    );
    return () => stop.abort();
  }, [samples, id, here, key, mine, search, workspace]);
  return useMemo(() => {
    if (!id) return null;
    const what = samples
      ? sampleOpened(samples, id, { mine, search })
      : got?.key === key
        ? got.what
        : null;
    if (!what) {
      /* The same check-in, asked again after a save or another filter: what it says stays until the new answer is here. */
      const was = got && typeof got.what === 'object' ? got.what : null;
      return was?.row.assignmentId === id
        ? { state: 'here', opened: was }
        : { state: 'busy' };
    }
    if (what === 'gone') return { state: 'gone' };
    if (what === 'lost')
      return { state: 'lost', again: () => setTries((n) => n + 1) };
    return { state: 'here', opened: what };
  }, [id, samples, got, key, mine, search]);
}
