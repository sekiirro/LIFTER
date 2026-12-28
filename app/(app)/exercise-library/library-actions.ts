'use server';

import type {
  Catalogue,
  Exercise,
  Prescription,
} from '../../../lib/exercise-catalog/types';
import { requireActor } from '../../../lib/auth/actor';
import { authorize } from '../../../lib/auth/authorize';
import { isUuidV4 } from '../../../lib/catalog/uuid';
import {
  ask,
  readShelf,
  readable,
  type Answer,
  type Refusal,
} from '../../../lib/exercise-library/server';
import {
  patchOf,
  requestOf,
  type Loaded,
  type ShelfRow,
} from '../../../lib/exercise-library/shelf';
import {
  settled,
  type Change,
} from '../../../components/exercise-library/xlb/model';
import type {
  Answer as Reply,
  Own,
  Seen,
  WorkspaceVideo,
} from '../../../components/exercise-library/xlb/port';

/**
 * The Exercise Library's server side. Every write is decided again by the database: who the person is, which workspace,
 * and whether somebody else was first. Nothing here is trusted because the page sent it.
 */
type Where = string | null;
/** Records as they are now, and the workspace's own values on them. */
export type Now = {
  records: Exercise[];
  own: Record<string, Own>;
  meta: Loaded['meta'];
  movements: Catalogue['movements'];
};
type Fail =
  | {
      status: 'conflict';
      id: string;
      theirs: Exercise | null;
      own: Own | null;
      meta: Loaded['meta'];
    }
  | { status: 'taken'; twin: Exercise | null; meta: Loaded['meta'] }
  | { status: 'not_permitted' | 'invalid' | 'unavailable' };

const NO = { status: 'not_permitted' } as const;
const BAD = { status: 'invalid' } as const;
const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const placed = (where: unknown): where is Where =>
  where === null || isUuidV4(where);

async function may(where: Where) {
  const actor = await requireActor();
  return where === null
    ? actor.role === 'platform_owner'
    : authorize(actor, 'coaching_work', where);
}
/** The named records, read again. */
async function pick(where: Where, ids: readonly string[]): Promise<Now | null> {
  const all = await readShelf(where);
  if (all.status !== 'ok') return null;
  const want = new Set(ids);
  const only = <T>(o: Record<string, T>) =>
    Object.fromEntries(Object.entries(o).filter(([k]) => want.has(k)));
  return {
    records: all.data.catalogue.exercises.filter((e) => want.has(e.key)),
    own: only(all.data.own),
    meta: only(all.data.meta),
    movements: all.data.catalogue.movements,
  };
}
async function told(where: Where, r: Refusal): Promise<Fail> {
  if ((r.status !== 'conflict' && r.status !== 'taken') || !r.id)
    return r.status === 'conflict' || r.status === 'taken'
      ? { status: 'unavailable' }
      : { status: r.status };
  const now = await pick(where, [r.id]);
  if (r.status === 'taken')
    return {
      status: 'taken',
      twin: now?.records[0] ?? null,
      meta: now?.meta ?? {},
    };
  return {
    status: 'conflict',
    id: r.id,
    theirs: now?.records[0] ?? null,
    own: now?.own[r.id] ?? null,
    meta: now?.meta ?? {},
  };
}
/** The rows a write answers with, as the page reads them. */
const seenAs = (rows: ShelfRow[]): Pick<Loaded, 'catalogue' | 'meta'> =>
  readable({
    exercises: rows.filter((r) => !r.draft),
    drafts: rows.filter((r) => r.draft),
    movements: [],
  });

export async function loadLibraryAction(where: Where): Promise<Answer<Loaded>> {
  if (!placed(where)) return BAD;
  return (await may(where)) ? readShelf(where) : NO;
}

export type SaveInput = {
  where: Where;
  key: string;
  force: boolean;
  changes: {
    id: string;
    version: number;
    /** Written over a shared record, for this workspace only. */ over: boolean;
    change: Change;
    now: Exercise;
  }[];
};
export async function saveLibraryAction(
  input: SaveInput,
): Promise<
  { status: 'ok'; versions: Record<string, number>; now: Now | null } | Fail
> {
  if (
    !isRecord(input) ||
    !placed(input.where) ||
    !isUuidV4(input.key) ||
    !Array.isArray(input.changes) ||
    !input.changes.length ||
    input.changes.length > 2000
  )
    return BAD;
  if (
    !input.changes.every(
      (c) =>
        isRecord(c) &&
        isUuidV4(c.id) &&
        Number.isInteger(c.version) &&
        isRecord(c.change) &&
        isRecord(c.now) &&
        isRecord(c.now.defaults) &&
        Array.isArray((c.now.defaults as Prescription).rir),
    )
  )
    return BAD;
  if (!(await may(input.where))) return NO;
  const r = await ask<{ versions: Record<string, number> }>(
    'exercise_library_save',
    {
      p_workspace_id: input.where,
      p_operation_key: input.key,
      p_force: input.force === true,
      p_changes: input.changes.map((c) => ({
        id: c.id,
        version: c.version,
        patch: patchOf(c.change, c.now, c.over),
      })),
    },
  );
  if (r.status !== 'ok') return told(input.where, r);
  // Written over somebody else's save: what they changed is shown too.
  return {
    status: 'ok',
    versions: r.data.versions,
    now: input.force
      ? await pick(
          input.where,
          input.changes.map((c) => c.id),
        )
      : null,
  };
}

