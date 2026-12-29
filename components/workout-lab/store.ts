'use client';

/*
 * One store for the whole lab. The program changes only through `edit`; a preview is a second program that is shown
 * but never saved. The calculators are read from whichever of the two is on screen, so interface and numbers cannot
 * disagree.
 */
import type { DayChange } from '../../lib/workout-lab/diff';
import type { PublishStop } from '../../lib/plans/client-contract';
import { createContext, useContext, useRef, useSyncExternalStore } from 'react';
import {
  analyse,
  clockOf,
  limitIn,
  SETTINGS,
  type Analysis,
  type Clock,
  type Library,
  type MuscleWeek,
  type Settings,
} from '../../lib/workout-lab/engine';
import { buildIndex, type Index } from '../../lib/workout-lab/find';
import { find, type Field } from '../../lib/workout-lab/ops';
import type { PastedDay } from '../../lib/workout-lab/read';
import { usualOf, type Usual } from '../../lib/workout-lab/taste';
import {
  NO_MINE,
  own,
  ownSettings,
  type Mine,
  type Own,
  type OwnSync,
} from '../../lib/workout-lab/account';
import type { SaveState } from '../../lib/workout-lab/sync';
import type {
  Day,
  Id,
  Item,
  Program,
  Range,
} from '../../lib/workout-lab/types';
import {
  pastOf,
  shelfOf,
  type Block,
  type Client,
  type Links,
  type Plan,
  type SceneData,
  type Source,
  type Version,
} from './client';
import {
  EXERCISES,
  EXERCISE_BY_ID,
  INDEX,
  stranger,
  type Exercise,
} from './data/library';

export type Locale = 'ar' | 'en';
/** What stands behind the lab when the plans are real: saving, publishing, and files from the server. */
export type Live = {
  /** Whose screen this is, on a computer more than one coach uses. */ who: string;
  /** The coach's own keys, numbers and likes, on their account. */ own: OwnSync;
  changed(): void;
  publish(): Promise<
    | { v: number; id: string }
    | { why: Block | PublishStop | 'stale' | 'lost' | 'failed' }
  >;
  /** Plans and habits from outside this client. Asked for when the lab is open, not before. */ more(): void;
  /** The plan was changed somewhere else: what is here goes on as a plan of its own, or the newer one is opened. */ keepMine(): void;
  openNewest(): void;
  /** Whether it is this plan that was changed somewhere else, and when this coach left what is shown of it. */
  behind(plan: Id): boolean;
  leftAt(plan: Id): number | null;
  /** When the other version was written, and how much differs from this one. Null when only the server knows. */
  newest(
    plan: Id,
  ): { at: number; changes: number; differ: readonly DayChange[] } | null;
  again(): void;
  print(revision: string): void;
  excel(
    revision: string,
  ): Promise<
    | import('../../lib/workout-planner/export-payload').WorkoutExportPayload
    | null
  >;
  prompt(revision: string): Promise<string>;
};
export type Step = {
  program: Program;
  label: string;
  dayId: Id | null;
  key: string | null;
};
export type Cursor = { itemId: Id; field: Field } | null;
/** What the pointer is on. Either side lights the other. */
export type Lit = {
  muscle?: string;
  items?: ReadonlySet<Id>;
  day?: number;
} | null;
export type Side =
  null | { kind: 'bring'; from?: string } | { kind: 'versions'; v?: number };
export type Pane = 'week' | 'muscles';
/** What the panel at the end shows. */
export type Tab = 'muscles' | 'intake' | 'calc';
export type CalcId = 'time' | 'net' | 'often' | 'volume';
/** What the coach types into a calculator when it is not reading the plan. */
export type OwnNumbers = {
  time: {
    exercises: number;
    sets: number;
    warm: number;
    reps: Range;
    rest: number;
    pace: 0 | 4 | 6;
  };
  net: { sets: number; times: number };
  often: { cycle: number; on: number[] };
  volume: { ex: Id; sets: number; times: number }[];
};
export type WindowTab = 'keys' | 'numbers' | 'sets' | 'taste';
export type { Mine };

