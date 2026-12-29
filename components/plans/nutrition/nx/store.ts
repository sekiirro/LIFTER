'use client';

/*
 * The lab's one source of truth: the plan with its undo history, the save loop, and what the coach is
 * looking at. Kept outside React so typing in one amount re-renders one row, not the page.
 */
import { createContext, useContext, useSyncExternalStore } from 'react';
import { writeNutritionLab } from '../nutrition-lab-actions';
import {
  buildFoodIndex,
  foldedNames,
  foldingNames,
  foodIndexing,
  foodKey,
  foodsFromEntries,
  type FoodIndex,
} from '../../../../lib/nutrition-lab/foods';
import {
  push,
  redo as redoStep,
  startHistory,
  undo as undoStep,
  type History,
} from '../../../../lib/nutrition-lab/history';
import { openShelf, type Shelf } from '../../../../lib/device/drafts';
import { isSignOut, stillHere } from '../../../../lib/device/here';
import { have, listOf } from '../../../../lib/nutrition-lab/food-parts';
import { mergeDocs, type Conflict } from '../../../../lib/nutrition-lab/merge';
import {
  days,
  findItem,
  findMeal,
  type DayView,
  type Doc,
  type Id,
  type ScaleChange,
} from '../../../../lib/nutrition-lab/ops';
import {
  indexing,
  memoryMap,
  type SearchContext,
  type SearchIndex,
} from '../../../../lib/nutrition-lab/search';
import { same } from '../../../../lib/nutrition-lab/same';
import { atOnce, inTurns } from '../../../../lib/nutrition-lab/turns';
import { normalizeName } from '../../../../lib/nutrition-lab/text';
import {
  computeTotals,
  type Totals,
} from '../../../../lib/nutrition-lab/totals';
import type {
  ClientNutritionProfile,
  CoachNutritionSettings,
  LabFood,
  LabMemory,
} from '../../../../lib/nutrition-lab/types';
import type { NutritionSnapshotEntry } from '../../../../lib/plans/nutrition/macros';
import {
  saveCoachPresets,
  saveCoachSettings,
} from '../../../../lib/nutrition-lab/actions';
import {
  favouriteNutritionTemplate,
  saveNutritionTemplateDetails,
} from '../../../../app/(app)/nutrition-template-actions';
import type { Goal as PlanGoal } from '../../../../lib/plan-discovery/types';
import {
  usablePresets,
  type PresetMethod,
} from '../../../../lib/nutrition-lab/presets';
import { sayOf } from './keys';
import {
  createPlan,
  discardDraft,
  loadClientProfile,
  loadDraft,
  loadLabResources,
  loadMoreFoods,
  loadRevision,
  loadRevisions,
  loadTemplate,
  loadTemplateVersion,
  loadTemplateVersions,
  restoreDraft,
  type RevisionRow,
} from './actions';
import { keptFor } from '../../../../lib/device/kept';
import { foodNews, readFoods } from './cache';
import {
  LINES,
  startCalc,
  type Calc,
  type CheckedFacts,
  type Goal,
  type GoalPresets,
  type Rules,
} from './calc';
import type { Submission } from './client-words';
import type { ColId, Cols, Sizes } from './share';
import { captureFlip } from './motion';
import { together } from './together';

export type PlanRow = {
  id: string;
  title: { ar?: string; en?: string } | null;
  days: number;
  editedAt: string;
  published: boolean;
  /** The draft as it was when the list was read. */
  draft: number;
  /** How many versions the client got. Only a plan with none can be put away. */
  versions: number;
};
/** A new plan for this client from what was picked. The open one stays as it is. */
export type NewPlan = (input: {
  document: Doc;
  operationKey: string;
}) => Promise<{ status: 'ok'; plan: string } | { status: 'failed' }>;
/** What a coach says about a template beside its food. It is saved on its own, without a new version. */
export type TemplateFacts = {
  goal: PlanGoal | null;
  tags: string[];
  /** Revision of the two above: a change made against an older one is refused, not merged. */
  rev: number;
  favourite: boolean;
  uses: number;
  usedAt: string | null;
};
export type LabInit = {
  locale: 'ar' | 'en';
  workspaceId: string;
  clientId: string;
  clientName: string;
  userId: string;
  base: string;
  /** Where the client is, when the address there keeps more than the workspace. */
  home?: string;
  /** Names this one answer of the server, so the same answer shown again by the browser's Back is known. */
  stamp?: string;
  planId: string | null;
  doc: Doc;
  entries: NutritionSnapshotEntry[];
  version: number;
  revisions: RevisionRow[];
  plans: PlanRow[];
  /** The client's answered forms, newest first. The answers themselves are read only when they are opened. */
  submissions?: Submission[];
  /** The client's answers, when the page read them. Otherwise the lab asks once it is open. */
  profile?: ClientNutritionProfile;
  /** Makes a new plan from what was picked in the plan picker. */
  newPlanAction?: NewPlan;
  /** The lab is open on a template and not on a client's plan. `tags`: the ones used in this workspace. */
  template?: { facts: TemplateFacts; tags: string[] };
};

export type SaveState =
  'saved' | 'dirty' | 'saving' | 'offline' | 'failed' | 'conflict';
export type CardId = 'plans' | 'client' | 'calc';
export type Notice = {
  id: number;
  text: string;
  undo?: boolean;
  tone?: 'plain' | 'bad';
  /** A plan that was put away, to be brought back from here. */
  restore?: { row: PlanRow; open: boolean };
};
/** Said by the plan that opens after the one that was put away. */
let carried: { clientId: string; notice: Omit<Notice, 'id'> } | null = null;
/** Meals on their way in beside the day's own, or in their place. Both are ready, so changing one's mind is instant. */
export type Way = 'add' | 'replace';
export type Coming = {
  /** null for a whole plan: it can only take the place of the one that is here. */
  way: Way | null;
  docs: Record<Way, Doc> | null;
  fresh: ReadonlySet<Id>;
};
export type Proposal = {
  kind: 'scale' | 'balance' | 'bring';
  doc: Doc;
  changes: ScaleChange[];
  /** Text shown beside the result, for example what could not be reached. */
  detail?: string;
  /** The day it is about, and its calories before. */
  day?: number;
  was?: number;
  coming?: Coming;
  /** How it is named in the history, and what is said once it is taken. */
  done?: { label: string; say: string };
  /** Told once: whether it was taken. */
  onSettled?: (taken: boolean) => void;
  /** Where the coach was, for a suggestion that opens another day. */
  from?: { day: number; mealId: Id | null };
};
export type Dialog =
  | { kind: 'publish' }
  | { kind: 'shortcuts' }
  | { kind: 'paste'; text: string; mealId: Id | null }
  | { kind: 'borrow'; source?: { type: 'plan' | 'revision'; id: string } }
  /** `size`: the calories it is being kept at, to be told apart by. */
  | { kind: 'template'; size?: number }
  | { kind: 'archive' }
  | { kind: 'leave'; href: string }
  | { kind: 'assign'; from: DOMRect }
  | { kind: 'discard'; plan: PlanRow }
  /** The open plan was put away somewhere else, or is no longer this coach's to change. */
  | { kind: 'gone' }
  | { kind: 'picker'; to: 'add' | 'new' }
  | { kind: 'food'; food: LabFood }
  | { kind: 'actions' }
  | {
      kind: 'conflict';
      theirs: Doc;
      merged: Doc | null;
      conflicts: Conflict[];
      version: number;
    };

