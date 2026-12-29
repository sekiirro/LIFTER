'use client';

/*
 * Tours on this page: what people have, what is being changed, and what still has to be saved.
 *
 * A tour that a published release opens is in people's hands, and it is one row in the database: saving it changes it
 * for everyone at once. So its edits are kept on the server as a draft until "Update for everyone". Every other tour
 * saves by itself. A step without words is never part of what is saved. What is not on the server yet is also on this
 * device, so a closed tab or a lost connection loses nothing.
 *
 * Every write says which revision it was made from. When somebody saved a newer one meanwhile, nothing is overwritten:
 * the owner chooses.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  effectiveStatus,
  type Release,
  type StoredTour,
  type Tour,
  type TourStep,
} from '../../../lib/platform-owner/releases';
import { upToDate } from '../../../lib/tours/places';

export type SaveResult = { ok: true } | { ok: false; code: string };
export type Written =
  | { ok: true; revision: number; updatedAt: string }
  | { ok: false; code: string };
export type ToursPort = {
  /** The tour itself. `live`: people have it, and get this from now on. Revision 0 is a tour that is new. */
  save: (tour: Tour, revision: number, live: boolean) => Promise<Written>;
  /** Changes to a tour people have, kept until they are sent. */
  draft: (tour: Tour, revision: number) => Promise<Written>;
  discard: (id: string, revision: number) => Promise<Written>;
  read: (
    id: string,
  ) => Promise<{ ok: true; tour: StoredTour } | { ok: false; code: string }>;
  remove: (id: string) => Promise<SaveResult>;
  /** The releases on this page are older than the server's. */
  refresh?: () => void;
};
/** A tour as the server gave it. Made-up ones come without a revision and a draft. */
export type GivenTour = Tour & Partial<Pick<StoredTour, 'revision' | 'draft'>>;
export type SaveState = 'saving' | 'saved' | 'failed' | 'clash';
export type Use = 'live' | 'scheduled' | 'draft' | null;
/** Somebody saved (or deleted) this tour after it was opened here. */
export type Clash = { kind: 'newer'; theirs: StoredTour } | { kind: 'gone' };

export const isBlank = (s: TourStep) =>
  ![s.title.en, s.title.ar, s.body.en, s.body.ar].some((t) => t.trim());
export const stored = (tour: Tour): Tour => ({
  ...tour,
  steps: tour.steps.filter((s) => !isBlank(s)),
});
/** The tour alone, with every part under its name of today. */
const only = ({ id, name, portal, steps, updatedAt }: Tour): Tour =>
  upToDate({ id, name, portal, steps, updatedAt });
/** What a tour says, whatever order its fields come in: the database keeps its own. */
const words = (tour: Tour) =>
  JSON.stringify([
    tour.name,
    tour.portal,
    ...stored(tour).steps.map((s) => [
      s.id,
      s.path,
      s.anchor,
      s.title.en,
      s.title.ar,
      s.body.en,
      s.body.ar,
      s.placement,
      s.spotlight,
      s.waitForClick,
      s.optional,
    ]),
  ]);

type Moment = { tour: Tour; step: string | null };
type Trail = {
  past: Moment[];
  future: Moment[];
  key: string | null;
  at: number;
};
/** What the server is known to hold beside the tour itself. */
type Held = { revision: number; draft: string | null };
export type Kept = Record<string, { tour: Tour; revision: number }>;

const SAVE_AFTER = 700;
const RETRY = [2500, 8000];
const LOST = { ok: false as const, code: 'unavailable' };

/** Edits that are not on the server yet, on this device. */
export type Keeping = {
  /** Whether what is here can be read now. If not, `ready` says when. */
  open: boolean;
  ready: Promise<boolean>;
  read: () => Kept;
  write: (kept: Kept) => void;
  close?: () => void;
};
/** A name in the browser's storage for a sample, which holds nobody's words. The real page brings its own. */
export type Keep = string | (() => Keeping);
const sample = (name: string): Keeping => ({
  open: true,
  ready: Promise.resolve(true),
  read: () => JSON.parse(window.localStorage.getItem(name) ?? '{}') as Kept,
  write: (kept) =>
    Object.keys(kept).length
      ? window.localStorage.setItem(name, JSON.stringify(kept))
      : window.localStorage.removeItem(name),
});