export type State = {
  locale: Locale;
  client: Client;
  /** A template of the workspace, not a client's plan. */ template: boolean;
  workspaceId: string;
  links: Links | null;
  name: string;
  program: Program;
  versions: Version[];
  /** Which plan this is, and the client's other ones. */
  planId: string;
  shelf: Plan[];
  blocked: NonNullable<SceneData['blocked']>;
  preview: { program: Program; by: string } | null;
  past: Step[];
  future: Step[];
  dayId: Id | null;
  cursor: Cursor;
  picked: ReadonlySet<Id>;
  lit: Lit;
  /** The muscle whose row is open. */
  muscle: string | null;
  /** The exercise whose sets are open, and the one whose name is being replaced. */
  opened: Id | null;
  replacing: Id | null;
  noting: Id | null;
  /** The exercise whose tempo is being written. */
  pacing: Id | null;
  side: Side;
  review: boolean;
  save: SaveState;
  /** False when what is not saved could not be kept on this device either. */
  kept?: boolean;
  /** Work left behind is being made a plan of its own. */
  copying?: boolean;
  publishing: 'no' | 'busy' | 'done';
  settings: Settings;
  /** What the coach set for the panels. Remembered on this device, for the coach and not for the client. */
  sizes: Record<Pane, number | null>;
  folded: Record<Pane, boolean>;
  /** The open day is folded to its edge, and this panel has its room. */
  wide: Pane | null;
  /** Focus mode: the sheet has the whole screen and both sides wait on their rails. A tool may still stand beside the sheet as a guest. Nothing here is remembered: leaving finds the panels as they were. */
  focus: { wide: Pane | null; guest: boolean } | null;
  tab: Tab;
  /** When a tool was last asked for by name: with no room of its own it then lies over the page. */
  tabAt: number;
  /** The same for the week. */
  weekAt: number;
  /** Which calculators are open, and which of them count the coach's own numbers instead of the plan. */
  calcs: CalcId[];
  own: CalcId[];
  numbers: OwnNumbers;
  /** Only the name, the sets, the reps, the RIR and the rest. */
  dense: boolean;
  /** Every day on the sheet, one after the other. */
  all: boolean;
  /** Somebody asked for this day by name: the sheet with every day goes to it. */
  seek: { id: Id; at: number } | null;
  mine: Mine;
  window: WindowTab | null;
  /** The writing line asks for this first, for example a muscle with nothing on that day. */
  ask: { text: string; at: number } | null;
  toast: {
    text: string;
    undo: boolean;
    at: number;
    /** When it is not the last edit that should be taken back. */ back?: () => void;
  } | null;
  keys: boolean;
  /** The one menu all rows share, and where it opens. */
  menu: { id: Id; x: number; y: number; w: number; h: number } | null;
  /** Pasted text waiting to be looked over. */
  paste: { days: PastedDay[]; at: number } | null;
  /** Plans from outside this client: on their way, here, or not reachable. */
  more: 'here' | 'coming' | 'failed';
  /** The exercise added last: a line with numbers only speaks for it. */
  last: Id | null;
  /** Somebody wants to go there while the template is not saved. */
  leaving: string | null;
  /** The window that gives a template to a client. */
  giving: boolean;
  /** When a name was asked for last: a template is not saved without one. */
  naming: number;
};

export type EditOptions = {
  label: string;
  /** Changes with the same key right after each other are one step back. */ key?: string;
  dayId?: Id;
  say?: string;
  cursor?: Cursor;
};

export const libraryNow = (): Library => EXERCISE_BY_ID;
export const exercise = (id: Id): Exercise =>
  EXERCISE_BY_ID.get(id) ?? stranger(id, '—');

const PREFS = 'lifter.ec.layout',
  MINE = 'lifter.ec.mine';
const KEEP = 80;