export type State = {
  init: LabInit;
  planId: string | null;
  plans: PlanRow[];
  revisions: RevisionRow[];
  history: History<Doc>;
  proposal: Proposal | null;
  /** null while the lab is open on a client's plan. */
  template: TemplateFacts | null;
  /** What the screen shows: the plan, or a suggestion waiting for a decision. */
  doc: Doc;
  totals: Totals;
  index: FoodIndex;
  search: SearchIndex;
  context: SearchContext;
  catalogue: 'loading' | 'ready' | 'failed';
  save: SaveState;
  /** Why the server takes no more changes of this plan, when it said so. Trying again by itself would never help. */
  barred: 'access' | 'gone' | 'either' | null;
  savedAt: number | null;
  view: 'day' | 'meal';
  density: 'detailed' | 'compact';
  day: number;
  mealId: Id | null;
  /** The food the keyboard is on. */
  cursor: Id | null;
  selected: ReadonlySet<Id>;
  swap: { itemId: Id; mode: 'replace' | 'add' } | null;
  noteOpen: string | null;
  /** A tool opened from the folded end column: the column is open for as long as it is used. */
  open: CardId | null;
  /** The tool the end column shows. */
  tool: CardId;
  /** Columns the coach folded, and the order they were last opened in. */
  folded: Cols<boolean>;
  recent: ColId[];
  /** Widths the coach pulled the side columns to. null is the usual one. */
  sizes: Sizes;
  /** Which columns are rails right now, with the window's width taken into account. */
  shape: Cols<boolean>;
  /** The end column is folded and open only for that tool. */
  lent: boolean;
  /** The window has no room for the day, the editor and a tool side by side. */
  tight: boolean;
  focus: boolean;
  lens: 'protein' | 'carbs' | 'fat' | null;
  rest: boolean;
  calc: Calc;
  /** The coach's own goals, kept in their account. The device holds a copy, so the first look is already theirs. */
  presets: GoalPresets;
  presetsVersion: number;
  profile: ClientNutritionProfile | null | undefined;
  memory: LabMemory | null;
  settings: CoachNutritionSettings;
  settingsVersion: number;
  dialog: Dialog | null;
  notice: Notice | null;
  /** Something was tried while a suggestion waits: how many times, so the question can answer each one. */
  asked: number;
  /** The question stands in the day's card and is in sight there. Otherwise it is asked above the plan. */
  asking: boolean;
  /** The slow wave over the donut's gauge. */
  breath: boolean;
  /** The client's whole form, opened to be read, and the part it was opened on. */
  reading: { part: string | null } | null;
  /** Another plan is on its way to the screen: this one is no longer to be written in. */
  leaving: boolean;
  /** False when an edit the server does not have could not be kept on this device either. */
  kept: boolean;
  /** Counts how often the name was asked for, so its field can answer each time. */
  naming: number;
};

const PREFS = (userId: string) => `lifter.nx.${userId}`;
const PRESETS = (userId: string) => `lifter.nx.goals.${userId}`;
/** Until the tab closes: a refresh must not lose what was typed, and nothing about a client stays behind. */
const CALC = (userId: string, clientId: string) =>
  `lifter.nx.calc.${userId}.${clientId}`;

type Prefs = Partial<
  Pick<
    State,
    'view' | 'density' | 'folded' | 'recent' | 'tool' | 'sizes' | 'breath'
  >
>;
const readJson = <T>(key: string): T | null => {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
};
const writeJson = (key: string, value: unknown) => {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: the lab still works, it only forgets */
  }
};

/** Answers already read in this tab, so moving between tabs of a client is one recorded read. */
const profiles = new Map<string, ClientNutritionProfile | null>();
const calcs = new Map<string, Calc>();
const reading = new Map<string, Promise<ClientNutritionProfile | null>>();

export const newId = () => crypto.randomUUID();

const DEFAULT_SETTINGS: CoachNutritionSettings = {
  preset: null,
  swaps: {},
  favourites: [],
  quickActions: ['swap', 'alternative', 'note'],
  singleKeys: true,
};

/**
 * Where each answer of the server was left in this tab. Back shows a page as the server first sent it, without asking
 * again: the plan would stand there with its old amounts. The lab goes on from where it was.
 */
type Left = Pick<
  LabInit,
  'planId' | 'doc' | 'version' | 'revisions' | 'plans'
> & { foods: LabFood[] };
const left = new Map<string, Left>();

export type Lab = ReturnType<typeof createLab>;