export function useToursStore(input: {
  tours: readonly GivenTour[];
  releases: Release[];
  port: ToursPort;
  /** Where edits that are not on the server yet are kept on this device. */
  keep: Keep;
}) {
  const { port, keep } = input;
  /** What people get, as far as this page knows. */
  const [tours, setTours] = useState<Tour[]>(() => input.tours.map(only));
  /** Edits that are not in the tour itself: waiting to be sent, being saved, refused, or a draft on the server. */
  const [edits, setEdits] = useState<Record<string, Tour>>(() =>
    Object.fromEntries(
      input.tours.flatMap((t) => (t.draft ? [[t.id, only(t.draft)]] : [])),
    ),
  );
  const [states, setStates] = useState<Record<string, SaveState>>({});
  const [clashes, setClashes] = useState<Record<string, Clash>>({});
  const [restored, setRestored] = useState<string[]>([]);
  /** Went out in a release after this page was opened. */
  const [out, setOut] = useState<readonly string[]>([]);
  const trails = useRef(new Map<string, Trail>());
  const [, bump] = useState(0);
  const [drafted, noteDraft] = useState(0);
  const timers = useRef(new Map<string, number>());
  const lanes = useRef(new Map<string, Promise<unknown>>());
  const editsRef = useRef(edits);
  const toursRef = useRef(tours);
  const clashRef = useRef(clashes);
  const tries = useRef(new Map<string, number>());
  const [given] = useState(
    () =>
      new Map<string, Held>(
        input.tours.map((t) => [
          t.id,
          {
            revision: t.revision ?? 1,
            draft: t.draft ? words(only(t.draft)) : null,
          },
        ]),
      ),
  );
  const held = useRef(given);
  const autosaveRef = useRef<(id: string) => Promise<SaveResult>>(async () => ({
    ok: true,
  }));

  const usesOf = useCallback(
    (id: string) =>
      input.releases.filter(
        (r) => r.tourIds.includes(id) && r.status !== 'archived',
      ),
    [input.releases],
  );
  const heldBy = useCallback(
    (id: string): { use: Use; release: Release | null } => {
      const now = new Date();
      const list = usesOf(id).map((r) => ({ r, s: effectiveStatus(r, now) }));
      for (const [status, use] of [
        ['published', 'live'],
        ['scheduled', 'scheduled'],
        ['draft', 'draft'],
      ] as const) {
        const hit = list.find((x) => x.s === status);
        if (hit) return { use, release: hit.r };
        if (use === 'live' && out.includes(id))
          return { use: 'live', release: null };
      }
      return { use: null, release: null };
    },
    [usesOf, out],
  );

  const write = useCallback((next: Record<string, Tour>) => {
    editsRef.current = next;
    setEdits(next);
  }, []);
  const mark = useCallback(
    (id: string, state: SaveState | null) =>
      setStates((all) => {
        const next = { ...all };
        if (state) next[id] = state;
        else delete next[id];
        return next;
      }),
    [],
  );
  const setServer = useCallback((next: Tour[]) => {
    toursRef.current = next;
    setTours(next);
  }, []);
  const setClash = useCallback(
    (id: string, clash: Clash | null) => {
      const next = { ...clashRef.current };
      if (clash) next[id] = clash;
      else delete next[id];
      clashRef.current = next;
      setClashes(next);
      mark(id, clash ? 'clash' : null);
    },
    [mark],
  );
  const without = useCallback(
    (id: string) => {
      const rest = { ...editsRef.current };
      delete rest[id];
      write(rest);
    },
    [write],
  );
  const later = useCallback((id: string, ms: number) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.set(
      id,
      window.setTimeout(() => {
        timers.current.delete(id);
        void autosaveRef.current(id);
      }, ms),
    );
  }, []);
  /** One write at a time for each tour: the next one is made from the revision the one before it got. */
  const inTurn = useCallback(
    (id: string, job: () => Promise<SaveResult>): Promise<SaveResult> => {
      const turn = (lanes.current.get(id) ?? Promise.resolve()).then(job, job);
      lanes.current.set(id, turn);
      return turn;
    },
    [],
  );

  const heldByRef = useRef(heldBy);
  useEffect(() => {
    heldByRef.current = heldBy;
  }, [heldBy]);

  // Unsaved words survive a closed tab.
  const keeping = useRef<Keeping | null>(null);
  const bringBack = (from: Keeping, before: Record<string, Tour>) => {
    try {
      const all = Object.entries(from.read()).filter(
        ([id, k]) =>
          Array.isArray(k?.tour?.steps) &&
          k.tour.steps.length > 0 &&
          // Written in again while this was being opened: that is newer.
          editsRef.current[id] === before[id],
      );
      const mine: Record<string, Tour> = {};
      const met: Record<string, Clash> = {};
      for (const [id, { tour, revision }] of all) {
        const at = held.current.get(id);
        const server = toursRef.current.find((t) => t.id === id);
        const said = words(tour);
        // It got there after all.
        if (server && (said === words(server) || said === at?.draft)) continue;
        mine[id] = tour;
        if ((at?.revision ?? 0) === revision) continue;
        const from = input.tours.find((t) => t.id === id);
        met[id] =
          from && at
            ? {
                kind: 'newer',
                theirs: {
                  ...only(from),
                  revision: at.revision,
                  draft: from.draft ?? null,
                },
              }
            : { kind: 'gone' };
      }
      if (Object.keys(mine).length) {
        write({ ...editsRef.current, ...mine });
        setRestored(Object.keys(mine));
        clashRef.current = met;
        setClashes(met);
        for (const id of Object.keys(met)) mark(id, 'clash');
      }
      // What was not saved last time is saved now, and so is a draft of a tour that nobody has any more.
      for (const id of Object.keys(editsRef.current))
        if (!met[id] && (mine[id] || heldByRef.current(id).use !== 'live'))
          later(id, SAVE_AFTER);
    } catch {
      /* private mode: nothing was kept */
    }
  };
  useEffect(() => {
    const own = typeof keep === 'string' ? sample(keep) : keep();
    const before = editsRef.current;
    let on = true;
    keeping.current = own;
    if (own.open) bringBack(own, before);
    else void own.ready.then((open) => open && on && bringBack(own, before));
    return () => {
      on = false;
      own.close?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for what this page was opened with
  }, [keep]);
  useEffect(() => {
    try {
      const list: Kept = Object.fromEntries(
        Object.entries(edits)
          .map(([id, t]) => [id, stored(t)] as const)
          .filter(([id, t]) => {
            const said = words(t);
            const server = toursRef.current.find((x) => x.id === id);
            return (
              t.steps.length > 0 &&
              said !== held.current.get(id)?.draft &&
              !(server && said === words(server))
            );
          })
          .map(([id, tour]) => [
            id,
            { tour, revision: held.current.get(id)?.revision ?? 0 },
          ]),
      );
      keeping.current?.write(list);
    } catch {
      /* the page still holds them */
    }
  }, [edits, keep, drafted]);

  /** The server said no. Works out what that means, and whether trying again can help. */
  const refused = useCallback(
    async (id: string, code: string, sent: string): Promise<SaveResult> => {
      if (code === 'live') {
        // It went out in a release since this page was opened: from now on its changes wait.
        setOut((all) => (all.includes(id) ? all : [...all, id]));
        mark(id, null);
        port.refresh?.();
        later(id, SAVE_AFTER);
        return { ok: false, code };
      }
      if (code === 'conflict' || code === 'gone') {
        const now = await port.read(id).catch(() => LOST);
        if (now.ok) {
          const { tour } = now;
          const draft = tour.draft ? words(only(tour.draft)) : null;
          if (sent === words(only(tour)) || sent === draft) {
            // It was saved the first time; only the answer was lost.
            held.current.set(id, { revision: tour.revision, draft });
            setServer(
              toursRef.current.map((t) => (t.id === id ? only(tour) : t)),
            );
            tries.current.delete(id);
            noteDraft((n) => n + 1);
            mark(id, null);
            return { ok: true };
          }
          setClash(id, { kind: 'newer', theirs: tour });
          return { ok: false, code };
        }
        if (now.code === 'gone') {
          setClash(id, { kind: 'gone' });
          return { ok: false, code };
        }
      }
      mark(id, 'failed');
      const n = tries.current.get(id) ?? 0;
      if (code !== 'invalid' && code !== 'not_permitted' && n < RETRY.length) {
        tries.current.set(id, n + 1);
        later(id, RETRY[n]!);
      }
      return { ok: false, code };
    },
    [later, mark, port, setClash, setServer],
  );

  /** Saves the tour itself. For a tour people have, this is "Update for everyone". */
  const send = useCallback(
    (id: string): Promise<SaveResult> => {
      window.clearTimeout(timers.current.get(id));
      timers.current.delete(id);
      return inTurn(id, async () => {
        const sent = editsRef.current[id];
        if (!sent) return { ok: true };
        if (clashRef.current[id]) return { ok: false, code: 'conflict' };
        const clean = stored(sent);
        const at = held.current.get(id);
        if (clean.steps.length === 0 && !at) return { ok: true };
        mark(id, 'saving');
        const live = at !== undefined && heldByRef.current(id).use === 'live';
        const result = await port
          .save(clean, at?.revision ?? 0, live)
          .catch(() => LOST);
        if (!result.ok) return refused(id, result.code, words(clean));
        tries.current.delete(id);
        const saved = { ...clean, updatedAt: result.updatedAt };
        held.current.set(id, { revision: result.revision, draft: null });
        setServer(
          toursRef.current.some((t) => t.id === id)
            ? toursRef.current.map((t) => (t.id === id ? saved : t))
            : [saved, ...toursRef.current],
        );
        // Typing went on while it was saving: keep the newer words and save again.
        if (editsRef.current[id] === sent) {
          if (sent.steps.some(isBlank))
            write({
              ...editsRef.current,
              [id]: { ...saved, steps: sent.steps },
            });
          else without(id);
          mark(id, 'saved');
        } else mark(id, null);
        return { ok: true };
      });
    },
    [inTurn, mark, port, refused, setServer, without, write],
  );

  /** Keeps the changes to a tour people have, without them seeing any of it. Quiet while things go well. */
  const keepDraft = useCallback(
    (id: string): Promise<SaveResult> =>
      inTurn(id, async () => {
        const at = held.current.get(id);
        const server = toursRef.current.find((t) => t.id === id);
        if (!at || !server || clashRef.current[id]) return { ok: true };
        const now = stored(editsRef.current[id] ?? server);
        const said = words(now);
        const back = said === words(server);
        if (back ? at.draft === null : said === at.draft) return { ok: true };
        const result = await (
          back ? port.discard(id, at.revision) : port.draft(now, at.revision)
        ).catch(() => LOST);
        if (!result.ok) return refused(id, result.code, said);
        tries.current.delete(id);
        held.current.set(id, {
          revision: result.revision,
          draft: back ? null : said,
        });
        noteDraft((n) => n + 1);
        mark(id, null);
        return { ok: true };
      }),
    [inTurn, mark, port, refused],
  );
  const autosave = useCallback(
    (id: string) =>
      heldByRef.current(id).use === 'live' && held.current.has(id)
        ? keepDraft(id)
        : send(id),
    [keepDraft, send],
  );
  useEffect(() => {
    autosaveRef.current = autosave;
  }, [autosave]);
  useEffect(() => {
    const all = timers.current;
    // Leaving the page does not wait for the pause in typing.
    return () => {
      const due = [...all.keys()];
      all.forEach((t) => window.clearTimeout(t));
      all.clear();
      due.forEach((id) => void autosaveRef.current(id));
    };
  }, []);

  const get = useCallback(
    (id: string): Tour | null =>
      edits[id] ?? tours.find((t) => t.id === id) ?? null,
    [edits, tours],
  );

  /** One change. `merge` joins a run of typing in the same place into one undo. */
  const change = useCallback(
    (next: Tour, step: string | null, merge?: string) => {
      const id = next.id;
      const before =
        editsRef.current[id] ??
        toursRef.current.find((t) => t.id === id) ??
        null;
      const trail = trails.current.get(id) ?? {
        past: [],
        future: [],
        key: null,
        at: 0,
      };
      const now = Date.now();
      if (before && !(merge && trail.key === merge && now - trail.at < 1400))
        trail.past = [...trail.past.slice(-80), { tour: before, step }];
      trail.future = [];
      trail.key = merge ?? null;
      trail.at = now;
      trails.current.set(id, trail);
      write({ ...editsRef.current, [id]: next });
      bump((n) => n + 1);
      tries.current.delete(id);
      later(id, SAVE_AFTER);
    },
    [later, write],
  );

  /** A step that was never written leaves without a trace, also from undo. */
  const tidy = useCallback(
    (id: string, except: string | null = null) => {
      const tour = editsRef.current[id];
      if (!tour || !tour.steps.some((s) => isBlank(s) && s.id !== except))
        return;
      const steps = tour.steps.filter((s) => !isBlank(s) || s.id === except);
      const rest = { ...editsRef.current };
      const server = toursRef.current.find((t) => t.id === id);
      if (steps.length === 0 && !server) delete rest[id];
      else if (server && words(server) === words({ ...tour, steps }))
        delete rest[id];
      else rest[id] = { ...tour, steps };
      const trail = trails.current.get(id);
      const last = trail?.past.at(-1);
      if (
        trail &&
        last &&
        JSON.stringify(last.tour.steps) === JSON.stringify(steps)
      )
        trail.past.pop();
      write(rest);
      // Nothing is different from what people have any more: its draft goes too.
      if (!rest[id] && held.current.get(id)?.draft) later(id, SAVE_AFTER);
    },
    [later, write],
  );

  const travel = useCallback(
    (
      id: string,
      way: 'past' | 'future',
      step: string | null,
    ): string | null | undefined => {
      const trail = trails.current.get(id);
      const to = trail?.[way].at(-1);
      const here =
        editsRef.current[id] ?? toursRef.current.find((t) => t.id === id);
      if (!trail || !to || !here) return undefined;
      trail[way] = trail[way].slice(0, -1);
      const other = way === 'past' ? 'future' : 'past';
      trail[other] = [...trail[other], { tour: here, step }];
      trail.key = null;
      write({ ...editsRef.current, [id]: to.tour });
      bump((n) => n + 1);
      later(id, SAVE_AFTER);
      return to.step;
    },
    [later, write],
  );

  /** Forgets the changes on this page. */
  const forget = useCallback(
    (id: string) => {
      trails.current.delete(id);
      window.clearTimeout(timers.current.get(id));
      timers.current.delete(id);
      mark(id, null);
      without(id);
      bump((n) => n + 1);
    },
    [mark, without],
  );
  /** Back to what people have, here and on the server. */
  const discard = useCallback(
    async (id: string): Promise<SaveResult> => {
      const was = editsRef.current[id];
      const trail = trails.current.get(id);
      forget(id);
      const result = await keepDraft(id);
      if (!result.ok && was && !editsRef.current[id]) {
        write({ ...editsRef.current, [id]: was });
        if (trail) trails.current.set(id, trail);
      }
      return result;
    },
    [forget, keepDraft, write],
  );

  /** Two versions, one answer. The one that is not taken can still be brought back with Undo. */
  const settle = useCallback(
    async (id: string, take: 'mine' | 'theirs'): Promise<SaveResult> => {
      const clash = clashRef.current[id];
      if (!clash) return { ok: true };
      setClash(id, null);
      if (clash.kind === 'gone') {
        held.current.delete(id);
        setServer(toursRef.current.filter((t) => t.id !== id));
        if (take === 'mine') return send(id);
        forget(id);
        return { ok: true };
      }
      const { theirs } = clash;
      held.current.set(id, {
        revision: theirs.revision,
        draft: theirs.draft ? words(only(theirs.draft)) : null,
      });
      setServer(toursRef.current.map((t) => (t.id === id ? only(theirs) : t)));
      if (take === 'mine') return autosaveRef.current(id);
      const mine = editsRef.current[id];
      if (mine) {
        const trail = trails.current.get(id);
        trails.current.set(id, {
          past: [...(trail?.past ?? []), { tour: mine, step: null }],
          future: [],
          key: null,
          at: 0,
        });
      }
      if (theirs.draft)
        write({ ...editsRef.current, [id]: only(theirs.draft) });
      else without(id);
      bump((n) => n + 1);
      return { ok: true };
    },
    [forget, send, setClash, setServer, without, write],
  );

  const remove = useCallback(
    async (id: string): Promise<SaveResult> => {
      window.clearTimeout(timers.current.get(id));
      timers.current.delete(id);
      const result = held.current.has(id)
        ? await port
            .remove(id)
            .catch(() => ({ ok: false as const, code: 'unavailable' }))
        : { ok: true as const };
      if (!result.ok) return result;
      forget(id);
      held.current.delete(id);
      setServer(toursRef.current.filter((t) => t.id !== id));
      return result;
    },
    [forget, port, setServer],
  );

  /** Puts an earlier version back for everyone, as one more change that can be undone. */
  const putBack = useCallback(
    (tour: Tour): Promise<SaveResult> => {
      change(tour, tour.steps[0]?.id ?? null);
      return send(tour.id);
    },
    [change, send],
  );

  /** Every tour as the owner sees it: unsent edits included, newest first, unwritten ones left out. */
  const list = useMemo(() => {
    const server = tours.map((t) => (edits[t.id] ? stored(edits[t.id]!) : t));
    const fresh = Object.values(edits)
      .filter((t) => !tours.some((x) => x.id === t.id))
      .map(stored)
      .filter((t) => t.steps.length > 0);
    return [...fresh, ...server].sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );
  }, [edits, tours]);

  const trailOf = (id: string) => {
    const t = trails.current.get(id);
    return {
      undo: (t?.past.length ?? 0) > 0,
      redo: (t?.future.length ?? 0) > 0,
    };
  };
  /** Would closing the tab lose something that is not on this device or on the server? */
  const risky = useCallback(
    () =>
      Object.keys(editsRef.current).some(
        (id) =>
          heldBy(id).use !== 'live' &&
          !stored(editsRef.current[id]!).steps.every(isBlank) &&
          editsRef.current[id]!.steps.some((s) => !isBlank(s)),
      ),
    [heldBy],
  );

  return {
    tours,
    releases: input.releases,
    list,
    get,
    /** What people have now. */
    sent: (id: string) => tours.find((t) => t.id === id) ?? null,
    waits: (id: string) =>
      heldBy(id).use === 'live' &&
      edits[id] !== undefined &&
      words(edits[id]!) !== words(tours.find((t) => t.id === id) ?? edits[id]!),
    state: (id: string): SaveState | null => states[id] ?? null,
    clash: (id: string): Clash | null => clashes[id] ?? null,
    settle,
    usesOf,
    heldBy,
    change,
    tidy,
    undo: (id: string, step: string | null) => travel(id, 'past', step),
    redo: (id: string, step: string | null) => travel(id, 'future', step),
    trailOf,
    send,
    /** Tries again what was refused, the way it was going to be saved. */
    retry: autosave,
    putBack,
    discard,
    remove,
    restored,
    risky,
  };
}
export type ToursStore = ReturnType<typeof useToursStore>;

export const StoreCtx = createContext<ToursStore | null>(null);
export function useStore(): ToursStore {
  const store = useContext(StoreCtx);
  if (!store) throw new Error('useStore needs the Product Tours studio');
  return store;
}
