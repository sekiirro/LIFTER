/** Answers the page from the database, through its server actions. */
import {
  answerQuestionAction,
  createExerciseAction,
  exerciseVideosAction,
  loadLibraryAction,
  saveLibraryAction,
  seenInProgramsAction,
  setExerciseStateAction,
  undoStepAction,
} from '../../../app/(app)/exercise-library/library-actions';
import type { Loaded } from '../../../lib/exercise-library/shelf';
import type { LibraryPort, SaveResult, Scope } from '../xlb/port';

const offline = { ok: false, why: 'offline' } as const;
/** Readings a page was drawn from. The browser's Back draws the same one again, and by then it is old. */
const used = new Set<string>();

export function livePort({
  scope,
  owns,
  first,
}: {
  scope: Scope;
  owns: boolean;
  /** What the server read while it drew the page. */ first: Loaded | null;
}): LibraryPort {
  const where = scope.kind === 'workspace' ? scope.id : null;
  let ready = first;
  let meta: Loaded['meta'] = { ...first?.meta };
  /** The last step of each record, so it can be taken back. */
  const steps = new Map<string, string>();
  /* An answer that was lost on the way is asked for again under the same key: the database then answers instead of writing twice. */
  const keys = new Map<string, string>();
  const keyed = async <T extends { status: string }>(
    what: unknown,
    run: (key: string) => Promise<T>,
  ): Promise<T> => {
    const id = JSON.stringify(what);
    const key = keys.get(id) ?? crypto.randomUUID();
    keys.set(id, key);
    const r = await run(key);
    if (r.status !== 'unavailable') keys.delete(id);
    return r;
  };
  const tries = new Map<
    string,
    Parameters<LibraryPort['create']> extends [infer E, (infer M)?]
      ? { exercise: E; movement: NonNullable<M> | null }
      : never
  >();
  const learn = (more: Loaded['meta']) => void (meta = { ...meta, ...more });
  type Stepped = Awaited<ReturnType<typeof undoStepAction>>;
  const moved = (id: string, r: Stepped): SaveResult => {
    if (r.status !== 'ok') return offline;
    learn(r.meta);
    if (r.step) steps.set(id, r.step);
    else steps.delete(id);
    return { ok: true, records: r.records };
  };
  const revision = (id: string) => meta[id]?.revision ?? 0;

  return {
    scope,
    owns,
    async load() {
      if (ready) {
        const got = ready;
        ready = null;
        if (!got.read || !used.has(got.read)) {
          if (got.read) used.add(got.read);
          return got;
        }
      }
      const r = await loadLibraryAction(where);
      if (r.status !== 'ok') return null;
      meta = { ...r.data.meta };
      steps.clear();
      return r.data;
    },
    async save(changes, force = false) {
      const over = (e: { workspace: string | null }) =>
        where !== null && !e.workspace;
      const body = changes.map((c) => ({
        id: c.exercise.id,
        version: over(c.exercise)
          ? (meta[c.exercise.id]?.own ?? 0)
          : c.exercise.version,
        over: over(c.exercise),
        change: c.change,
        now: c.now,
      }));
      const r = await keyed(['save', body, force], (key) =>
        saveLibraryAction({ where, key, force, changes: body }),
      );
      if (r.status === 'conflict') {
        learn(r.meta);
        const mine = changes.find((c) => c.exercise.id === r.id);
        if (!mine) return offline;
        // No longer on this shelf: somebody archived it.
        return {
          ok: false,
          why: 'conflict',
          key: mine.exercise.key,
          theirs: r.theirs ?? { ...mine.exercise, state: 'archived' },
          own: r.own,
        };
      }
      if (r.status !== 'ok') return offline;
      for (const c of body)
        if (c.over)
          learn({
            [c.id]: {
              ...(meta[c.id] ?? { revision: 0, draft: false }),
              own: r.versions[c.id]!,
            },
          });
      const shared = Object.fromEntries(
        body.flatMap((c) => (c.over ? [] : [[c.id, r.versions[c.id]!]])),
      );
      if (!r.now) return { ok: true, versions: shared };
      learn(r.now.meta);
      return {
        ok: true,
        versions: shared,
        records: r.now.records,
        own: where
          ? Object.fromEntries(
              body.flatMap((c) =>
                c.over ? [[c.id, r.now!.own[c.id] ?? null]] : [],
              ),
            )
          : undefined,
      };
    },
    async videosOf(key) {
      const r = await exerciseVideosAction(key);
      return r.status === 'ok' ? r.data : null;
    },
    /* The same save the workspace's own page makes, so there is one video of its own and the last one saved is it. */
    async saveVideo(e, at, video) {
      const changes = [
        {
          id: e.id,
          version: at.version,
          over: true,
          change: { video },
          now: { ...e, video },
        },
      ];
      const r = await keyed(['video', at.id, changes], (key) =>
        saveLibraryAction({ where: at.id, key, force: false, changes }),
      );
      return r.status === 'ok' || r.status === 'conflict'
        ? r.status
        : 'offline';
    },
    async create(exercise, movement) {
      // The page gives every attempt new ids of its own. They are not part of the question, so the first ones stay.
      const what = [
        'create',
        {
          ...exercise,
          id: '',
          key: '',
          movement: movement ? '' : exercise.movement,
        },
        movement && [movement.en, movement.ar],
      ];
      const asked = tries.get(JSON.stringify(what)) ?? {
        exercise,
        movement: movement ?? null,
      };
      tries.set(JSON.stringify(what), asked);
      const r = await keyed(what, (key) =>
        createExerciseAction({ where, key, ...asked }),
      );
      if (r.status !== 'unavailable') tries.delete(JSON.stringify(what));
      if (r.status === 'taken' && r.twin)
        return (learn(r.meta), { ok: false, why: 'taken', twin: r.twin });
      if (r.status !== 'ok') return offline;
      learn(r.meta);
      return { ok: true, records: [r.record] };
    },
    async settle(key, answer) {
      if (answer.kind === 'wait') return { ok: true };
      return moved(
        key,
        await keyed(['answer', key, revision(key), answer], (k) =>
          answerQuestionAction({
            id: key,
            revision: revision(key),
            key: k,
            answer,
          }),
        ),
      );
    },
    async restore(before) {
      const id = before[0]?.key;
      const step = id && steps.get(id);
      return step ? moved(id, await undoStepAction({ where, step })) : offline;
    },
    async setState(key, state) {
      const active = state === 'active';
      return moved(
        key,
        await keyed(['state', key, revision(key), active], (k) =>
          setExerciseStateAction({ where, id: key, active, key: k }),
        ),
      );
    },
    async seen(key) {
      return seenInProgramsAction(key);
    },
  };
}