export function createLab(data: SceneData, scene: string, locale: Locale) {
  const listeners = new Set<() => void>();
  const library: Library = EXERCISE_BY_ID;
  let live: Live | null = null,
    route: (href: string) => void = () => undefined;
  const index: Index<Exercise> = buildIndex(INDEX, EXERCISES);
  const slot = `lifter.ec.draft.${scene}.${locale}`;
  let state: State = {
    locale,
    client: data.client,
    template: Boolean(data.template),
    workspaceId: data.workspaceId ?? '',
    links: data.links ?? null,
    name: data.name,
    program: data.program,
    versions: data.versions,
    planId: data.planId ?? 'p-now',
    shelf: data.shelf ?? shelfOf(scene, locale),
    blocked: data.blocked ?? [],
    preview: null,
    past: [],
    future: [],
    dayId:
      data.program.days.find((d) => d.kind === 'session')?.id ??
      data.program.days[0]?.id ??
      null,
    cursor: null,
    picked: new Set(),
    lit: null,
    muscle: null,
    opened: null,
    replacing: null,
    noting: null,
    pacing: null,
    side: null,
    review: false,
    save: scene === 'offline' ? 'offline' : 'saved',
    publishing: 'no',
    settings: SETTINGS,
    sizes: { week: null, muscles: null },
    folded: { week: false, muscles: false },
    wide: null,
    focus: null,
    tab: 'muscles',
    tabAt: 0,
    weekAt: 0,
    calcs: ['time'],
    own: [],
    numbers: {
      time: {
        exercises: 6,
        sets: 3,
        warm: 2,
        reps: { min: 8, max: 12 },
        rest: 90,
        pace: 0,
      },
      net: { sets: 6, times: 2 },
      often: { cycle: 7, on: [0, 3] },
      volume: [],
    },
    dense: false,
    all: false,
    seek: null,
    mine: NO_MINE,
    window: null,
    ask: null,
    toast: null,
    keys: false,
    menu: null,
    paste: null,
    more: 'here',
    last: null,
    leaving: null,
    giving: false,
    naming: 0,
  };
  const get = () => state;
  const set = (patch: Partial<State>) => {
    state = { ...state, ...patch };
    for (const run of listeners) run();
  };

  /* ---- where each exercise is, found once per program ---- */
  const places = new WeakMap<Program, Map<Id, Item>>();
  const itemOf = (id: Id, p: Program = state.program): Item | null => {
    let map = places.get(p);
    if (!map) {
      map = new Map(
        p.days.flatMap((d) => d.items.map((i) => [i.id, i] as const)),
      );
      places.set(p, map);
    }
    return map.get(id) ?? null;
  };

  /* ---- calculators, worked out once per program ---- */
  const analyses = new WeakMap<Program, { s: Settings; a: Analysis }>();
  /* A muscle nothing happened to keeps the very same object, so its row is not drawn again. */
  const signs = new WeakMap<MuscleWeek, string>();
  const sign = (m: MuscleWeek) => {
    let s = signs.get(m);
    if (!s) {
      s = `${m.byRir.near},${m.byRir.mid},${m.byRir.far},${m.byRir.unknown};${m.cells.map((c) => c.parts.map((x) => `${x.itemId}:${x.sets}:${x.weight}`).join(',')).join('|')}`;
      signs.set(m, s);
    }
    return s;
  };
  let latest: { s: Settings; a: Analysis } | null = null;
  const analysis = (p: Program = state.program): Analysis => {
    const have = analyses.get(p);
    if (have && have.s === state.settings) return have.a;
    const a = analyse(p, library, state.settings);
    if (latest && latest.s === state.settings && latest.a.cycle === a.cycle)
      for (const [k, m] of a.muscles) {
        const old = latest.a.muscles.get(k);
        if (old && sign(old) === sign(m)) a.muscles.set(k, old);
      }
    latest = { s: state.settings, a };
    analyses.set(p, { s: state.settings, a });
    return a;
  };
  const clocks = new WeakMap<Day, { s: Settings; c: Clock }>();
  const clock = (day: Day): Clock => {
    const have = clocks.get(day);
    if (have && have.s === state.settings) return have.c;
    const c = clockOf(day, library, state.settings);
    clocks.set(day, { s: state.settings, c });
    return c;
  };
  const limit = (day: Day) =>
    state.client.minutes ? limitIn(clock(day), state.client.minutes) : null;

  /* ---- saving: imitated. Kept in this tab so a refresh loses nothing. ---- */
  let timer: ReturnType<typeof setTimeout> | undefined;
  const keep = () => {
    try {
      sessionStorage.setItem(
        slot,
        JSON.stringify({
          name: state.name,
          program: state.program,
          versions: state.versions,
          dayId: state.dayId,
          planId: state.planId,
          shelf: state.shelf.map((p) => ({ ...p, past: [], future: [] })),
        }),
      );
    } catch {
      /* private window */
    }
    if (scene !== 'offline' && state.save !== 'saved') set({ save: 'saved' });
  };
  const persist = () => {
    clearTimeout(timer);
    if (live) return live.changed();
    /* A template is saved when the coach says so. Until then it is kept here. */
    if (!state.template)
      set({ save: scene === 'offline' ? 'offline' : 'saving' });
    timer = setTimeout(keep, 650);
  };
  const at = (key: string) => (live ? `${key}.${live.who}` : key);
  const showMine = ({ settings, ...mine }: Own) =>
    set({ mine, settings: { ...state.settings, ...settings } });
  const restore = () => {
    try {
      const prefs = JSON.parse(
        localStorage.getItem(at(PREFS)) ?? 'null',
      ) as Partial<
        Pick<State, 'sizes' | 'folded' | 'tab' | 'calcs' | 'dense' | 'all'>
      > | null;
      if (prefs)
        set({
          ...(prefs.tab ? { tab: prefs.tab } : {}),
          ...(prefs.calcs ? { calcs: prefs.calcs } : {}),
          dense: Boolean(prefs.dense),
          all: Boolean(prefs.all),
        });
      if (!live)
        showMine(own(JSON.parse(localStorage.getItem(MINE) ?? 'null')));
      const kept = live
        ? null
        : (JSON.parse(sessionStorage.getItem(slot) ?? 'null') as Pick<
            State,
            'name' | 'program' | 'versions' | 'dayId' | 'planId' | 'shelf'
          > | null);
      if (prefs || kept)
        set({
          ...(kept ?? {}),
          ...(prefs?.sizes ? { sizes: prefs.sizes } : {}),
          ...(prefs?.folded ? { folded: prefs.folded } : {}),
        });
    } catch {
      /* nothing to restore */
    }
  };
  const forget = () => {
    try {
      sessionStorage.removeItem(slot);
    } catch {
      /* nothing kept */
    }
  };
  const layout = (
    patch: Partial<
      Pick<
        State,
        'sizes' | 'folded' | 'wide' | 'tab' | 'calcs' | 'dense' | 'all' | 'seek'
      >
    >,
  ) => {
    set(patch);
    try {
      localStorage.setItem(
        at(PREFS),
        JSON.stringify({
          sizes: state.sizes,
          folded: state.folded,
          tab: state.tab,
          calcs: state.calcs,
          dense: state.dense,
          all: state.all,
        }),
      );
    } catch {
      /* private window */
    }
  };
  /* The coach's own things: on their account, and in the showcase on this device. */
  const keepMine = () => {
    const all: Own = { ...state.mine, settings: ownSettings(state.settings) };
    if (live) return live.own.change(all);
    try {
      localStorage.setItem(MINE, JSON.stringify(all));
    } catch {
      /* private window */
    }
  };
  const mine = (patch: Partial<Mine>) => {
    set({ mine: { ...state.mine, ...patch } });
    keepMine();
  };
  const tune = (patch: Partial<Settings>) => {
    set({ settings: { ...state.settings, ...patch } });
    keepMine();
  };

  /* ---- what this coach usually writes, from what reached a client: one version of each plan, the newest first ---- */
  let habits: {
    versions: Version[];
    shelf: Plan[];
    past: Program[];
    map: Map<Id, Usual>;
  } | null = null;
  const usual = (ex: Id): Usual | null => {
    if (!state.mine.learn) return null;
    const past = pastOf(locale);
    if (
      habits?.versions !== state.versions ||
      habits.shelf !== state.shelf ||
      habits.past !== past
    )
      habits = {
        versions: state.versions,
        shelf: state.shelf,
        past,
        map: usualOf(
          [
            state.versions[0]?.program,
            ...state.shelf.map((p) => p.versions[0]?.program),
            ...past,
          ].filter((p): p is Program => Boolean(p)),
        ),
      };
    return habits.map.get(ex) ?? null;
  };

  /* ---- changing the program ---- */
  let lastEdit = 0;
  const tidy = (program: Program, dayId: Id | null): Partial<State> => {
    const alive = new Set(
      program.days.flatMap((d) => d.items.map((i) => i.id)),
    );
    const day = program.days.some((d) => d.id === dayId)
      ? dayId
      : ((program.days.find((d) => d.kind === 'session') ?? program.days[0])
          ?.id ?? null);
    const keep = (id: Id | null) => (id && alive.has(id) ? id : null);
    return {
      dayId: day,
      picked: [...state.picked].every((i) => alive.has(i))
        ? state.picked
        : new Set([...state.picked].filter((i) => alive.has(i))),
      cursor:
        state.cursor && alive.has(state.cursor.itemId) ? state.cursor : null,
      opened: keep(state.opened),
      replacing: keep(state.replacing),
      noting: keep(state.noting),
      last: keep(state.last),
      lit: state.lit?.items ? null : state.lit,
    };
  };
  const edit = (change: (p: Program) => Program, o: EditOptions): boolean => {
    const next = change(state.program);
    if (next === state.program) {
      if (state.preview) set({ preview: null });
      return false;
    }
    const now = Date.now();
    const last = state.past.at(-1);
    const same = o.key && last?.key === o.key && now - lastEdit < 900;
    lastEdit = now;
    set({
      program: next,
      preview: null,
      future: [],
      publishing: 'no',
      past: same
        ? state.past
        : [
            ...state.past,
            {
              program: state.program,
              label: o.label,
              dayId: state.dayId,
              key: o.key ?? null,
            },
          ].slice(-KEEP),
      ...tidy(next, o.dayId ?? state.dayId),
      ...(o.cursor !== undefined ? { cursor: o.cursor } : {}),
      ...(o.dayId ? { seek: { id: o.dayId, at: now } } : {}),
      ...(o.say ? { toast: { text: o.say, undo: true, at: now } } : {}),
    });
    persist();
    return true;
  };
  const travel = (from: 'past' | 'future', to: 'past' | 'future') => {
    const step = state[from].at(-1);
    if (!step) return null;
    const here: Step = {
      program: state.program,
      label: step.label,
      dayId: state.dayId,
      key: null,
    };
    set({
      [from]: state[from].slice(0, -1),
      [to]: [...state[to], here],
      program: step.program,
      preview: null,
      toast: null,
      publishing: 'no',
      ...tidy(step.program, step.dayId),
    } as Partial<State>);
    lastEdit = 0;
    persist();
    return step.label;
  };

  const lab = {
    itemOf,
    index,
    get,
    set,
    edit,
    analysis,
    clock,
    limit,
    layout,
    mine,
    tune,
    usual,
    restore,
    forget,
    subscribe(run: () => void) {
      listeners.add(run);
      return () => {
        listeners.delete(run);
      };
    },
    undo: () => travel('past', 'future'),
    redo: () => travel('future', 'past'),
    preview(program: Program | null, by = '') {
      if (!program) {
        if (state.preview && (!by || state.preview.by === by))
          set({ preview: null });
        return;
      }
      set({ preview: { program, by } });
    },
    /** What is on screen: the preview when there is one. */
    shown: () => state.preview?.program ?? state.program,
    day: (): Day | null =>
      state.program.days.find((d) => d.id === state.dayId) ?? null,
    item: (id: Id) => find(state.program, id),
    light(lit: Lit) {
      const a = state.lit,
        b = lit;
      if (
        a === b ||
        (a?.muscle === b?.muscle && a?.items === b?.items && a?.day === b?.day)
      )
        return;
      set({ lit });
    },
    /** The plan on screen, as it would wait on the shelf. */
    plan: (): Plan => ({
      id: state.planId,
      name: state.name,
      program: state.program,
      versions: state.versions,
      past: state.past,
      future: state.future,
      when: { ar: 'دلوقتي', en: 'just now' },
    }),
    swap(plan: Plan, shelf: Plan[]) {
      set({
        planId: plan.id,
        name: plan.name,
        program: plan.program,
        versions: plan.versions,
        past: plan.past,
        future: plan.future,
        shelf,
        dayId:
          (
            plan.program.days.find((d) => d.kind === 'session') ??
            plan.program.days[0]
          )?.id ?? null,
        publishing: 'no',
        preview: null,
        cursor: null,
        picked: new Set(),
        lit: null,
        muscle: null,
        opened: null,
        replacing: null,
        noting: null,
        side: null,
        review: false,
        ask: null,
        toast: null,
        menu: null,
        paste: null,
        last: null,
      });
      persist();
    },
    rename(name: string) {
      if (name !== state.name) {
        set({ name });
        persist();
      }
    },
    say(text: string, undo = false) {
      set({ toast: { text, undo, at: Date.now() } });
    },
    /** Goes to another page of the app. */
    go: (href: string) => route(href),
    routes(to: typeof route) {
      route = to;
    },
    /** Real plans have one; the showcase does not. */
    live: () => live,
    attach(l: Live) {
      live = l;
      showMine(l.own.now());
    },
    /** The same coach changed something on another device. */ showMine,
    /** The number the client has now, or why they do not have it. */
    async publish(): Promise<
      { v: number } | { why: Block | PublishStop | 'stale' | 'lost' | 'failed' }
    > {
      const { program, planId, name } = state;
      if (live) {
        const done = await live.publish();
        if ('why' in done) return done;
        const version: Version = {
          v: done.v,
          id: done.id,
          when: { ar: 'دلوقتي', en: 'Just now' },
          program,
          name: name.trim(),
        };
        /* The coach may have opened another plan while this one was on its way. */
        if (
          state.planId === planId ||
          !state.shelf.some((p) => p.id === planId)
        )
          set({ versions: [version, ...state.versions], publishing: 'done' });
        else
          set({
            shelf: state.shelf.map((p) =>
              p.id === planId
                ? { ...p, versions: [version, ...p.versions] }
                : p,
            ),
          });
        return { v: done.v };
      }
      await new Promise((go) => setTimeout(go, 700));
      const v = (state.versions[0]?.v ?? 0) + 1;
      set({
        versions: [
          {
            v,
            when: { ar: 'دلوقتي', en: 'Just now' },
            program: state.program,
            name: name.trim(),
          },
          ...state.versions,
        ],
        publishing: 'done',
      });
      /* Publishing has saved it: nothing is still on its way. */
      clearTimeout(timer);
      keep();
      return { v };
    },
    t: <T>(ar: T, en: T): T => (locale === 'ar' ? ar : en),
    nameOf: (id: Id) => exercise(id)[locale],
  };
  return lab;
}
export type Lab = ReturnType<typeof createLab>;

export const LabContext = createContext<Lab | null>(null);
export function useLabStore(): Lab {
  const lab = useContext(LabContext);
  if (!lab) throw new Error('Exercise Lab store is missing');
  return lab;
}
export function useLab<T>(
  pick: (state: State) => T,
  same: (a: T, b: T) => boolean = Object.is,
): T {
  const lab = useLabStore();
  const last = useRef<{ value: T } | null>(null);
  const read = () => {
    const next = pick(lab.get());
    if (last.current && same(last.current.value, next))
      return last.current.value;
    last.current = { value: next };
    return next;
  };
  return useSyncExternalStore(lab.subscribe, read, read);
}
/** The program on screen and the one underneath it. */
export const useShown = () => useLab((s) => s.preview?.program ?? s.program);
export const useT = () => useLabStore().t;
export type { Source };
