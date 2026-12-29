'use client';

/*
 * The Releases page on the server. Three rules hold everything together:
 *  - every write says which version it was made from and which window it came from, so the database can refuse what is
 *    late, repeated or made without seeing somebody else's words;
 *  - a press of Publish has its own key, kept on this computer before it is sent, so "did it go out?" can always be asked;
 *  - words that could not be saved are kept on this computer and come back the next time the page opens.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { openShelf } from '../../../lib/device/drafts';
import { stillHere } from '../../../lib/device/here';
import { usePerson } from '../../auth/Here';
import { useShellCopy } from '../../shell/wo/hooks';
import type {
  StoredRelease,
  StoredTour,
} from '../../../lib/platform-owner/releases';
import type { Attempt, Row } from '../../../lib/releases/model';
import { Desk } from './Desk';
import {
  DeskCtx,
  type Audience,
  type DeskPort,
  type Event,
  type Fate,
  type Moved,
  type Picked,
  type Saved,
  type Sent,
  type Why,
} from './port';
import { usePageTheme } from './theme';

type Answer = {
  status: string;
  revision?: number;
  now?: string;
  publishAt?: string;
  [more: string]: unknown;
};
type State = {
  load: DeskPort['load'];
  rows: Row[];
  tours: StoredTour[];
  kept: Record<string, Row>;
};
export type Boot = { releases: StoredRelease[]; tours: StoredTour[] } | null;

const TRIES = 'lifter:releases:tries';
function read<T>(key: string): Record<string, T> {
  try {
    return (
      (JSON.parse(window.localStorage.getItem(key) ?? '{}') as Record<
        string,
        T
      >) ?? {}
    );
  } catch {
    return {};
  }
}
function put<T>(key: string, id: string, value: T | null) {
  const all = read<T>(key);
  if (value === null) delete all[id];
  else all[id] = value;
  try {
    window.localStorage.setItem(key, JSON.stringify(all));
  } catch {}
}

/** The answer of the server, or that there was none. A message whose answer never comes is given up after a while. */
async function call(
  body: Record<string, unknown>,
  ms = 15_000,
  leaving = false,
): Promise<Answer | null> {
  try {
    const text = JSON.stringify(body);
    const r = await fetch('/api/platform-releases', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: text,
      cache: 'no-store',
      // The browser sends small ones to the end even when the page is closed.
      keepalive: leaving && text.length < 60_000,
      signal: AbortSignal.timeout(ms),
    });
    // Signed out: the app answers with its sign-in page.
    if (r.redirected || !r.headers.get('content-type')?.includes('json'))
      return r.status >= 500 ? null : { status: 'not_permitted' };
    return (await r.json()) as Answer;
  } catch {
    return null;
  }
}
const why = (a: Answer | null): Why =>
  a === null || a.status === 'unavailable'
    ? 'connection'
    : a.status === 'conflict' || a.status === 'late'
      ? 'elsewhere'
      : a.status === 'not_draft'
        ? 'not_draft'
        : a.status === 'gone'
          ? 'gone'
          : a.status === 'not_permitted'
            ? 'signed_out'
            : 'refused';

/** Only what is written goes to the server; what is known about it stays here. */
const bare = (row: Row) => {
  const r: Partial<Row> = { ...row };
  for (const k of [
    'attempt',
    'reach',
    'revision',
    'plannedAt',
    'viewerState',
  ] as const)
    delete r[k];
  return r;
};