export function createLab(given: LabInit) {
  const again = given.stamp ? left.get(given.stamp) : undefined;
  const init: LabInit = again ? { ...given, ...again } : given;
  const docFoods = again ? again.foods : foodsFromEntries(init.entries);
  let catalogueFoods: LabFood[] = [];
  let extraFoods: LabFood[] = docFoods;
  const index = buildFoodIndex([], docFoods);
  const totals = computeTotals(init.doc, index);
  /* Every save of a template is a version for good. So nothing is sent while the coach writes: it is kept on this device, and
     goes in one press. */
  const template = init.template !== undefined;
  let state: State = {
    init,
    template: init.template?.facts ?? null,
    planId: init.planId,
    plans: init.plans,
    revisions: init.revisions,
    history: startHistory(init.doc),
    proposal: null,
    doc: init.doc,
    totals,
    index,
    search: [],
    context: {},
    catalogue: 'loading',
    save: 'saved',
    barred: null,
    savedAt: null,
    view: 'day',
    density: 'detailed',
    day: 0,
    mealId: days(init.doc)[0]?.meals[0]?.id ?? null,
    cursor: null,
    selected: new Set(),
    swap: null,
    noteOpen: null,
    open: null,
    tool: 'client',
    folded: { plan: false, meals: false, editor: false },
    recent: [],
    sizes: { plan: null, meals: null },
    shape: { plan: false, meals: false, editor: false },
    lent: false,
    tight: false,
    focus: false,
    lens: null,
    rest: false,
    calc: calcs.get(init.clientId) ?? startCalc(),
    presets: {},
    presetsVersion: 0,
    profile: template ? null : (profiles.get(init.clientId) ?? init.profile),
    memory: null,
    settings: DEFAULT_SETTINGS,
    settingsVersion: 0,
    dialog: null,
    notice: null,
    asked: 0,
    asking: false,
    breath: true,
    reading: null,
    leaving: false,
    naming: 0,
    kept: true,
  };
  /** What the server drew. A part of the page that wakes up late is compared with this, not with what came since. */
  const first = state;
  const listeners = new Set<() => void>();
  const get = () => state;
  const set = (patch: Partial<State>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };

  /* ---- Saving ------------------------------------------------------------------------------ */
  let saved = init.doc;
  let version = init.version;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<boolean> | null = null;
  let attempt = 0;
  let alive = true;
  /**
   * One key per attempt to save this exact plan on top of this exact version. Retrying the same request
   * repeats the key, so it is never applied twice; undoing back to an older plan is a new request.
   */
  let request: { doc: Doc; version: number; key: string } | null = null;
  const keyFor = (doc: Doc) => {
    if (request?.doc !== doc || request.version !== version)
      request = { doc, version, key: newId() };
    return request.key;
  };

  /* Written a moment after the hand rests: pulling a number would otherwise write the whole plan on every step. */
  let keeping: ReturnType<typeof setTimeout> | undefined;
  const backupSoon = () => {
    clearTimeout(keeping);
    keeping = setTimeout(backup, 250);
  };
  /** A template that has no place on the server yet. */
  const NEW = 'new';
  /** Edits the server does not have yet, for this coach only. Open while the page is. */
  let shelf: Shelf | null = null;
  const isKept = () => {
    const kept = shelf?.standing() !== 'lost';
    if (kept !== state.kept) set({ kept });
  };
  const backup = () => {
    clearTimeout(keeping);
    const place = state.planId ?? (template ? NEW : null);
    if (!place) return;
    const mine = state.history.present;
    /* Goal, tags and the star have no place of their own until the first save. */
    const facts = state.planId ? null : state.template;
    const chosen =
      facts && (facts.goal || facts.tags.length || facts.favourite)
        ? { goal: facts.goal, tags: facts.tags, favourite: facts.favourite }
        : undefined;
    if (mine === saved && !chosen) shelf?.drop(place);
    else shelf?.write(place, { base: saved, mine, version, facts: chosen });
    isKept();
  };

  function schedule(delay: number) {
    clearTimeout(timer);
    if (alive && !template) timer = setTimeout(() => void flush(), delay);
  }

  async function saveOnce(): Promise<boolean> {
    /* Somebody else is signed in now: nothing of this page may be saved under their name. */
    if (!stillHere()) return false;
    const doc = state.history.present;
    if (doc === saved) {
      if (state.save !== 'saved') set({ save: 'saved' });
      return true;
    }
    set({ save: 'saving' });
    const failed = () => {
      attempt += 1;
      set({ save: navigator.onLine ? 'failed' : 'offline' });
      schedule(Math.min(30_000, 2000 * 2 ** (attempt - 1)));
      return false;
    };
    try {
      if (!state.planId) {
        const made = await createPlan({
          workspaceId: init.workspaceId,
          clientId: init.clientId,
          document: doc,
          operationKey: keyFor(doc),
        });
        if (made.status !== 'ok') return failed();
        version = 1;
        saved = doc;
        attempt = 0;
        const url = `${init.base}&plan=${made.id}`;
        window.history.replaceState(window.history.state, '', url);
        set({
          planId: made.id,
          plans: [
            {
              id: made.id,
              title: doc.title,
              days: days(doc).length,
              editedAt: new Date().toISOString(),
              published: false,
              draft: 1,
              versions: 0,
            },
            ...state.plans,
          ],
        });
      } else {
        const result = await writeNutritionLab({
          mode: 'draft',
          workspaceId: init.workspaceId,
          id: state.planId,
          version,
          published: state.revisions[0]?.number ?? 0,
          operationKey: keyFor(doc),
          document: doc,
          title: '',
        });
        if (result.status === 'stale_version') return await catchUp();
        if (result.status === 'not_permitted') {
          /* It was there a moment ago. Trying again and again says nothing, so the coach is told, once. */
          attempt = 0;
          set({
            save: 'failed',
            barred: ('why' in result && result.why) || 'either',
            dialog: { kind: 'gone' },
          });
          return false;
        }
        if (result.status !== 'ok') return failed();
        version = result.version;
        saved = doc;
        attempt = 0;
      }
    } catch {
      return failed();
    }
    backup();
    const clean = state.history.present === saved;
    set({
      save: clean ? 'saved' : 'dirty',
      savedAt: Date.now(),
      barred: null,
    });
    if (!clean) schedule(600);
    return clean;
  }

  /** Saves now. Resolves true only when the server holds exactly what is on screen. */
  async function flush(): Promise<boolean> {
    clearTimeout(timer);
    if (state.save === 'conflict') return false;
    if (template) {
      backup();
      return state.history.present === saved;
    }
    if (running) await running;
    running = saveOnce().finally(() => {
      running = null;
    });
    return running;
  }

  /** The next version of the template, or the first one. The plans clients already have are copies: they stay as they are. */
  async function saveTemplate(): Promise<boolean> {
    if (state.save === 'saving' || state.save === 'conflict' || !free())
      return false;
    if (!stillHere()) return false;
    const doc = state.history.present;
    const name = nameOf(doc.title, init.locale).trim();
    if (doc === saved && state.planId) {
      notify(t('مفيش تعديل جديد يتحفظ.', 'There is nothing new to save.'));
      return true;
    }
    if (!days(doc).some((day) => day.meals.some((meal) => meal.items.length))) {
      notify(
        t('زوّد أكلة واحدة على الأقل الأول.', 'Add at least one food first.'),
      );
      return false;
    }
    if (!name) {
      notify(t('سمّي القالب الأول.', 'Give the template a name first.'));
      set({ naming: state.naming + 1 });
      return false;
    }
    set({ save: 'saving' });
    const result = await writeNutritionLab({
      mode: 'template',
      workspaceId: init.workspaceId,
      id: state.planId ?? undefined,
      version,
      published: 0,
      operationKey: keyFor(doc),
      title: name,
      document: doc,
    }).catch(() => null);
    if (result?.status === 'stale_version') return catchUp();
    if (result?.status === 'not_permitted') {
      /* It was there a moment ago. What is on screen can still become a template of its own. */
      set({ save: 'failed', dialog: { kind: 'template' } });
      notify(
        t(
          'القالب ده اتأرشف أو مابقاش مسموح لك تعدّله. احفظ شغلك قالب جديد.',
          'This template was archived, or you may no longer edit it. Save your work as a new one.',
        ),
        { tone: 'bad' },
      );
      return false;
    }
    if (result?.status !== 'ok' || !('id' in result) || !result.id) {
      set({ save: navigator.onLine ? 'failed' : 'offline' });
      notify(
        result?.status === 'invalid_input'
          ? t(
              'القالب ما اتحفظش: فيه أكلة أو كمية مش مظبوطة.',
              'Not saved: a food or an amount in it is not valid.',
            )
          : state.kept
            ? t(
                'القالب ما اتحفظش. تعديلك محفوظ على الجهاز، جرّب تاني.',
                'The template was not saved. Your edit is kept on this device; try again.',
              )
            : t(
                'القالب ما اتحفظش. ما تقفلش الصفحة، وجرّب تاني.',
                'The template was not saved. Keep the page open and try again.',
              ),
        { tone: 'bad' },
      );
      return false;
    }
    const first = !state.planId;
    version = result.version;
    saved = doc;
    if (first) {
      shelf?.drop(NEW);
      window.history.replaceState(
        window.history.state,
        '',
        `${init.base}&template=${result.id}`,
      );
    }
    set({
      planId: result.id,
      revisions: [
        {
          id: String(version),
          number: version,
          at: new Date().toISOString(),
          fromDraft: version,
        },
        ...state.revisions,
      ],
      save: state.history.present === saved ? 'saved' : 'dirty',
      savedAt: Date.now(),
    });
    backup();
    const facts = state.template!;
    if (first) {
      if (facts.goal || facts.tags.length)
        setFacts({ goal: facts.goal, tags: facts.tags });
      if (facts.favourite) setFacts({ favourite: true });
    }
    notify(
      first
        ? t('القالب اتحفظ.', 'Template saved.')
        : t(
            `نسخة ${version} اتحفظت. خطط العملاء زي ما هي.`,
            `Version ${version} saved. Clients’ plans stay as they are.`,
          ),
    );
    return true;
  }

  let factsRun: Promise<void> = Promise.resolve();
  /** Goal, tags or the star. Seen at once; when the server says no, only what this press changed goes back. */
  function setFacts(
    patch: Partial<Pick<TemplateFacts, 'goal' | 'tags' | 'favourite'>>,
  ) {
    const was = state.template;
    if (!was) return;
    set({ template: { ...was, ...patch } });
    /* A new template has nowhere to keep them yet: they go with its first version. */
    if (!state.planId) return backupSoon();
    const place = { workspaceId: init.workspaceId, templateId: state.planId };
    factsRun = factsRun.then(async () => {
      const now = state.template!;
      const reply = await (
        patch.favourite === undefined
          ? saveNutritionTemplateDetails({
              ...place,
              revision: now.rev,
              name: nameOf(saved.title, init.locale),
              goal: now.goal,
              tags: now.tags,
            })
          : favouriteNutritionTemplate({ ...place, on: patch.favourite })
      ).catch(() => ({ status: 'failed' as const }));
      if (reply.status === 'ok') {
        if ('revision' in reply)
          set({
            template: { ...state.template!, rev: Number(reply.revision) },
          });
        return;
      }
      /* Somebody else wrote them first: what is there now is shown, so the next press starts from it. */
      const fresh =
        reply.status === 'stale'
          ? await loadTemplate(place.workspaceId, place.templateId).catch(
              () => null,
            )
          : null;
      const back = Object.fromEntries(
        Object.keys(patch).map((key) => [key, was[key as keyof TemplateFacts]]),
      );
      set({ template: fresh?.facts ?? { ...state.template!, ...back } });
      notify(
        reply.status === 'stale'
          ? t(
              'حد غيّره قبلك. ده آخر شكل ليه.',
              'Someone changed it first. This is how it is now.',
            )
          : t('ما اتحفظش. جرّب تاني.', 'Not saved. Try again.'),
        { tone: 'bad' },
      );
    });
  }

  /** The plan or the template as it is on the server right now. */
  const latestOf = (id: string) =>
    template
      ? loadTemplate(init.workspaceId, id)
      : loadDraft(init.workspaceId, id);
  /** One saved version, exactly as it was. */
  const readRevision = (id: string) =>
    !state.planId
      ? Promise.resolve(null)
      : template
        ? loadTemplateVersion(init.workspaceId, state.planId, Number(id))
        : loadRevision(init.workspaceId, state.planId, id);

  /** Remembers the plan as the server has it now, for when the browser shows this same page again. */
  function keepPlace() {
    if (!given.stamp) return;
    const used = new Set<string>();
    for (const day of days(saved))
      for (const meal of day.meals)
        for (const item of meal.items)
          for (const food of [item, ...item.alternatives])
            used.add(foodKey(food.foodId, food.foodVersion));
    left.delete(given.stamp);
    left.set(given.stamp, {
      planId: state.planId,
      doc: saved,
      version,
      revisions: state.revisions,
      plans: state.plans,
      foods: [...used].flatMap((key) => state.index.byKey.get(key) ?? []),
    });
    if (left.size > 24) left.delete(left.keys().next().value!);
  }
  /** The browser showed an old page: another tab or another coach may have been here since. */
  async function lookAgain() {
    const latest = state.planId
      ? await latestOf(state.planId).catch(() => null)
      : null;
    if (!latest || latest.version <= version) return;
    if (running || state.history.present !== saved) return;
    learn(foodsFromEntries(latest.entries));
    saved = latest.doc;
    version = latest.version;
    show(latest.doc, { history: startHistory(latest.doc) });
    backup();
  }

  /** Someone saved this plan elsewhere. Different things combine; the same thing asks the coach. */
  async function catchUp(): Promise<boolean> {
    const latest = state.planId
      ? await latestOf(state.planId).catch(() => null)
      : null;
    if (latest && template)
      void loadTemplateVersions(init.workspaceId, state.planId!)
        .then((rows) => rows && alive && set({ revisions: rows }))
        .catch(() => undefined);
    if (!latest) {
      attempt += 1;
      set({ save: 'failed' });
      schedule(Math.min(30_000, 2000 * 2 ** (attempt - 1)));
      return false;
    }
    learn(foodsFromEntries(latest.entries));
    const mine = state.history.present;
    const merged = mergeDocs(saved, mine, latest.doc);
    if (merged && !merged.conflicts.length) {
      saved = latest.doc;
      version = latest.version;
      attempt = 0;
      show(merged.doc, {
        history: startHistory(merged.doc),
        ...(template ? { save: 'dirty' as const } : {}),
      });
      notify(
        template
          ? t(
              'القالب اتحفظ من مكان تاني. جمعنا التعديلين، راجع واحفظ.',
              'This template was saved elsewhere. Both edits are combined: look, then save.',
            )
          : t(
              'الخطة اتعدلت من مكان تاني. جمعنا التعديلين.',
              'This plan was edited elsewhere. Both edits are combined.',
            ),
      );
      schedule(50);
      return false;
    }
    set({
      save: 'conflict',
      dialog: {
        kind: 'conflict',
        theirs: latest.doc,
        merged: merged?.doc ?? null,
        conflicts: merged?.conflicts ?? [],
        version: latest.version,
      },
    });
    return false;
  }

  /** What this device kept and what was saved since touch the same thing. It exists only here, so the coach decides. */
  function askAbout(kept: { base: Doc; mine: Doc; version: number }) {
    saved = kept.base;
    version = kept.version;
    show(kept.mine, { history: startHistory(kept.mine), save: 'dirty' });
    void catchUp();
  }

  function resolveConflict(choice: 'mine' | 'theirs') {
    const dialog = state.dialog;
    if (dialog?.kind !== 'conflict') return;
    const next =
      choice === 'theirs'
        ? dialog.theirs
        : (dialog.merged ?? state.history.present);
    saved = dialog.theirs;
    version = dialog.version;
    set({ dialog: null, save: next === saved ? 'saved' : 'dirty' });
    show(next, { history: startHistory(next) });
    if (next !== saved) schedule(50);
    backup();
  }

  /* ---- Showing and editing ------------------------------------------------------------------ */
  const t = (ar: string, en: string) => {
    const said = init.template ? sayOf(ar, en, true) : null;
    return init.locale === 'ar' ? (said?.[0] ?? ar) : (said?.[1] ?? en);
  };

  function show(doc: Doc, patch: Partial<State> = {}) {
    const list = days(doc);
    const day = Math.min(patch.day ?? state.day, list.length - 1);
    const meals = list[day]?.meals ?? [];
    const wanted = 'mealId' in patch ? patch.mealId! : state.mealId;
    const mealId = meals.some((meal) => meal.id === wanted)
      ? wanted
      : (meals[0]?.id ?? null);
    const cursor = 'cursor' in patch ? patch.cursor! : state.cursor;
    const live = new Set<Id>();
    for (const meal of meals) for (const item of meal.items) live.add(item.id);
    const chosen = patch.selected ?? state.selected;
    const selected = [...chosen].every((id) => live.has(id))
      ? chosen
      : new Set([...chosen].filter((id) => live.has(id)));
    const swap = 'swap' in patch ? patch.swap! : state.swap;
    set({
      ...patch,
      doc,
      totals: computeTotals(doc, patch.index ?? state.index),
      day,
      mealId,
      cursor: cursor && live.has(cursor) ? cursor : null,
      selected,
      swap: swap && live.has(swap.itemId) ? swap : null,
    });
  }

  /** A plan is on its way to the server after any step. A template that is back where it was has nothing to save. */
  const stands = (doc: Doc): SaveState =>
    template && doc === saved && state.planId ? 'saved' : 'dirty';

  type EditOptions = {
    label: string;
    key?: string;
    mealId?: Id | null;
    cursor?: Id | null;
    day?: number;
    selected?: ReadonlySet<Id>;
    swap?: State['swap'];
    /** Say what happened, with a way back. For changes that are easy to miss or regret. */
    say?: string;
    still?: boolean;
  };
  /** Another plan is about to take this one's place. If it never comes, this one is given back. */
  function leave() {
    set({ leaving: true });
    window.setTimeout(() => alive && set({ leaving: false }), 8000);
  }
  /** False while a suggestion waits for its answer: nothing may drop it or keep it on the way to something else. */
  function free(): boolean {
    if (state.leaving) return false;
    if (!state.proposal) return true;
    set({ asked: state.asked + 1 });
    return false;
  }
  function edit(update: (doc: Doc) => Doc, options: EditOptions): boolean {
    if (!free()) return false;
    const before = state.history.present;
    const next = update(before);
    if (next === before) return false;
    if (!options.still) captureFlip();
    const history = push(state.history, next, {
      label: options.label,
      key: options.key,
      focus: state.cursor ?? state.mealId,
      at: Date.now(),
    });
    const patch: Partial<State> = { history, proposal: null };
    if (options.mealId !== undefined) patch.mealId = options.mealId;
    if (options.cursor !== undefined) patch.cursor = options.cursor;
    if (options.day !== undefined) patch.day = options.day;
    if (options.selected) patch.selected = options.selected;
    if (options.swap !== undefined) patch.swap = options.swap;
    if (state.save !== 'conflict') patch.save = stands(next);
    show(next, patch);
    if (options.say) notify(options.say, { undo: true });
    backupSoon();
    if (state.save !== 'conflict') schedule(600);
    return true;
  }

  function travel(step: (history: History<Doc>) => History<Doc>) {
    if (state.proposal) return propose(null);
    const next = step(state.history);
    if (next === state.history) return;
    captureFlip();
    together();
    const back =
      next.future.length > state.history.future.length
        ? next.future[0]?.step.focus
        : next.past.at(-1)?.step.focus;
    const patch: Partial<State> = {
      history: next,
      save: stands(next.present),
      notice: null,
    };
    if (back) {
      const item = findItem(next.present, back);
      const meal = item ?? findMeal(next.present, back);
      if (meal) {
        patch.day = meal.day.index;
        patch.mealId = meal.meal.id;
        if (item) patch.cursor = back;
      }
    }
    show(next.present, patch);
    backup();
    schedule(600);
  }

  function propose(proposal: Proposal | null) {
    together();
    const before = state.proposal;
    const was = proposal
      ? (before?.was ?? state.totals.days[state.day]?.all.kcal ?? 0)
      : 0;
    if ((proposal ?? before)?.kind === 'bring') captureFlip();
    const day = proposal?.day ?? state.day;
    show(proposal?.doc ?? state.history.present, {
      proposal: proposal && { ...proposal, was, day },
      ...(proposal ? { day } : before?.from),
    });
    if (!proposal) before?.onSettled?.(false);
  }
  function acceptProposal() {
    const proposal = state.proposal;
    if (!proposal) return;
    const done = proposal.done ?? {
      label: 'amounts',
      say: t('الكميات اتغيرت.', 'Amounts changed.'),
    };
    set({ proposal: null });
    edit(() => proposal.doc, { ...done, still: true });
    proposal.onSettled?.(true);
  }

  let notices = 0;
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  function notify(text: string, options: Omit<Notice, 'id' | 'text'> = {}) {
    clearTimeout(noticeTimer);
    set({ notice: { id: ++notices, text, ...options } });
    noticeTimer = setTimeout(
      () => set({ notice: null }),
      options.restore ? 9000 : options.undo || options.tone ? 6500 : 3800,
    );
  }

  /* ---- Putting a draft away ------------------------------------------------------------------ */

  /** Resolves to the address to go to, to `null` when the page stays, or to `false` when it was not put away. */
  async function discard(row: PlanRow): Promise<string | null | false> {
    const here = row.id === state.planId;
    const sorry = (ar: string, en: string) => {
      notify(t(ar, en), { tone: 'bad' });
      return false as const;
    };
    /* What is on its way to the server arrives first, so what comes back is all of it. */
    if (here && !(await flush()))
      return sorry(
        'الخطة لسه بتتحفظ. استنى ثانية وجرّب تاني.',
        'The plan is still saving. Wait a moment and try again.',
      );
    const result = await discardDraft({
      workspaceId: init.workspaceId,
      planId: row.id,
      version: here ? version : row.draft,
    }).catch(() => null);
    if (result?.status === 'published')
      return sorry(
        'العميل عنده نسخة من الخطة دي، فمش هينفع تترمي.',
        'The client has a version of this plan, so it cannot be discarded.',
      );
    if (result?.status === 'stale_version')
      return sorry(
        'حد عدّل فيها دلوقتي. افتحها وشوفها الأول.',
        'Someone just edited it. Open it and look first.',
      );
    if (result?.status !== 'ok')
      return sorry(
        'المسودة ما اترمتش. جرّب تاني.',
        'The draft was not discarded. Try again.',
      );
    const plans = state.plans.filter((plan) => plan.id !== row.id);
    const notice = {
      text: t('المسودة اترمت.', 'Draft discarded.'),
      restore: { row, open: here },
    };
    if (!here) {
      set({ plans });
      notify(notice.text, { restore: notice.restore });
      return null;
    }
    carried = { clientId: init.clientId, notice };
    shelf?.drop(row.id);
    leave();
    return plans[0] ? `${init.base}&plan=${plans[0].id}` : init.base;
  }
  /** Brings a plan back. Resolves to whether it is there again. */
  async function restore(row: PlanRow): Promise<boolean> {
    const result = await restoreDraft({
      workspaceId: init.workspaceId,
      planId: row.id,
    }).catch(() => null);
    if (result?.status !== 'ok') {
      notify(
        t(
          'المسودة ما رجعتش. جرّب تاني.',
          'The draft did not come back. Try again.',
        ),
        { tone: 'bad', restore: { row, open: false } },
      );
      return false;
    }
    if (!state.plans.some((plan) => plan.id === row.id))
      set({
        plans: [...state.plans, row].sort((a, b) =>
          b.editedAt.localeCompare(a.editedAt),
        ),
      });
    notify(t('المسودة رجعت زي ما كانت.', 'The draft is back as it was.'));
    return true;
  }
  /** What the client has takes the draft's place. One step, so one press undoes it. */
  async function backToPublished() {
    const live = state.revisions[0];
    if (!state.planId || !live?.id || !free()) return;
    if (template)
      return void edit(() => saved, {
        label: 'revert',
        say: t(
          `رجع لنسخة ${version} زي ما اتحفظت.`,
          `Back to version ${version}, as it was saved.`,
        ),
      });
    const found = await readRevision(live.id).catch(() => null);
    if (!found)
      return notify(
        t(
          'النسخة ما فتحتش. جرّب تاني.',
          'The version did not open. Try again.',
        ),
        { tone: 'bad' },
      );
    learn(foodsFromEntries(found.entries));
    edit(() => found.doc, {
      label: 'revert',
      say: t(
        `رجعت نسخة ${live.number} زي ما هي عند العميل.`,
        `Back to version ${live.number}, as the client has it.`,
      ),
    });
  }
  /** The open plan came back after it was put away somewhere else: what was written meanwhile is saved. */
  async function comeBack(): Promise<boolean> {
    const { planId } = state;
    if (!planId) return false;
    const result = await restoreDraft({
      workspaceId: init.workspaceId,
      planId,
    }).catch(() => null);
    if (result?.status !== 'ok') return false;
    set({ dialog: null, save: 'dirty' });
    return flush();
  }

  /* ---- Foods, memory, client ----------------------------------------------------------------- */
  /** The list's own index, made once for a list. Foods of the plan and foods met on the way are laid over it. */
  let listed: FoodIndex | undefined;
  function reindex() {
    const next = atOnce(foodIndexing([], extraFoods, listed));
    show(state.doc, { index: next });
  }
  function learn(foods: readonly LabFood[]) {
    const fresh = foods.filter(
      (food) => !state.index.byKey.has(foodKey(food.id, food.version)),
    );
    if (!fresh.length) return;
    extraFoods = [...extraFoods, ...fresh];
    reindex();
  }

  function refreshContext() {
    const inPlan = new Set<string>();
    for (const day of days(state.history.present))
      for (const meal of day.meals)
        for (const item of meal.items) inPlan.add(item.foodId);
    const disliked = new Set<string>();
    for (const tag of state.profile?.disliked ?? []) {
      if (tag.foodId) disliked.add(tag.foodId);
      const text = normalizeName(tag.label);
      if (text.length > 2)
        for (const food of catalogueFoods)
          if (foldedNames(food).some((name) => name.includes(text)))
            disliked.add(food.id);
    }
    const weighing = state.profile?.weighing?.value ?? '';
    set({
      context: {
        memory: memoryMap(state.memory),
        inPlan,
        favourites: new Set(state.settings.favourites),
        disliked,
        weighing: /before|raw|قبل/i.test(weighing)
          ? 'before'
          : /after|cooked|بعد/i.test(weighing)
            ? 'after'
            : null,
      },
    });
  }

  let taking = 0;
  /** A new list of foods. It is made ready beside the page, in short turns, and shown when all of it is. */
  async function takeFoods(foods: LabFood[]) {
    const mine = ++taking;
    const wanted = () => alive && mine === taking;
    const search = await inTurns(indexing(foods), wanted);
    const index = search && (await inTurns(foodIndexing(foods), wanted));
    if (!index || !(await inTurns(foldingNames(foods), wanted))) return;
    if (!wanted()) return;
    catalogueFoods = foods;
    listed = index;
    set({ search, catalogue: 'ready' });
    reindex();
    refreshContext();
  }

  async function loadResources() {
    keptFor(init.userId);
    const kept = await readFoods(init.userId);
    if (!alive) return;
    const asked = loadLabResources(init.workspaceId, have(kept)).catch(
      () => null,
    );
    // What this device has is there at once, whatever becomes of the question.
    const old = listOf(kept);
    if (old) void takeFoods(old);
    const answer = await asked;
    if (!alive) return;
    // Somebody else signed in from another tab: the answer is theirs, this lab is not.
    const loaded = answer?.person === init.userId ? answer : null;
    if (loaded) takeResources(loaded);
    const news = loaded?.foods
      ? await foodNews(init.userId, kept, loaded.foods, loadMoreFoods)
      : null;
    if (!alive) return;
    if (news?.status === 'new') await takeFoods(news.foods);
    else if (!old) set({ catalogue: 'failed' });
  }
  /** Asked by hand, where the list did not come: nobody has to leave the plan for that. */
  function foodsAgain() {
    if (state.catalogue !== 'failed') return;
    set({ catalogue: 'loading' });
    void loadResources();
  }
  function takeResources(
    loaded: NonNullable<Awaited<ReturnType<typeof loadLabResources>>>,
  ) {
    const patch: Partial<State> = { memory: loaded.memory };
    if (loaded.settings.status === 'ok') {
      const fresh = loaded.settings.version === 0;
      const settings = fresh ? DEFAULT_SETTINGS : loaded.settings.settings;
      patch.settings = settings;
      patch.settingsVersion = loaded.settings.version;
    }
    set(patch);
    if (loaded.presets.status === 'ok' && !presetsAsked) {
      const { presets, version } = loaded.presets;
      set({ presetsVersion: version });
      /* Made on this device before presets had a place in the account: they move there once. */
      if (version === 0 && Object.keys(state.presets).length) savePresets();
      else takePresets(presets);
    }
    refreshContext();
  }

  async function loadProfile() {
    if (!profiles.has(init.clientId) && init.profile)
      profiles.set(init.clientId, init.profile);
    if (profiles.has(init.clientId)) return refreshContext();
    let request = reading.get(init.clientId);
    if (!request) {
      request = loadClientProfile(init.workspaceId, init.clientId)
        .catch(() => null)
        .finally(() => reading.delete(init.clientId));
      reading.set(init.clientId, request);
    }
    const profile = await request;
    if (profile) profiles.set(init.clientId, profile);
    if (!alive) return;
    set({ profile });
    refreshContext();
  }

  /** Versions older than the ones already listed. False when there is nothing older or it could not be read. */
  async function olderRevisions() {
    const { planId, revisions } = state;
    const last = revisions.at(-1);
    if (!planId || !last || last.number <= 1) return false;
    const found = await (template ? loadTemplateVersions : loadRevisions)(
      init.workspaceId,
      planId,
      last.number,
    ).catch(() => null);
    if (!found?.length || !alive) return false;
    const known = new Set(state.revisions.map((entry) => entry.number));
    set({
      revisions: [
        ...state.revisions,
        ...found.filter((entry) => !known.has(entry.number)),
      ],
    });
    return true;
  }

  let settingsRun: Promise<void> = Promise.resolve();
  let presetsRun: Promise<void> = Promise.resolve();
  /** A goal was saved here before the account's answer came: that answer is older. */
  let presetsAsked = false;
  /** Personal defaults only. Never touches a saved plan. */
  function changeSettings(
    update: (settings: CoachNutritionSettings) => CoachNutritionSettings,
  ) {
    set({ settings: update(state.settings) });
    refreshContext();
    settingsRun = settingsRun.then(async () => {
      for (let i = 0; i < 2; i++) {
        const result = await saveCoachSettings(
          init.workspaceId,
          state.settings,
          state.settingsVersion,
        ).catch(() => null);
        if (result?.status === 'ok') {
          set({ settingsVersion: result.version });
          return;
        }
        if (result?.status !== 'stale_version') break;
        set({
          settingsVersion: result.version,
          settings: update(result.settings ?? state.settings),
        });
      }
      notify(
        t(
          'إعداداتك ما اتحفظتش. جرّب تاني.',
          'Your settings were not saved. Try again.',
        ),
        { tone: 'bad' },
      );
    });
  }

  const setCalc = (patch: Partial<Calc>) => {
    const calc = { ...state.calc, ...patch };
    calcs.set(init.clientId, calc);
    set({ calc });
    try {
      window.sessionStorage.setItem(
        CALC(init.userId, init.clientId),
        JSON.stringify(calc),
      );
    } catch {
      /* storage unavailable: it lasts as long as the page */
    }
  };

  /** Saves this coach's own version of a goal, or forgets it. No plan and no other client changes. */
  const setPreset = (goal: Goal, rules: Rules | null) =>
    changePresets((from) => {
      const presets = { ...from };
      if (rules) presets[goal] = rules;
      else delete presets[goal];
      return presets;
    });
  /** The equation and the way of counting activity this coach starts every client with. */
  const setMethod = (method: PresetMethod) =>
    changePresets((from) => ({ ...from, method }));
  function changePresets(change: (from: GoalPresets) => GoalPresets) {
    presetsAsked = true;
    takePresets(change(state.presets));
    savePresets(change);
  }
  function takePresets(presets: GoalPresets) {
    set({ presets });
    writeJson(
      PRESETS(init.userId),
      Object.keys(presets).length ? presets : null,
    );
  }
  /** One save after the other. When another device was first, this change is made again on what it saved. */
  function savePresets(change: (from: GoalPresets) => GoalPresets = (p) => p) {
    presetsRun = presetsRun.then(async () => {
      for (let turn = 0; turn < 3; turn++) {
        const result = await saveCoachPresets(
          state.presets,
          state.presetsVersion,
        ).catch(() => null);
        if (result?.status === 'ok')
          return set({ presetsVersion: result.version });
        if (result?.status !== 'stale_version') break;
        set({ presetsVersion: result.version });
        takePresets(change(result.presets));
      }
      notify(
        t(
          'بدايتك ما اتحفظتش في حسابك. جرّب تاني.',
          'Your start was not saved to your account. Try again.',
        ),
        { tone: 'bad' },
      );
    });
  }

  async function publish(
    operationKey: string,
    review: { facts: CheckedFacts; agreed: string[] },
  ) {
    if (!(await flush()) || !state.planId) return 'unsaved' as const;
    const result = await writeNutritionLab({
      mode: 'publish',
      workspaceId: init.workspaceId,
      id: state.planId,
      version,
      published: state.revisions[0]?.number ?? 0,
      operationKey,
      title: '',
      document: null,
      review,
    }).catch(() => ({ status: 'unavailable' as const }));
    if (result.status === 'ok') {
      const planId = state.planId;
      const rows = await loadRevisions(init.workspaceId, planId).catch(
        () => null,
      );
      set({
        revisions: rows ?? [
          {
            id: '',
            number: result.version,
            at: new Date().toISOString(),
            fromDraft: version,
          },
          ...state.revisions,
        ],
        plans: state.plans.map((plan) =>
          plan.id === planId ? { ...plan, published: true } : plan,
        ),
      });
    }
    return result.status;
  }

  /** Continue from a draft the server wrote itself, for example an approved client request. */
  function adopt(doc: Doc, nextVersion: number) {
    saved = doc;
    version = nextVersion;
    show(doc, { history: startHistory(doc), save: 'saved' });
    backup();
  }

  function remember(patch: Prefs & Partial<Pick<State, 'open'>>) {
    set(patch as Partial<State>);
    const { view, density, folded, recent, tool, sizes, breath } = state;
    writeJson(PREFS(init.userId), {
      breath,
      view,
      density,
      folded,
      recent,
      tool,
      sizes,
    });
  }

  /** Folds or opens a column. The last open one cannot be folded: the editor opens instead. */
  function fold(id: ColId, on: boolean) {
    /* Open only for a tool, it is folded already: putting the tool away is all there is to do. */
    if (id === 'plan' && on && state.lent) return remember({ open: null });
    const folded = { ...state.folded, [id]: on };
    if (folded.plan && folded.meals && folded.editor)
      folded[id === 'editor' ? 'meals' : 'editor'] = false;
    /* Opening a side column is the end of focus mode: the coach asked for more than the plan. */
    if (state.focus && !on && id !== 'editor') set({ focus: false });
    remember({
      folded,
      recent: on
        ? state.recent
        : [id, ...state.recent.filter((other) => other !== id)],
      // Folded, its own column takes the tool with it. Opened, it is open for good, or the day needs the room the tool
      // stands in: either way the tool is not a guest any more.
      ...(id === 'plan' || (id === 'meals' && !on && state.tight)
        ? { open: null }
        : {}),
    });
  }

  /** A link can open the lab on one state, for example `&show=calc-goal`. It is for this visit and is not remembered. */
  function openAt(what: string | null) {
    if (!what) return;
    const [place, line] = what.split('-');
    const open = { plan: false, meals: false, editor: false };
    /* In a narrow window one column gives way. It must not be the one the link is about. */
    if (/^(client|answers|versions|calc|equal)$/.test(place ?? ''))
      set({ recent: ['plan'] });
    /* Where even that column is a rail, `open` opens it for the tool. With the column open it says nothing. */
    if (place === 'client' || place === 'answers')
      set({
        tool: 'client',
        open: 'client',
        folded: open,
        reading: place === 'answers' ? { part: line ?? null } : null,
      });
    /* A tool with the whole desk to itself. */
    if (place === 'wide')
      set({
        tool:
          line === 'calc' ? 'calc' : line === 'versions' ? 'plans' : 'client',
        folded: { plan: false, meals: true, editor: true },
      });
    if (place === 'versions')
      set({ tool: 'plans', open: 'plans', folded: open });
    if (place === 'calc' || place === 'equal')
      set({
        tool: 'calc',
        open: 'calc',
        folded: open,
        calc: {
          ...state.calc,
          tab: place === 'equal' ? 'swap' : 'goal',
          line: LINES.find((id) => id === line) ?? null,
        },
      });
    if (place === 'dock')
      set({ folded: { ...open, plan: true }, tool: 'calc', open: 'calc' });
    if (place === 'rails')
      set({ folded: { ...open, plan: true, meals: true } });
    if (place === 'meal') set({ view: 'meal', folded: open });
    if (place === 'compact') set({ density: 'compact', folded: open });
    if (place === 'picker')
      set({ dialog: { kind: 'picker', to: line === 'new' ? 'new' : 'add' } });
  }

  /** Everything that needs a browser. Returns the clean-up. */
  function start() {
    alive = true;
    const prefs = readJson<Prefs>(PREFS(init.userId));
    if (prefs)
      set({
        view: prefs.view === 'meal' ? 'meal' : 'day',
        density: prefs.density === 'compact' ? 'compact' : 'detailed',
        tool:
          prefs.tool === 'plans' || prefs.tool === 'calc'
            ? prefs.tool
            : 'client',
        folded: {
          plan: prefs.folded?.plan === true,
          meals: prefs.folded?.meals === true,
          editor: prefs.folded?.editor === true,
        },
        recent: Array.isArray(prefs.recent) ? prefs.recent.slice(0, 3) : [],
        sizes: {
          plan: Number(prefs.sizes?.plan) || null,
          meals: Number(prefs.sizes?.meals) || null,
          wide: Number(prefs.sizes?.wide) || null,
        },
        breath: prefs.breath !== false,
      });
    set({ presets: usablePresets(readJson(PRESETS(init.userId))) });
    if (!calcs.has(init.clientId))
      try {
        const typed = JSON.parse(
          window.sessionStorage.getItem(CALC(init.userId, init.clientId)) ??
            'null',
        ) as Partial<Calc> | null;
        if (typed) {
          const calc = { ...startCalc(), ...typed };
          calcs.set(init.clientId, calc);
          set({ calc });
        }
      } catch {
        /* unreadable: the client's own answers are used */
      }
    openAt(new URLSearchParams(window.location.search).get('show'));
    if (carried?.clientId === init.clientId) {
      const { text, ...options } = carried.notice;
      notify(text, options);
    }
    carried = null;
    const place = state.planId ?? (template ? NEW : null);
    const own = (shelf = openShelf(
      init.userId,
      template
        ? { kind: 'nutrition_template', workspace: init.workspaceId }
        : {
            kind: 'nutrition_plan',
            workspace: init.workspaceId,
            client: init.clientId,
          },
    ));
    own.onChange(isKept);
    const bringBack = () => {
      if (!place) return;
      const kept = own.read<{
        base: Doc;
        mine: Doc;
        version: number;
        facts?: Partial<TemplateFacts>;
      }>(place);
      if (kept?.facts && state.template && !state.planId)
        set({ template: { ...state.template, ...kept.facts } });
      if (kept?.mine && state.history.present === saved) {
        const merged =
          kept.version === version
            ? { doc: kept.mine, conflicts: [] }
            : mergeDocs(kept.base, kept.mine, saved);
        if (merged && !merged.conflicts.length && !same(merged.doc, saved)) {
          show(merged.doc, {
            history: push(startHistory(saved), merged.doc, {
              label: 'restore',
              at: Date.now(),
            }),
            save: 'dirty',
          });
          notify(
            t(
              'رجّعنا تعديلات ماكانتش اتحفظت.',
              'Brought back edits that were not saved.',
            ),
            { undo: true },
          );
          schedule(600);
        } else if (template && (!merged || merged.conflicts.length > 0)) {
          askAbout(kept);
        } else backup();
      }
    };
    if (place && own.waits(place))
      void own.ready().then((open) => {
        if (open && alive && shelf === own) bringBack();
      });
    const online = () => {
      attempt = 0;
      if (state.history.present !== saved && state.save !== 'conflict')
        schedule(0);
    };
    const hidden = () => {
      if (document.visibilityState !== 'hidden') return;
      backup();
      void flush();
    };
    const leaving = (event: BeforeUnloadEvent) => {
      if (state.history.present === saved) return;
      backup();
      /* Signing out: what is kept for this coach alone is still theirs afterwards. */
      if (isSignOut(event)) {
        /* A plan that clashes with another version may not come back by itself. */
        if (
          own.standing() !== 'kept' ||
          (!template && state.save === 'conflict')
        )
          event.preventDefault();
        return;
      }
      /* A template is saved only by its button, so leaving it unsaved is always worth a question. */
      if (template) return event.preventDefault();
      /* The owner's shell asks this too, before its own links. Then the page stays, and what is written is saved on the
         way out: only when it cannot be saved is there something to ask about. */
      if (
        !event.isTrusted &&
        (state.save === 'dirty' || state.save === 'saving')
      )
        return void flush();
      event.preventDefault();
    };
    if (again) void lookAgain();
    window.addEventListener('online', online);
    window.addEventListener('beforeunload', leaving);
    document.addEventListener('visibilitychange', hidden);
    void loadResources();
    if (!template) void loadProfile();
    return () => {
      keepPlace();
      void flush()
        .then(keepPlace)
        .finally(() => own.close());
      alive = false;
      clearTimeout(timer);
      clearTimeout(noticeTimer);
      window.removeEventListener('online', online);
      window.removeEventListener('beforeunload', leaving);
      document.removeEventListener('visibilitychange', hidden);
    };
  }

  return {
    get,
    first: () => first,
    set,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    t,
    edit,
    undo: () => travel(undoStep),
    redo: () => travel(redoStep),
    propose,
    free,
    acceptProposal,
    leave,
    notify,
    learn,
    foodsAgain,
    flush,
    saveTemplate,
    setFacts,
    readRevision,
    publish,
    discard,
    restore,
    comeBack,
    backToPublished,
    olderRevisions,
    /** The client's answers, asked for once however many places want them. */
    readProfile: loadProfile,
    adopt,
    resolveConflict,
    remember,
    fold,
    setPreset,
    setMethod,
    changeSettings,
    setCalc,
    refreshContext,
    draftVersion: () => version,
    isDirty: () => state.history.present !== saved,
    /** What was saved last, to say how far the open one has moved from it. */
    saved: () => saved,
    isPublished: () =>
      state.history.present === saved &&
      state.revisions[0]?.fromDraft === version,
    start,
  };
}

