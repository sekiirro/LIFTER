'use client';

/** One place for what is saved, what is typed but not saved, and where the person is (which lives in the address). */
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
import { usePathname, useSearchParams } from 'next/navigation';
import { createIndex } from '../../../lib/exercise-catalog/search';
import {
  EQUIPMENT,
  MUSCLES,
  type Catalogue,
  type Equipment,
  type Exercise,
  type Locale,
  type Muscle,
  type Prescription,
} from '../../../lib/exercise-catalog/types';
import { useReportUnsaved } from '../../po/deck/useReportUnsaved';
import {
  NUMBER_FIELDS,
  applied,
  settled,
  sizeOf,
  trimmed,
  trimmedOver,
  VIDEO_KINDS,
  withNumber,
  type Change,
  type NumberField,
  type VideoKind,
} from './model';
import type { Answer, LibraryPort, Own, SaveResult, Truth } from './port';
import { words, type Words } from './words';

export type View = 'names' | 'numbers' | 'settle' | 'new' | 'archive';
export type Place = {
  q: string;
  muscle: Muscle | null;
  equipment: Equipment | null;
  video: VideoKind | null;
  /** Only what this gym added itself. */ ours: boolean;
  open: string | null;
  view: View;
  /** The one column a phone shows. */ column: NumberField;
};
export type Dock =
  | { state: 'idle' }
  | { state: 'saving' }
  | { state: 'saved'; undo: Record<string, Change> }
  | {
      state: 'failed';
      /** Set when it was an undo that did not reach the server. */ undo: Record<
        string,
        Change
      > | null;
    }
  | { state: 'conflict'; key: string; theirs: Exercise; own?: Own | null }
  /** Something happened to a whole record: archived, merged, or not. */
  | { state: 'told'; text: string; bad?: boolean; before?: Exercise[] };
/** A new exercise as far as it was written. It stays when the person looks something up and comes back. */
export type Draft = {
  en: string;
  ar: string;
  movement: string | null;
  equipment: Equipment | null;
  muscles: { primary: Muscle | null; secondary: Muscle[] } | null;
  numbers: Record<NumberField, string>;
};
export type Entry = {
  at: number;
  key: string;
  field: string;
  now: string;
  was: string;
};

type Status = 'loading' | 'failed' | 'ready';