function makePort(boot: Boot, person: string) {
  /** Words the server does not have, for this person only. Open as long as the tab is: the last save ends after the page. */
  const shelf = openShelf(person, { kind: 'release' });
  const writer = crypto.randomUUID();
  let seq = 0;
  /** The version the words in this window were made from. */
  const base = new Map<string, number>();
  /** Being written here, or not saved yet: what is read from elsewhere waits. */
  const dirty = new Set<string>();
  const born = new Set<string>();
  let held: string | null = null;
  let last = Date.now();
  let state: State = {
    load: boot ? 'ready' : 'error',
    rows: [],
    tours: boot?.tours ?? [],
    kept: {},
  };
  const heard = new Set<() => void>();
  const set = (next: Partial<State>) => {
    state = { ...state, ...next };
    heard.forEach((f) => f());
  };
  const patch = (row: Row) =>
    set({
      rows: state.rows.some((r) => r.id === row.id)
        ? state.rows.map((r) => (r.id === row.id ? row : r))
        : [row, ...state.rows],
    });
  const hand = (id: string) => ({
    revision: base.get(id) ?? 0,
    writer,
    seq: (seq += 1),
  });

  const adopt = (releases: StoredRelease[], tours: StoredTour[]) => {
    const tries = read<Attempt>(TRIES);
    const theirs = releases.map((r): Row => {
      const attempt = r.status === 'draft' ? (tries[r.id] ?? null) : null;
      if (r.status !== 'draft' && tries[r.id]) put(TRIES, r.id, null);
      if (!dirty.has(r.id) && r.id !== held) base.set(r.id, r.revision);
      return { ...r, attempt };
    });
    // New here and not on the server yet.
    const mine = state.rows.filter(
      (r) => dirty.has(r.id) && !theirs.some((x) => x.id === r.id),
    );
    set({ load: 'ready', rows: [...mine, ...theirs], tours });
  };
  const load = async () => {
    last = Date.now();
    const a = await call({ do: 'load' });
    if (a?.status === 'ok')
      adopt(a.releases as StoredRelease[], a.tours as StoredTour[]);
    else if (state.load !== 'ready') set({ load: 'error' });
  };
  if (boot && typeof window !== 'undefined') {
    adopt(boot.releases, boot.tours);
  }
  const bringBack = () => {
    const back: Record<string, Row> = {};
    let rows = state.rows;
    for (const id of shelf.ids()) {
      const row = shelf.read<Row>(id);
      // Already being written in again: these words are newer.
      if (!row || dirty.has(id)) continue;
      const there = state.rows.find((r) => r.id === id);
      // Sent, deleted or taken further since: those words belong to an older version.
      if (
        there &&
        (there.status !== 'draft' || there.revision !== row.revision)
      )
        shelf.drop(id);
      else {
        back[id] = row;
        dirty.add(id);
        if (!there) rows = [row, ...rows];
      }
    }
    if (Object.keys(back).length) set({ kept: back, rows });
  };
  if (boot && shelf.waits())
    void shelf.ready(8_000).then((open) => open && bringBack());

  const shelter = (r: Row) =>
    shelf.write(r.id, { ...r, revision: base.get(r.id) ?? 0 });
  const save = async (r: Row, leaving = false): Promise<Saved> => {
    dirty.add(r.id);
    if (leaving) shelter(r);
    // Somebody else is signed in now: nothing of this page may be saved under their name.
    if (!stillHere()) return { ok: false, code: 'signed_out' };
    const h = hand(r.id);
    const a = await call(
      { do: 'save', release: bare(r), ...h },
      15_000,
      leaving,
    );
    if (a?.status === 'ok') {
      base.set(r.id, a.revision!);
      if (h.seq === seq || !dirty.has(r.id)) {
        dirty.delete(r.id);
        shelf.drop(r.id);
      }
      born.add(r.id);
      patch({ ...r, revision: a.revision, updatedAt: String(a.updatedAt) });
      return { ok: true };
    }
    const code = why(a);
    // Only words that may still be put back are kept: another window's are never written over.
    if (code === 'connection' || code === 'signed_out') {
      shelter(r);
      if (!state.rows.some((x) => x.id === r.id)) patch(r);
    }
    return { ok: false, code };
  };

  const note = (id: string, attempt: Attempt | null) => {
    put(TRIES, id, attempt);
    set({ rows: state.rows.map((r) => (r.id === id ? { ...r, attempt } : r)) });
  };

  const port: Omit<DeskPort, 'rows' | 'tours' | 'load' | 'kept'> = {
    reload: () => {
      if (state.load !== 'ready') set({ load: 'loading' });
      void load();
    },
    hold: (id) => {
      held = id;
    },
    shelter,
    save,
    async send(r, at): Promise<Sent> {
      // It has to be there before it can go out. If that fails, it surely did not go out.
      if (!base.get(r.id)) {
        const s = await save(r);
        if (!s.ok) return s;
      }
      const key = crypto.randomUUID();
      put<Attempt>(TRIES, r.id, {
        at: new Date().toISOString(),
        result: 'unknown',
        key,
      });
      const a = await call(
        { do: 'publish', release: bare(r), ...hand(r.id), key, at },
        20_000,
      );
      if (a === null || a.status === 'unavailable')
        return { ok: false, code: 'unknown', key };
      put(TRIES, r.id, null);
      if (a.status === 'ok') {
        base.set(r.id, a.revision!);
        dirty.delete(r.id);
        shelf.drop(r.id);
        const row: Row = {
          ...r,
          attempt: null,
          status: at ? 'scheduled' : 'published',
          publishAt: a.publishAt!,
          plannedAt: null,
          revision: a.revision,
          // One that was out before has numbers already, so they are read, never assumed.
          reach: null,
        };
        patch(row);
        void load();
        return { ok: true, row };
      }
      if (a.status === 'version_conflict')
        return {
          ok: false,
          code: 'version',
          taken:
            (a.taken as
              { id: string; title: { en: string; ar: string } } | undefined) ??
            null,
        };
      if (
        [
          'blocked',
          'tour_missing',
          'media_missing',
          'workspace_missing',
        ].includes(a.status)
      ) {
        void load();
        return { ok: false, code: 'blocked' };
      }
      return { ok: false, code: a.status === 'past' ? 'past' : why(a) };
    },
    async check(id): Promise<Fate> {
      const attempt = read<Attempt>(TRIES)[id];
      const a = await call({
        do: 'check',
        id,
        key: attempt?.key ?? crypto.randomUUID(),
      });
      if (
        a === null ||
        a.status === 'unavailable' ||
        a.status === 'not_permitted'
      )
        return null;
      if (a.status === 'gone') {
        note(id, null);
        return 'gone';
      }
      if (a.status !== 'ok') return null;
      if (a.now === 'draft') {
        note(id, {
          at: attempt?.at ?? new Date().toISOString(),
          result: 'not_sent',
          key: attempt?.key ?? '',
        });
        return 'not_sent';
      }
      base.set(id, a.revision!);
      dirty.delete(id);
      shelf.drop(id);
      put(TRIES, id, null);
      await load();
      return a.now === 'scheduled' && Date.parse(a.publishAt!) > Date.now()
        ? 'planned'
        : 'out';
    },
    forget: (id) => note(id, null),
    async move(r, to): Promise<Moved> {
      const a = await call({
        do: 'move',
        id: r.id,
        to,
        revision: base.get(r.id) ?? r.revision,
      });
      if (a?.status === 'ok') {
        base.set(r.id, a.revision!);
        const row: Row = {
          ...r,
          attempt: null,
          status: a.now as Row['status'],
          revision: a.revision,
          updatedAt: String(a.updatedAt),
          publishAt: to === 'draft' ? null : r.publishAt,
          plannedAt: (a.plannedAt as string | null) ?? null,
          reach: to === 'draft' ? null : r.reach,
        };
        patch(row);
        return { ok: true, row };
      }
      void load();
      return {
        ok: false,
        code: a?.status === 'already_out' ? 'already_out' : why(a),
      };
    },
    async remove(id): Promise<Saved> {
      // Never reached the server: there is nothing there to delete.
      const a = base.get(id)
        ? await call({ do: 'remove', id })
        : { status: 'ok' };
      if (a?.status !== 'ok' && a?.status !== 'not_found')
        return {
          ok: false,
          code: a?.status === 'must_archive' ? 'not_draft' : why(a),
        };
      dirty.delete(id);
      shelf.drop(id);
      put(TRIES, id, null);
      set({ rows: state.rows.filter((r) => r.id !== id) });
      return { ok: true };
    },
    async take(id) {
      dirty.delete(id);
      shelf.drop(id);
      const was = held;
      held = null;
      await load();
      held = was;
      return state.rows.find((r) => r.id === id) ?? null;
    },
    async picture(file): Promise<Picked> {
      try {
        const r = await fetch('/api/platform-releases/picture', {
          method: 'POST',
          body: file,
          headers: { 'content-type': file.type },
          signal: AbortSignal.timeout(60_000),
        });
        if (r.redirected) return { ok: false, code: 'signed_out' };
        const a = (await r.json()) as Answer & { src?: string };
        return a.status === 'ok' && a.src
          ? { ok: true, src: a.src }
          : { ok: false, code: a.status === 'invalid' ? 'invalid' : why(a) };
      } catch {
        return { ok: false, code: 'connection' };
      }
    },
    async audience(ids): Promise<Audience | null> {
      const a = await call({ do: 'audience', workspaces: ids });
      return a?.status === 'ok'
        ? {
            total: Number(a.total),
            off: Number(a.off),
            names: a.names as string[],
          }
        : null;
    },
    async workspaces(text) {
      const a = await call({ do: 'workspaces', text });
      return a?.status === 'ok'
        ? (a.hits as { id: string; name: string }[])
        : null;
    },
    async history(id): Promise<Event[] | null> {
      const a = await call({ do: 'history', id });
      return a?.status === 'ok' ? (a.events as Event[]) : null;
    },
  };
  return {
    port,
    adopt,
    get: () => state,
    hear: (f: () => void) => {
      heard.add(f);
      return () => void heard.delete(f);
    },
    /** Somebody comes back to the page: it is read again, unless that was only just done. */
    back: () => {
      if (document.visibilityState === 'visible' && Date.now() - last > 20_000)
        void load();
    },
  };
}