export const LabContext = createContext<Lab | null>(null);
export function useLabStore(): Lab {
  const lab = useContext(LabContext);
  if (!lab) throw new Error('Nutrition lab store missing');
  return lab;
}
/** Selectors must return a value that is stable while nothing changed. */
export function useLab<T>(select: (state: State) => T): T {
  const lab = useLabStore();
  return useSyncExternalStore(
    lab.subscribe,
    () => select(lab.get()),
    () => select(lab.first()),
  );
}
export const useT = () => useLabStore().t;
/** Whether this is a template. It never changes while the lab is open. */
export const useIsTemplate = () =>
  useLabStore().get().init.template !== undefined;

/** A meal on its way in, among the day's own. */
export const isFresh = (proposal: Proposal | null, id: Id) =>
  proposal?.coming?.way === 'add' && proposal.coming.fresh.has(id);
/** Whether the day has the row that tells training from rest: for meals of its own, or for ones on their way in. */
export const hasKinds = (state: State) =>
  [state.history.present, state.doc].some((doc) =>
    days(doc)[state.day]?.meals.some((meal) => meal.trainingOnly),
  );
/** A choice of foods asks in its own strip. Everything else is asked beside the day, or above the plan. */
export const asks = (proposal: Proposal | null) =>
  proposal !== null && proposal.kind !== 'scale';

export const currentDay = (state: State): DayView =>
  days(state.doc)[state.day] ?? days(state.doc)[0]!;
export const nameOf = (
  names: { ar?: string; en?: string } | null | undefined,
  locale: 'ar' | 'en',
) => names?.[locale] || names?.en || names?.ar || '';
