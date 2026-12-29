'use client';

/* The lab on a client's real plans: what the server sent becomes what the lab edits, and every change goes back. */
import { publishWorkoutPlanAction } from '../../app/(app)/plans/publish-actions';
import { openShelf, type Shelf } from '../../lib/device/drafts';
import { isSignOut, stillHere } from '../../lib/device/here';
import { createOwnSync, type Own } from '../../lib/workout-lab/account';
import type { IntakeFacts } from '../../lib/workout-lab/intake';
import { countChanges, diffPrograms } from '../../lib/workout-lab/diff';
import { copyDay, settled } from '../../lib/workout-lab/ops';
import {
  fromStored,
  toStored,
  type Stored,
  type Tongue,
} from '../../lib/workout-lab/stored';
import { speaksArabic } from '../../lib/workout-lab/spoken';
import { createSync, type Page } from '../../lib/workout-lab/sync';
import type { Id, Program } from '../../lib/workout-lab/types';
import type {
  WorkoutDocumentV1,
  WorkoutExerciseReference,
} from '../../lib/workout-planner/document';
import { saveWorkoutLabDraft } from '../workout-planner/workout-lab-actions';
import {
  setBeyond,
  type Client,
  type Plan,
  type SceneData,
  type Source,
  type Version,
} from './client';
import { EXERCISE_BY_ID, meet, refOf, stock, stranger } from './data/library';
import {
  createWorkoutLabPlan,
  readWorkoutLabBeyond,
  readWorkoutLabExcel,
  saveWorkoutLabOwn,
  setLabPlanLabel,
  type BeyondPlan,
} from './server/actions';
import type { LiveData, LivePlan } from './server/load';
import { createLab, exercise, type Lab, type Live, type Locale } from './store';

export type LiveInit = {
  workspaceId: string;
  clientId: string;
  clientName: string;
  userId: string;
  selected?: string;
  /** The subscription has run out, so nothing can be published. The server decides that again. */ ended?: boolean;
  data: LiveData;
};

export const when = (iso: string, long = false): { ar: string; en: string } => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { ar: '', en: '' };
  const year =
    d.getFullYear() !== new Date().getFullYear() || long
      ? ({ year: 'numeric' } as const)
      : {};
  const say = (l: string) =>
    new Intl.DateTimeFormat(l, {
      timeZone: 'Africa/Cairo',
      day: 'numeric',
      month: 'long',
      ...year,
    }).format(d);
  return { ar: say('ar-EG-u-nu-latn'), en: say('en') };
};
const NONE = { ar: '', en: '' };
export function clientOf(
  id: string,
  name: string,
  facts: IntakeFacts | null,
): Client {
  const first = name.trim().split(/\s+/)[0] || name;
  const at = facts?.submittedAt ? when(facts.submittedAt) : null;
  return {
    id,
    name: { ar: name, en: name },
    first: { ar: first || 'العميل', en: first || 'the client' },
    goal: facts?.goal ?? NONE,
    level: NONE,
    place: NONE,
    days: facts?.days ?? null,
    minutes: facts?.minutes ?? null,
    equipment: null,
    care: facts?.care ? { ar: facts.care, en: facts.care } : null,
    answers: facts?.answers ?? [],
    answered: at
      ? { ar: `من الاستمارة، ${at.ar}`, en: `From the intake form, ${at.en}` }
      : facts
        ? { ar: 'لسه مفيش استمارة', en: 'No intake form yet' }
        : {
            ar: 'الإجابات مش متاحة ليك هنا',
            en: 'The answers are not open to you here',
          },
  };
}