export function LiveReleases({ boot }: { boot: Boot }) {
  const { locale } = useShellCopy();
  const theme = usePageTheme();
  const person = usePerson();
  const [store, setStore] = useState<ReturnType<typeof makePort> | null>(null);
  const made = useRef<ReturnType<typeof makePort> | null>(null);
  useEffect(() => {
    // One for as long as the page is open: a page that is read again (another language) hands over what it read.
    if (made.current)
      return void (boot && made.current.adopt(boot.releases, boot.tours));
    if (!person) return;
    made.current = makePort(boot, person);
    // What is kept on this computer is only known here, never while the page is being put together on the server.
    setStore(made.current);
  }, [boot, person]);
  useEffect(() => {
    if (!store) return;
    document.addEventListener('visibilitychange', store.back);
    window.addEventListener('online', store.back);
    return () => {
      document.removeEventListener('visibilitychange', store.back);
      window.removeEventListener('online', store.back);
    };
  }, [store]);
  // Until then the page shows what the server read.
  const first = useMemo<State>(
    () => ({
      load: boot ? 'ready' : 'error',
      rows: boot?.releases ?? [],
      tours: boot?.tours ?? [],
      kept: {},
    }),
    [boot],
  );
  const early = useCallback(() => first, [first]);
  const state = useSyncExternalStore(
    store?.hear ?? nothing,
    store?.get ?? early,
    early,
  );
  const value = useMemo<DeskPort>(
    () => ({
      ...(store?.port ?? IDLE),
      rows: state.rows,
      tours: state.tours,
      load: state.load,
      kept: state.kept,
    }),
    [store, state],
  );
  return (
    <DeskCtx.Provider value={value}>
      <Desk lang={locale === 'ar' ? 'ar' : 'en'} theme={theme} />
    </DeskCtx.Provider>
  );
}
const nothing = () => () => undefined;
const never = async () => null as never;
const IDLE: Omit<DeskPort, 'rows' | 'tours' | 'load' | 'kept'> = {
  reload: () => undefined,
  hold: () => undefined,
  shelter: () => false,
  save: never,
  send: never,
  check: never,
  forget: () => undefined,
  move: never,
  remove: never,
  take: never,
  picture: never,
  audience: never,
  workspaces: never,
  history: never,
};