function useStore(port: LibraryPort, locale: Locale) {
  const t = words(locale);
  const [status, setStatus] = useState<Status>('loading');
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [own, setOwn] = useState<Record<string, Own>>({});
  const [videos, setVideos] = useState<Record<string, number>>({});
  const [drafts, setDrafts] = useState<Record<string, Change>>({});
  const [dock, setDock] = useState<Dock>({ state: 'idle' });
  const [log, setLog] = useState<
    { key: string; at: number; change: Change; before: Change }[]
  >([]);
  /** Unsaved edits before each step. Kept beside the edits, so a step is recorded once however often React renders. */
  const steps = useRef<Record<string, Change>[]>([]);
  const latest = useRef(drafts);
  /** What is on its way to the server. A change made meanwhile is compared with it when it is there. */
  const sending = useRef<Record<string, Change> | null>(null);
  const write = useCallback((next: Record<string, Change>) => {
    latest.current = next;
    setDrafts(next);
  }, []);
  /** Long lines that were opened, so they are still open on the way back. */
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const unfold = useCallback(
    (id: string) => setUnfolded((s) => new Set(s).add(id)),
    [],
  );
  /** A number is being typed and is not finished yet. The way to save it is already there. */
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const workspace = port.scope.kind === 'workspace' ? port.scope : null;

  const load = useCallback(async () => {
    setStatus('loading');
    const got = await port.load().catch(() => null);
    if (!got) return setStatus('failed');
    setCatalogue(got.catalogue);
    setOwn(got.own);
    setVideos(got.videos ?? {});
    setStatus('ready');
  }, [port]);
  // The first read of an outside source.
  useEffect(() => void load(), [load]);

  /* ------------------------------------------------------ what is on the shelf */
  const list = useMemo(() => catalogue?.exercises ?? [], [catalogue]);
  /** What this person works with: the shared record, with their workspace's own values over it. */
  const base = useCallback(
    (e: Exercise) => (workspace && !e.workspace ? applied(e, own[e.key]) : e),
    [own, workspace],
  );
  const open = useMemo(
    () => list.filter((e) => !e.ask.length && e.state === 'active').map(base),
    [list, base],
  );
  const queue = useMemo(
    () =>
      port.owns && !workspace
        ? list.filter((e) => e.ask.length && e.state === 'active')
        : [],
    [list, port.owns, workspace],
  );
  const archive = useMemo(
    () =>
      port.owns && !workspace ? list.filter((e) => e.state === 'archived') : [],
    [list, port.owns, workspace],
  );
  const index = useMemo(
    () =>
      createIndex({
        exercises: open,
        movements: catalogue?.movements ?? {},
        traits: catalogue?.traits ?? {},
      }),
    [open, catalogue],
  );
  const everything = useMemo(
    () =>
      createIndex({
        exercises: list.filter((e) => e.state === 'active').map(base),
        movements: catalogue?.movements ?? {},
        traits: catalogue?.traits ?? {},
      }),
    [list, base, catalogue],
  );
  const shared = useCallback(
    (key: string) => list.find((e) => e.key === key) ?? null,
    [list],
  );
  /** A change over the shared record keeps the shared video apart from the workspace's own. */
  const trim = useCallback(
    (e: Exercise, c: Change, ownVideo: string | null | undefined) =>
      workspace && !e.workspace
        ? trimmedOver(e, c, ownVideo ?? null)
        : trimmed(e, c),
    [workspace],
  );
  /** With the unsaved values on top. This is what every number on screen reads. */
  const now = useCallback(
    (e: Exercise) => {
      const c = drafts[e.key];
      const it = applied(e, c);
      return workspace && !e.workspace && c?.video === null
        ? { ...it, video: shared(e.key)?.video ?? null }
        : it;
    },
    [drafts, workspace, shared],
  );
  /** The video this workspace has of its own, unsaved choice included. */
  const ownVideo = useCallback(
    (e: Exercise) => {
      const c = drafts[e.key];
      if (e.workspace) return applied(e, c).video;
      return c?.video !== undefined ? c.video : (own[e.key]?.video ?? null);
    },
    [drafts, own],
  );
  const isVideo = useCallback(
    (e: Exercise, kind: VideoKind) =>
      workspace
        ? kind ===
          (e.workspace
            ? e.video
              ? 'own'
              : 'none'
            : own[e.key]?.video
              ? 'own'
              : e.video
                ? 'shared'
                : 'none')
        : kind === 'own'
          ? !!videos[e.key]
          : (kind === 'shared') === !!e.video,
    [workspace, own, videos],
  );

  /* --------------------------------------------------------------- the address */
  const params = useSearchParams();
  const path = usePathname();
  /**
   * What is being typed. The page follows it at once; the address follows when the typing rests. The other way round, a
   * late address would write an older text over a newer one, and a browser refuses too many addresses in a row.
   */
  const [live, setLive] = useState<string | null>(null);
  const typed = useRef<{
    q: string | null;
    next: Partial<Place>;
    timer: ReturnType<typeof setTimeout> | undefined;
  }>({ q: null, next: {}, timer: undefined });
  const inAddress = params.get('q') ?? '';
  if (live !== null && live === inAddress) setLive(null);
  const place: Place = useMemo(() => {
    const m = params.get('muscle');
    const q = params.get('equipment');
    const v = params.get('show');
    const video = params.get('video') as VideoKind;
    return {
      q: live ?? inAddress,
      open: params.get('exercise'),
      video: VIDEO_KINDS.includes(video) ? video : null,
      ours: !!workspace && params.get('from') === 'gym',
      column: NUMBER_FIELDS.includes(params.get('column') as NumberField)
        ? (params.get('column') as NumberField)
        : 'rest',
      muscle: MUSCLES.includes(m as Muscle) ? (m as Muscle) : null,
      equipment: EQUIPMENT.includes(q as Equipment) ? (q as Equipment) : null,
      view:
        v === 'numbers' ||
        v === 'new' ||
        (v === 'settle' && port.owns && !workspace) ||
        (v === 'archive' && port.owns && !workspace)
          ? (v as View)
          : 'names',
    };
  }, [params, live, inAddress, port.owns, workspace]);
  /** What the list may show, and the search that looks only there. */
  const listed = useMemo(
    () =>
      place.video || place.ours
        ? open.filter(
            (e) =>
              (!place.ours || e.workspace !== null) &&
              (!place.video || isVideo(e, place.video)),
          )
        : open,
    [open, place.video, place.ours, isVideo],
  );
  const listedIndex = useMemo(
    () =>
      listed === open
        ? index
        : createIndex({
            exercises: listed,
            movements: catalogue?.movements ?? {},
            traits: catalogue?.traits ?? {},
          }),
    [listed, open, index, catalogue],
  );
  /** Choices become steps Back can undo; typing does not. */
  const go = useCallback(
    function step(next: Partial<Place>, how: 'push' | 'replace' = 'push') {
      const waiting = typed.current;
      clearTimeout(waiting.timer);
      if (waiting.q !== null) {
        const q = waiting.q;
        const rest = waiting.next;
        typed.current = { q: null, next: {}, timer: undefined };
        // The step being left remembers what was typed on it.
        if (how === 'push' || !('q' in next)) step({ ...rest, q }, 'replace');
      }
      if ('q' in next) setLive(next.q ?? '');
      const p = new URLSearchParams(window.location.search);
      const put = (k: string, v: string | null) =>
        v ? p.set(k, v) : p.delete(k);
      if ('q' in next) put('q', next.q ?? null);
      if ('muscle' in next) put('muscle', next.muscle ?? null);
      if ('equipment' in next) put('equipment', next.equipment ?? null);
      if ('video' in next) put('video', next.video ?? null);
      if ('ours' in next) put('from', next.ours ? 'gym' : null);
      if ('open' in next) put('exercise', next.open ?? null);
      if ('column' in next)
        put('column', next.column === 'rest' ? null : (next.column ?? null));
      if ('view' in next)
        put('show', next.view === 'names' ? null : (next.view ?? null));
      const url = `${path}${p.size ? `?${p}` : ''}`;
      if (url === window.location.pathname + window.location.search) return;
      if (how === 'push') window.history.pushState({ xlb: true }, '', url);
      // Next only follows a state it did not write itself, so its own fields are left out.
      else
        window.history.replaceState(
          { xlb: (window.history.state as { xlb?: boolean } | null)?.xlb },
          '',
          url,
        );
    },
    [path],
  );

  const type = useCallback(
    (q: string, next: Partial<Place> = {}) => {
      clearTimeout(typed.current.timer);
      setLive(q);
      if (!q) {
        typed.current = { q: null, next: {}, timer: undefined };
        return go({ ...next, q }, 'replace');
      }
      typed.current = {
        q,
        next,
        timer: setTimeout(() => go({ ...next, q }, 'replace'), 220),
      };
    },
    [go],
  );
  useEffect(() => {
    const forget = () => {
      clearTimeout(typed.current.timer);
      typed.current = { q: null, next: {}, timer: undefined };
    };
    const pop = () => {
      forget();
      setLive(null);
    };
    window.addEventListener('popstate', pop, true);
    return () => {
      window.removeEventListener('popstate', pop, true);
      forget();
    };
  }, []);

  /* ------------------------------------------------------------------ changes */
  const change = useCallback(
    (edits: { key: string; change: Change }[]) => {
      if (!edits.length) return;
      const next = { ...latest.current };
      for (const { key, change: c } of edits) {
        const e =
          open.find((x) => x.key === key) ?? list.find((x) => x.key === key);
        if (!e) continue;
        const had = next[key];
        const whole: Change = {
          ...had,
          ...c,
          ...(had?.defaults || c.defaults
            ? { defaults: { ...had?.defaults, ...c.defaults } }
            : {}),
        };
        const merged = sending.current?.[key]
          ? whole
          : trim(e, whole, own[key]?.video);
        if (merged) next[key] = merged;
        else delete next[key];
      }
      steps.current = [...steps.current.slice(-49), latest.current];
      write(next);
      setDock((s) => (s.state === 'saving' ? s : { state: 'idle' }));
    },
    [open, list, write, trim, own],
  );
  const setNumbers = useCallback(
    (edits: { key: string; value: Partial<Prescription> }[]) => {
      change(
        edits.flatMap(({ key, value }) => {
          const e =
            open.find((x) => x.key === key) ?? list.find((x) => x.key === key);
          if (!e) return [];
          const before = applied(e, latest.current[key]).defaults;
          const after = withNumber(before, value);
          return [
            {
              key,
              change: {
                defaults: Object.fromEntries(
                  Object.entries(after).filter(
                    ([k, v]) =>
                      k in value || v !== before[k as keyof Prescription],
                  ),
                ) as Partial<Prescription>,
              },
            },
          ];
        }),
      );
    },
    [change, open, list],
  );
  const undo = useCallback(() => {
    const last = steps.current.pop();
    if (last) write(last);
    return !!last;
  }, [write]);
  const discard = useCallback(() => {
    steps.current = [...steps.current, latest.current];
    write({});
    setDock({ state: 'idle' });
  }, [write]);

  /** The server's own records take the place of the page's guess. */
  const learn = useCallback(
    (truth: Truth) => {
      const { records, own: theirs, versions } = truth;
      if (records?.length || versions)
        setCatalogue((g) => {
          if (!g) return g;
          const by = new Map((records ?? []).map((e) => [e.key, e]));
          const list = g.exercises.map((e) => {
            const r = by.get(e.key);
            by.delete(e.key);
            return (
              r ??
              (versions?.[e.key] && (!workspace || e.workspace)
                ? { ...e, version: versions[e.key]! }
                : e)
            );
          });
          return { ...g, exercises: [...list, ...by.values()] };
        });
      if (theirs)
        setOwn((o) => {
          const next = { ...o };
          for (const [k, v] of Object.entries(theirs))
            if (v) next[k] = v;
            else delete next[k];
          return next;
        });
    },
    [workspace],
  );
  const commit = useCallback(
    (edits: Record<string, Change>, stamp = true) => {
      const before: Record<string, Change> = {};
      const now = Date.now();
      for (const [key, c] of Object.entries(edits)) {
        const e =
          open.find((x) => x.key === key) ?? list.find((x) => x.key === key);
        if (!e) continue;
        const was: Change = {};
        for (const k of Object.keys(c))
          if (k !== 'defaults')
            (was as Record<string, unknown>)[k] =
              k === 'video' && workspace && !e.workspace
                ? (own[key]?.video ?? null)
                : e[k as keyof Exercise];
        if (c.defaults)
          was.defaults = Object.fromEntries(
            Object.keys(c.defaults).map((k) => [
              k,
              e.defaults[k as keyof Prescription],
            ]),
          ) as Partial<Prescription>;
        before[key] = was;
      }
      if (stamp)
        setLog((l) => [
          ...Object.entries(edits).map(([key, c]) => ({
            key,
            at: now,
            change: c,
            before: before[key] ?? {},
          })),
          ...l,
        ]);
      if (workspace)
        setOwn((o) => {
          const next = { ...o };
          for (const [key, c] of Object.entries(edits)) {
            const e = list.find((x) => x.key === key);
            if (!e || e.workspace) continue;
            const mine = trim(
              e,
              {
                ...next[key],
                ...c,
                ...(next[key]?.defaults || c.defaults
                  ? { defaults: { ...next[key]?.defaults, ...c.defaults } }
                  : {}),
              },
              null,
            );
            if (mine) next[key] = mine as Own;
            else delete next[key];
          }
          return next;
        });
      setCatalogue(
        (g) =>
          g && {
            ...g,
            exercises: g.exercises.map((e) =>
              edits[e.key] && (!workspace || e.workspace)
                ? { ...applied(e, edits[e.key]), version: e.version + 1 }
                : e,
            ),
          },
      );
      return before;
    },
    [open, list, workspace, own, trim],
  );

  const save = useCallback(
    async (force = false) => {
      const edits = drafts;
      const batch = Object.entries(edits).flatMap(([key, c]) => {
        const e = list.find((x) => x.key === key);
        return e ? [{ exercise: e, change: c, now: applied(base(e), c) }] : [];
      });
      if (!batch.length || sending.current) return;
      setDock({ state: 'saving' });
      sending.current = edits;
      const r: SaveResult = await port
        .save(batch, force)
        .catch(() => ({ ok: false, why: 'offline' }) as const);
      sending.current = null;
      if (!r.ok)
        return setDock(
          r.why === 'conflict'
            ? { state: 'conflict', key: r.key, theirs: r.theirs, own: r.own }
            : { state: 'failed', undo: null },
        );
      const before = commit(edits);
      learn(r);
      // Anything typed while it was saving stays unsaved.
      const left: Record<string, Change> = {};
      for (const [k, c] of Object.entries(latest.current)) {
        const e =
          edits[k] === c
            ? null
            : (open.find((x) => x.key === k) ?? list.find((x) => x.key === k));
        const still =
          e &&
          trim(
            applied(e, edits[k]),
            c,
            edits[k]?.video !== undefined ? edits[k].video : own[k]?.video,
          );
        if (still) left[k] = still;
      }
      write(left);
      steps.current = [];
      setDock(
        Object.keys(left).length
          ? { state: 'idle' }
          : { state: 'saved', undo: before },
      );
    },
    [drafts, open, list, base, port, commit, learn, write, trim, own],
  );
  const takeBack = useCallback(
    async (before: Record<string, Change>) => {
      setDock({ state: 'saving' });
      const batch = Object.entries(before).flatMap(([key, c]) => {
        const e = shared(key);
        return e ? [{ exercise: e, change: c, now: applied(base(e), c) }] : [];
      });
      const r = await port
        .save(batch, true)
        .catch(() => ({ ok: false, why: 'offline' }) as const);
      if (!r.ok) return setDock({ state: 'failed', undo: before });
      commit(before);
      learn(r);
      setDock({ state: 'idle' });
    },
    [port, commit, learn, shared, base],
  );
  const takeTheirs = useCallback(
    (theirs: Exercise, own?: Own | null) => {
      learn({
        records: [theirs],
        ...(own === undefined ? {} : { own: { [theirs.key]: own } }),
      });
      write(
        Object.fromEntries(
          Object.entries(latest.current).filter(([k]) => k !== theirs.key),
        ),
      );
      setDock({ state: 'idle' });
    },
    [write, learn],
  );
  /** Lets a workspace drop its own value and follow the shared one again. */
  const follow = useCallback(
    (key: string, fields: (keyof Prescription)[]) => {
      const e = shared(key);
      if (e)
        change([
          {
            key,
            change: {
              defaults: Object.fromEntries(
                fields.map((f) => [f, e.defaults[f]]),
              ) as Partial<Prescription>,
            },
          },
        ]);
    },
    [shared, change],
  );

  /* ------------------------------------------------------------------ records */
  const patch = useCallback(
    (fn: (list: Exercise[]) => Exercise[]) =>
      setCatalogue((g) => g && { ...g, exercises: fn(g.exercises) }),
    [],
  );
  const create = useCallback(
    async (
      e: Exercise,
      movement?: { code: string; en: string; ar: string },
    ) => {
      const r = await port
        .create(e, movement)
        .catch(() => ({ ok: false, why: 'offline' }) as const);
      // The page already knows how to say that a name is taken, once it knows who has it.
      if (!r.ok)
        return r.why === 'taken'
          ? (learn({ records: [r.twin] }), 'taken' as const)
          : null;
      const made = r.records?.[0] ?? e;
      if (movement)
        setCatalogue(
          (g) =>
            g && {
              ...g,
              movements: {
                ...g.movements,
                [movement.code]: { en: movement.en, ar: movement.ar },
              },
            },
        );
      learn({ records: [made] });
      return made;
    },
    [port, learn],
  );
  const settle = useCallback(
    async (key: string, answer: Answer) => {
      const before = shared(key);
      if (!before) return false;
      const r = await port
        .settle(key, answer)
        .catch(() => ({ ok: false, why: 'offline' }) as const);
      if (!r.ok) return false;
      patch((l) =>
        l.map((e) =>
          e.key === key
            ? settled(e, answer, l)
            : answer.kind === 'same' && e.key === answer.into
              ? { ...e, aliases: [...new Set([...e.aliases, before.en])] }
              : e,
        ),
      );
      learn(r);
      return true;
    },
    [port, patch, learn, shared],
  );
  const restore = useCallback(
    async (before: Exercise[]) => {
      const r = await port
        .restore(before)
        .catch(() => ({ ok: false, why: 'offline' }) as const);
      if (!r.ok) return false;
      patch((l) => l.map((x) => before.find((b) => b.key === x.key) ?? x));
      learn(r);
      return true;
    },
    [port, patch, learn],
  );
  const setState = useCallback(
    async (key: string, state: Exercise['state']) => {
      const r = await port
        .setState(key, state)
        .catch(() => ({ ok: false, why: 'offline' }) as const);
      if (!r.ok) return false;
      patch((l) => l.map((e) => (e.key === key ? { ...e, state } : e)));
      learn(r);
      return true;
    },
    [port, patch, learn],
  );

  const count = Object.values(drafts).reduce((n, c) => n + sizeOf(c), 0);
  useReportUnsaved(count > 0 || typing || !!draft || dock.state === 'saving');

  return {
    t,
    locale,
    port,
    workspace,
    status,
    load,
    catalogue,
    list,
    open,
    queue,
    archive,
    index,
    everything,
    shared,
    own,
    ownVideo,
    videos,
    setVideos,
    isVideo,
    listed,
    listedIndex,
    now,
    place,
    go,
    type,
    drafts,
    change,
    setNumbers,
    undo,
    discard,
    save,
    takeBack,
    takeTheirs,
    follow,
    dock,
    setDock,
    count,
    log,
    create,
    settle,
    restore,
    setState,
    draft,
    setDraft,
    typing,
    setTyping,
    unfolded,
    unfold,
  };
}

export type Store = ReturnType<typeof useStore>;
const Context = createContext<Store | null>(null);
export function LibraryStore({
  port,
  locale,
  children,
}: {
  port: LibraryPort;
  locale: Locale;
  children: ReactNode;
}) {
  return (
    <Context.Provider value={useStore(port, locale)}>
      {children}
    </Context.Provider>
  );
}
export const useLibrary = () => {
  const s = useContext(Context);
  if (!s) throw new Error('useLibrary outside LibraryStore');
  return s;
};
export type { Words };