export async function createExerciseAction(input: {
  where: Where;
  key: string;
  exercise: Exercise;
  movement: { code: string; en: string; ar: string } | null;
}): Promise<{ status: 'ok'; record: Exercise; meta: Loaded['meta'] } | Fail> {
  if (
    !isRecord(input) ||
    !placed(input.where) ||
    !isUuidV4(input.key) ||
    !isRecord(input.exercise) ||
    !isRecord(input.exercise.defaults) ||
    !Array.isArray((input.exercise.defaults as Prescription).rir) ||
    typeof input.exercise.movement !== 'string'
  )
    return BAD;
  if (!(await may(input.where))) return NO;
  const r = await ask<{ records: ShelfRow[] }>('exercise_library_create', {
    p_workspace_id: input.where,
    p_operation_key: input.key,
    p_request: requestOf(input.exercise),
    p_movement: input.movement,
  });
  if (r.status !== 'ok') return told(input.where, r);
  const { catalogue, meta } = seenAs(r.data.records);
  // The first of its movement: the page has just been told the movement's name, this small read was not.
  return {
    status: 'ok',
    record: { ...catalogue.exercises[0]!, movement: input.exercise.movement },
    meta,
  };
}

type Stepped =
  | {
      status: 'ok';
      step: string | null;
      records: Exercise[];
      meta: Loaded['meta'];
    }
  | Fail;
type Moved = { step?: string; records: ShelfRow[] };
/** The records after a step, in full: names of new movements included. */
async function stepped(where: Where, r: Answer<Moved>): Promise<Stepped> {
  if (r.status !== 'ok') return told(where, r);
  const now = await pick(
    where,
    r.data.records.map((x) => x.id),
  );
  const { catalogue, meta } = seenAs(r.data.records);
  return {
    status: 'ok',
    step: r.data.step ?? null,
    records: catalogue.exercises.map(
      (e) => now?.records.find((x) => x.key === e.key) ?? e,
    ),
    meta: { ...meta, ...now?.meta },
  };
}

export async function answerQuestionAction(input: {
  id: string;
  revision: number;
  key: string;
  answer: Reply;
}): Promise<Stepped> {
  if (
    !isRecord(input) ||
    !isUuidV4(input.id) ||
    !Number.isInteger(input.revision) ||
    !isUuidV4(input.key) ||
    !isRecord(input.answer)
  )
    return BAD;
  if (!(await may(null))) return NO;
  const { answer } = input;
  if (answer.kind === 'same') {
    if (!isUuidV4(answer.into)) return BAD;
    return stepped(
      null,
      await ask<Moved>('exercise_library_same', {
        p_source_id: input.id,
        p_revision: input.revision,
        p_target_id: answer.into,
        p_operation_key: input.key,
      }),
    );
  }
  if (answer.kind === 'wait') return BAD;
  const all = await readShelf(null);
  if (all.status !== 'ok') return told(null, all);
  const draft = all.data.catalogue.exercises.find(
    (e) => e.key === input.id && all.data.meta[e.key]?.draft,
  );
  if (!draft) return told(null, { status: 'conflict', id: input.id });
  const next = settled(draft, answer, all.data.catalogue.exercises);
  return stepped(
    null,
    await ask<Moved>('exercise_library_answer', {
      p_draft_id: input.id,
      p_revision: input.revision,
      p_operation_key: input.key,
      p_payload: requestOf(next),
      p_questions: next.ask,
    }),
  );
}

export async function setExerciseStateAction(input: {
  where: Where;
  id: string;
  active: boolean;
  key: string;
}): Promise<Stepped> {
  if (
    !isRecord(input) ||
    !placed(input.where) ||
    !isUuidV4(input.id) ||
    typeof input.active !== 'boolean' ||
    !isUuidV4(input.key)
  )
    return BAD;
  if (!(await may(input.where))) return NO;
  return stepped(
    input.where,
    await ask<Moved>('exercise_library_state', {
      p_workspace_id: input.where,
      p_id: input.id,
      p_active: input.active,
      p_operation_key: input.key,
    }),
  );
}

export async function undoStepAction(input: {
  where: Where;
  step: string;
}): Promise<Stepped> {
  if (!isRecord(input) || !placed(input.where) || !isUuidV4(input.step))
    return BAD;
  if (!(await may(input.where))) return NO;
  return stepped(
    input.where,
    await ask<Moved>('exercise_library_undo', { p_step: input.step }),
  );
}

/** One exercise in every workspace: whose video is its own. The database answers the Platform Owner only. */
export async function exerciseVideosAction(
  id: string,
): Promise<Answer<WorkspaceVideo[]>> {
  if (!isUuidV4(id)) return BAD;
  if (!(await may(null))) return NO;
  return ask<WorkspaceVideo[]>('exercise_library_videos', {
    p_exercise_id: id,
  });
}

const NOTHING = { rows: [] as Seen[], chosen: null, evidence: null };
/** Where the owner's own programs use it. Those are private: nobody else is answered, and the file never reaches a browser. */
export async function seenInProgramsAction(id: string): Promise<{
  rows: Seen[];
  chosen: [string, string, number] | null;
  evidence: { note: string; url: string | null } | null;
}> {
  if (!isUuidV4(id) || !(await may(null))) return NOTHING;
  const all = (await import('../../../lib/exercise-catalog/private/seen.json'))
    .default as unknown as Record<
    string,
    {
      seen: Seen[];
      chosen: [string, string, number] | null;
      evidence: { note: string; url: string | null } | null;
    }
  >;
  const o = Object.hasOwn(all, id) ? all[id]! : null;
  return o ? { rows: o.seen, chosen: o.chosen, evidence: o.evidence } : NOTHING;
}