/* ---- what a plan wrote down about its exercises ---- */
/** The exact words of the plan as it was opened: an exercise that was not touched keeps the version it was written with. */
const pins = new Map<Id, Stored>();
const seenRefs = new Map<Id, WorkoutExerciseReference>();
const tongueOf = (ar: boolean): Tongue => ({
  ar,
  nameOf: (id) => exercise(id).en,
  sidesOf: (id) => exercise(id).perSide,
});
function remember(doc: WorkoutDocumentV1, pin: boolean) {
  for (const i of doc.days.flatMap((d) => d.items)) {
    const ref = i.exercise as WorkoutExerciseReference,
      item = i as Record<string, unknown>;
    if (!EXERCISE_BY_ID.has(ref.identity_id))
      meet([stranger(ref.identity_id, String(item.name))]);
    seenRefs.set(ref.identity_id, ref);
    for (const a of i.alternatives as WorkoutExerciseReference[]) {
      if (!EXERCISE_BY_ID.has(a.identity_id))
        meet([stranger(a.identity_id, '—')]);
      seenRefs.set(a.identity_id, a);
    }
    if (pin)
      pins.set(i.id, {
        ref,
        name: String(item.name),
        ...(typeof item.description === 'string' && item.description
          ? { description: item.description }
          : {}),
      });
  }
}
/** The program as it is stored, in the exact words it was opened with. */
export function write(program: Program, ar: boolean): string {
  const refs = (ex: Id, item?: Id): Stored => {
    const was = item ? pins.get(item) : undefined;
    if (was && was.ref.identity_id === ex) return was;
    const ref = refOf(ex) ?? seenRefs.get(ex);
    if (!ref) throw new Error(`No reference for exercise ${ex}`);
    return { ref, name: exercise(ex).en };
  };
  return JSON.stringify(toStored(program, refs, tongueOf(ar)).document);
}
export const opened = (doc: WorkoutDocumentV1, pin = false): Program => {
  remember(doc, pin);
  return fromStored(doc, tongueOf(false));
};
const versionsOf = (p: LivePlan): Version[] =>
  p.revisions.map((r) => ({
    v: r.number,
    id: r.id,
    when: when(r.at),
    name: r.name,
    program: opened(r.document),
  }));

/* One word for the next page: which plan was just made of work left behind. */
const WORD = 'lifter-lab-own-plan';
const leaveWord = (plan: Id) => {
  try {
    sessionStorage.setItem(WORD, plan);
  } catch {
    /* the plan is there without the sentence */
  }
};
const hadWord = (plan: Id) => {
  try {
    const word = sessionStorage.getItem(WORD);
    sessionStorage.removeItem(WORD);
    return word === plan;
  } catch {
    return false;
  }
};

/* ---- a change that could not be sent waits on this device ---- */
type Kept = { version: number; document: string; key: string; at?: number };
export const shelfOf = (init: LiveInit) =>
  openShelf(init.userId, {
    kind: 'workout_plan',
    workspace: init.workspaceId,
    client: init.clientId,
  });

/** Another plan or template: nothing of the one before is left. */
export function prepare(library: LiveData['library'], workspaceId: string) {
  stock(library, workspaceId);
  pins.clear();
  seenRefs.clear();
  setBeyond({ sources: [], past: [] });
}
/** The coach's own things: this device's copy is there at once and without a connection, the account is what every
 *  device shares. */
export function ownOf(
  userId: string,
  answered: LiveData['own'],
  show: (own: Own) => void,
) {
  const place = `lifter.ec.mine.${userId}`;
  return createOwnSync(
    {
      send: saveWorkoutLabOwn,
      read: () => {
        try {
          return JSON.parse(localStorage.getItem(place) ?? 'null');
        } catch {
          return null;
        }
      },
      write: (v) => {
        try {
          localStorage.setItem(place, JSON.stringify(v));
        } catch {
          /* private window */
        }
      },
      show,
    },
    answered,
  );
}
/** Plans from outside, as the lab offers them, and the coach's habits read from them. */
export function bringIn(list: readonly BeyondPlan[]) {
  const read = list.map((b) => ({ b, program: opened(b.document) }));
  setBeyond({
    sources: read
      .filter(({ b }) => b.kind === 'template' || b.whose)
      .map(({ b, program }) => sourceOf(b, program)),
    past: read.filter(({ b }) => b.mine && b.whose).map((x) => x.program),
  });
}

export function openLive(
  init: LiveInit,
  locale: Locale,
  shelf: Shelf,
): { lab: Lab; close: () => void } {
  const { workspaceId, clientId, userId, data, ended } = init,
    ar = locale === 'ar';
  prepare(data.library, workspaceId);
  const keep = (plan: Id, k: Kept | null) =>
    k ? shelf.write(plan, { ...k, at: Date.now() }) : shelf.drop(plan);

  /** Every plan speaks one language in the lines the lab adds: the one it already speaks, or this coach's. */
  const tongues = new Map<Id, boolean>();
  const speaks = (id: Id) => tongues.get(id) ?? ar;
  const waiting = new Map<Id, Kept>();
  /** The same, but the plan was changed somewhere else meanwhile: shown as it was left, and never written over the other. */
  const behind = new Map<Id, Kept>();
  const newest = new Map<Id, { at: number; changes: number; days: string[] }>();
  const plans = [...data.plans]
    .sort(
      (a, b) =>
        Number(a.archived) - Number(b.archived) ||
        (a.position ?? 1e6) - (b.position ?? 1e6),
    )
    .map((p): Plan => {
      const said = speaksArabic(
        p.document.days.flatMap((d) =>
          d.items.map((i) =>
            String((i as Record<string, unknown>).notes ?? ''),
          ),
        ),
      );
      if (said !== null) tongues.set(p.id, said);
      let program = opened(p.document, true);
      /* Written here while there was no connection: it goes on from there. */
      const k = shelf.read<Kept>(p.id);
      if (k) {
        try {
          const mine = opened(
            JSON.parse(k.document) as WorkoutDocumentV1,
            true,
          );
          /* The answer got lost, not the work: the server has the very same text. */
          const there =
            k.version !== p.version &&
            write(settled(mine), speaks(p.id)) ===
              write(settled(program), speaks(p.id));
          if (!there) {
            if (k.version === p.version) waiting.set(p.id, k);
            else {
              behind.set(p.id, k);
              const differ = diffPrograms(settled(mine), settled(program));
              newest.set(p.id, {
                at: Date.parse(p.editedAt),
                changes: countChanges(differ),
                /* By their names on the screen: this coach's own, or the new name of a day that is only there. */
                days: differ.flatMap((d) => (d.was ?? d.now)?.title || []),
              });
            }
            program = mine;
          }
        } catch {
          /* unreadable: the server's own stands */
        }
      }
      if (k && !waiting.has(p.id) && !behind.has(p.id)) keep(p.id, null);
      return {
        id: p.id,
        name: p.name,
        program,
        versions: versionsOf(p),
        when: when(p.editedAt),
        past: [],
        future: [],
        ...(p.archived ? { archived: true } : {}),
      };
    });
  const first =
    plans.find((p) => p.id === init.selected) ??
    plans.find((p) => !p.archived) ??
    null;
  const scene: SceneData = {
    client: clientOf(clientId, init.clientName, data.facts),
    name: first?.name ?? '',
    program: first?.program ?? { note: '', days: [] },
    versions: first?.versions ?? [],
    blocked: ended ? ['subscription'] : [],
    planId: first?.id ?? `p-${Date.now()}`,
    shelf: plans.filter((p) => p !== first).map((p) => p),
  };
  const lab = createLab(scene, 'live', locale);

  const pageOf = (p: {
    id: Id;
    name: string;
    program: Program;
    archived?: boolean;
  }): Page => {
    const program = settled(p.program);
    return {
      id: p.id,
      name: p.name.trim().slice(0, 120),
      archived: Boolean(p.archived),
      document: write(program, speaks(p.id)),
      blank: !program.days.length,
    };
  };
  const texts = new WeakMap<Program, { id: Id; page: Page }>();
  /* A plan that was not touched is not written out again. */
  const page = (p: Parameters<typeof pageOf>[0]): Page => {
    const have = texts.get(p.program);
    if (have?.id === p.id)
      return {
        ...have.page,
        name: p.name.trim().slice(0, 120),
        archived: Boolean(p.archived),
      };
    const made = pageOf(p);
    texts.set(p.program, { id: p.id, page: made });
    return made;
  };
  const pages = (): Page[] => {
    const s = lab.get();
    return [{ id: s.planId, name: s.name, program: s.program }, ...s.shelf].map(
      page,
    );
  };
  const address = () => {
    const { planId } = lab.get(),
      url = new URL(window.location.href);
    if (planId.startsWith('p-')) url.searchParams.delete('plan');
    else url.searchParams.set('plan', planId);
    if (url.href !== window.location.href)
      window.history.replaceState(window.history.state, '', url);
  };
  const isKept = () => {
    const kept = shelf.standing() !== 'lost';
    if (lab.get().kept !== kept) lab.set({ kept });
  };
  shelf.onChange(isKept);
  const sync = createSync(
    {
      async save({ planId, version, document, key }) {
        /* Somebody else is signed in now: nothing of this page may be saved under their name. */
        if (!stillHere()) return { status: 'unavailable' };
        keep(planId, {
          version,
          document: JSON.stringify(document),
          key,
        });
        isKept();
        const r = await saveWorkoutLabDraft({
          planId,
          expectedDraftVersion: version,
          content: { kind: 'workout', schemaVersion: 1, document },
          operationKey: key,
          intent: 'autosave',
        });
        if (r.status === 'ok') keep(planId, null);
        return r.status === 'ok'
          ? { status: 'ok', version: r.receipt.draftVersion }
          : { status: r.status };
      },
      label: async (input) =>
        stillHere()
          ? setLabPlanLabel({ workspaceId, ...input })
          : { status: 'unavailable' },
      create: async (input) =>
        stillHere()
          ? createWorkoutLabPlan({ workspaceId, clientId, ...input })
          : { status: 'unavailable' },
    },
    {
      state: (save) => {
        if (lab.get().save !== save) lab.set({ save });
      },
      pages,
      online: () => navigator.onLine,
      hold({ planId, ...k }) {
        const kept = stillHere() && keep(planId, k) === true;
        isKept();
        return kept;
      },
      created: (local, real) => {
        const s = lab.get();
        tongues.set(real, speaks(local));
        lab.set({
          ...(s.planId === local ? { planId: real } : {}),
          shelf: s.shelf.map((p) => (p.id === local ? { ...p, id: real } : p)),
        });
        address();
      },
    },
  );
  /* What the server confirmed is its own text, not ours: a plan is written again only when it says something else. */
  for (const p of data.plans) {
    const now = plans.find((x) => x.id === p.id)!;
    sync.track(
      page({
        ...now,
        program:
          waiting.has(p.id) || behind.has(p.id)
            ? fromStored(p.document, tongueOf(false))
            : now.program,
      }),
      behind.get(p.id)?.version ?? p.version,
      p.position,
      behind.get(p.id) ?? waiting.get(p.id),
      behind.has(p.id),
    );
  }
  if (behind.size) lab.set({ save: 'stale' });

  let last = lab.get().planId,
    stopped = false;
  const off = lab.subscribe(() => {
    const { planId } = lab.get();
    if (planId !== last) {
      last = planId;
      address();
    }
  });
  const flush = () => {
    if (sync.isDirty()) void sync.flush();
    if (own.dirty()) void own.flush();
  };
  const hide = () => {
    if (document.visibilityState === 'hidden') flush();
  };
  const leave = (e: BeforeUnloadEvent) => {
    /* Signing out: what the server does not have yet is kept for this coach alone, and is still theirs afterwards. */
    if (isSignOut(e)) {
      const left = sync.unsent();
      if (!left || !left.every(({ planId, ...k }) => shelf.write(planId, k)))
        e.preventDefault();
      if (left?.length) flush();
      return;
    }
    if (!sync.isDirty()) return;
    flush();
    /* The app's own shell asks this as well, before its links. The page stays then and what is written is on its way: only
       when it cannot be saved is there something to ask about. */
    if (e.isTrusted || !['saved', 'saving'].includes(lab.get().save))
      e.preventDefault();
  };
  window.addEventListener('online', flush);
  document.addEventListener('visibilitychange', hide);
  window.addEventListener('beforeunload', leave);

  const own = ownOf(userId, data.own, (v) => lab.showMine(v));

  let asked = false;
  let mine: { from: unknown; text: string; key: string } | null = null;
  let sending: { what: string; key: string } | null = null;
  const live: Live = {
    who: userId,
    own,
    changed: sync.changed,
    more() {
      if (asked) return;
      asked = true;
      lab.set({ more: 'coming' });
      void readWorkoutLabBeyond({ workspaceId, clientId })
        .catch(() => null)
        .then((list) => {
          if (stopped) return;
          if (!list) {
            asked = false;
            return lab.set({ more: 'failed' });
          }
          bringIn(list);
          lab.set({ more: 'here' });
        });
    },
    async publish() {
      if (!stillHere()) return { why: 'permission' };
      const plan = lab.get().planId;
      const saved = await sync.flush();
      const id = sync.realOf(plan),
        version = sync.version(plan);
      if (!saved || version === undefined)
        return {
          why: sync.isStale(id)
            ? 'stale'
            : lab.get().save === 'refused'
              ? 'permission'
              : 'failed',
        };
      const last = lab.get().versions[0]?.v ?? 0;
      /* The same text pressed again after an answer that was lost gets its first answer, not a second version. */
      const what = `${id} ${version} ${last}`;
      if (sending?.what !== what) sending = { what, key: crypto.randomUUID() };
      const r = await publishWorkoutPlanAction({
        planId: id,
        expectedDraftVersion: version,
        expectedPublishedRevision: last,
        operationKey: sending.key,
      }).catch(() => ({ status: 'unavailable' as const }));
      if (r.status === 'unavailable') return { why: 'lost' };
      if (r.status === 'ok')
        return { v: r.receipt.revisionNumber, id: r.receipt.revisionId };
      return {
        why:
          r.status === 'not_permitted'
            ? 'reason' in r && r.reason === 'intake_required'
              ? 'intake'
              : 'permission'
            : r.status === 'capacity_reached'
              ? 'seats'
              : r.status === 'stale_version'
                ? 'stale'
                : r.status === 'invalid_document' && r.reason
                  ? r.reason
                  : 'failed',
      };
    },
    keepMine() {
      const s = lab.get();
      if (s.copying || !stillHere()) return;
      const text = write(
        { ...s.program, days: s.program.days.map((d) => copyDay(d)) },
        speaks(s.planId),
      );
      /* An answer that was lost on the way: the same press again must not make a second plan. */
      if (mine?.from !== s.program)
        mine = { from: s.program, text, key: crypto.randomUUID() };
      lab.set({ copying: true });
      const id = `p-${Date.now()}`;
      tongues.set(id, speaks(s.planId));
      void createWorkoutLabPlan({
        workspaceId,
        clientId,
        title:
          `${s.name || lab.t('الخطة', 'Plan')} ${lab.t('(نسختي)', '(mine)')}`.slice(
            0,
            120,
          ),
        document: JSON.parse(mine.text),
        key: mine.key,
      })
        .then((r) => {
          if (r.status !== 'ok' || !r.planId) throw new Error(r.status);
          const url = new URL(window.location.href);
          url.searchParams.set('plan', r.planId);
          /* Only now: until there is a copy, what waits here is the only one. */
          keep(s.planId, null);
          window.removeEventListener('beforeunload', leave);
          leaveWord(r.planId);
          window.location.assign(url);
        })
        .catch(() => {
          lab.set({ copying: false });
          lab.say(
            lab.t(
              'النسخة ماتعملتش. جرّب تاني',
              'The copy could not be made. Try again',
            ),
          );
        });
    },
    openNewest() {
      keep(lab.get().planId, null);
      window.removeEventListener('beforeunload', leave);
      window.location.reload();
    },
    behind: (plan) => sync.isStale(sync.realOf(plan)),
    leftAt: (plan) => behind.get(plan)?.at ?? null,
    newest: (plan) => newest.get(plan) ?? null,
    again: () => void sync.flush(),
    print: (revision) => {
      window.open(
        `/workouts/print?revision=${encodeURIComponent(revision)}&locale=${locale}`,
        '_blank',
        'noopener',
      );
    },
    excel: (revision) => readWorkoutLabExcel({ revisionId: revision, locale }),
    async prompt(revision) {
      const r = await fetch(
        `/api/workouts/copy-prompt?revision=${encodeURIComponent(revision)}&locale=${locale}`,
        { credentials: 'same-origin' },
      );
      const body = (await r.json()) as { status?: string; prompt?: string };
      if (!r.ok || body.status !== 'ok' || !body.prompt)
        throw new Error('prompt');
      return body.prompt;
    },
  };
  lab.attach(live);
  if (first && hadWord(first.id))
    lab.say(
      lab.t(
        'بتاعتك بقت خطة لوحدها. التانية لسه في قايمة الخطط',
        'Yours is its own plan now. The other one is still in the plans menu',
      ),
    );
  if (waiting.size) sync.changed();
  /* The address says which plan this is, so a reload or a copied link opens the same one. */
  address();
  /* The coach's habits and the plans to borrow from arrive once the page stands. */
  const idle = setTimeout(live.more, 1200);
  return {
    lab,
    close() {
      stopped = true;
      clearTimeout(idle);
      off();
      flush();
      window.removeEventListener('online', flush);
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('beforeunload', leave);
      sync.close();
      own.close();
      /* The last save is on its way: its copy goes when it arrives. */
      void sync.flushed().finally(() => shelf.close());
    },
  };
}
function sourceOf(b: BeyondPlan, program: Program): Source {
  const n = program.days.filter((d) => d.kind === 'session').length,
    at = when(b.at);
  const days = {
    ar:
      n === 1
        ? 'يوم واحد'
        : n === 2
          ? 'يومين'
          : `${n} ${n <= 10 ? 'أيام' : 'يوم'}`,
    en: `${n} ${n === 1 ? 'day' : 'days'}`,
  };
  return b.kind === 'template'
    ? {
        id: b.id,
        kind: 'template',
        name: b.name,
        whose: { ar: 'قالب المساحة', en: 'Workspace template' },
        when: days,
        program,
      }
    : /* A plan nobody named is called by whose it is. */
      {
        id: b.id,
        kind: 'other',
        name: b.name.ar
          ? b.name
          : { ar: `خطة ${b.whose}`, en: `${b.whose}'s plan` },
        whose: b.name.ar
          ? { ar: `${b.whose}، ${days.ar}`, en: `${b.whose}, ${days.en}` }
          : days,
        when: { ar: `منشورة ${at.ar}`, en: `published ${at.en}` },
        program,
        named: Boolean(b.name.ar),
      };
}
