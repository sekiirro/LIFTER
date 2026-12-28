/* What the Exercise Lab opens with. Every read runs as the signed-in person, so the database's own rules decide what
   comes back. */
import 'server-only';
import { getActor } from '../../../lib/auth/actor';
import { authorize } from '../../../lib/auth/authorize';
import masterIntake from '../../../lib/forms/master-intake-definition.json';
import type { createSessionClient } from '../../../lib/supabase/server';
import { own, type Own } from '../../../lib/workout-lab/account';
import { readIntake, type IntakeFacts } from '../../../lib/workout-lab/intake';
import {
  parseWorkoutDocumentV1,
  type WorkoutDocumentV1,
  type WorkoutExerciseReference,
} from '../../../lib/workout-planner/document';
import { REGIONS, type Region } from '../../../lib/exercise-catalog/types';
import type { TemplateRecord } from '../../workout-templates/model';
import type { StoredExercise } from '../data/library';

type Session = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;
type Row = Record<string, unknown>;

export type LivePlan = {
  id: string;
  name: string;
  position: number | null;
  archived: boolean;
  editedAt: string;
  version: number;
  document: WorkoutDocumentV1;
  /** The newest first. */
  revisions: {
    id: string;
    number: number;
    at: string;
    name: string;
    document: WorkoutDocumentV1;
  }[];
};
export type LiveData = {
  library: StoredExercise[];
  plans: LivePlan[];
  /** null: this person may not read answers, or they could not be read. */
  facts: IntakeFacts | null;
  /** The coach's own keys, numbers and likes. Version 0: nothing kept yet. null: they could not be read. */
  own: { version: number; own: Own } | null;
};

export const parsed = (content: unknown): WorkoutDocumentV1 | null => {
  try {
    return parseWorkoutDocumentV1(content);
  } catch {
    return null;
  }
};
export const rows = (data: unknown) =>
  Array.isArray(data) ? (data as Row[]) : [];
const KEPT_VERSIONS = 12;

/** A shared exercise names its alternatives by id, a workspace's own says which library each one is from. */
const alternativesOf = (v: unknown): string[] =>
  rows(v).flatMap((a: unknown) => {
    const o = (typeof a === 'object' && a ? a : {}) as Row;
    const id =
      typeof a === 'string'
        ? a
        : (o.global_exercise_id ?? o.workspace_exercise_id);
    return typeof id === 'string' ? [id] : [];
  });

export function storedExercise(x: Row): StoredExercise | null {
  if (typeof x.id !== 'string' || typeof x.nameEn !== 'string') return null;
  const list = (v: unknown) =>
    Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : [];
  const reps = x.reps as { min?: unknown; max?: unknown } | number | null;
  return {
    id: x.id,
    scope: x.scope === 'workspace' ? 'workspace' : 'global',
    version: Number(x.version),
    overrideVersion: Number(x.overrideVersion ?? 0) || 0,
    en: x.nameEn,
    ar: typeof x.nameAr === 'string' && x.nameAr.trim() ? x.nameAr : null,
    primary: typeof x.primary === 'string' ? x.primary : '',
    secondary: list(x.secondary),
    equipment: list(x.equipment),
    alternatives: alternativesOf(x.alternatives),
    reps:
      typeof reps === 'number'
        ? { min: reps, max: reps }
        : reps && typeof reps.min === 'number' && typeof reps.max === 'number'
          ? { min: reps.min, max: reps.max }
          : null,
    rest: typeof x.rest === 'number' ? x.rest : null,
    rir: typeof x.rir === 'number' ? x.rir : null,
    more: beyond(x),
  };
}
/** Fields the Exercise Library adds to the same read. One that is not there was not told, which is not the same as none. */
function beyond(x: Row): StoredExercise['more'] {
  const words = (v: unknown) =>
    Array.isArray(v)
      ? v.filter((s): s is string => typeof s === 'string')
      : undefined;
  const span = (v: unknown) => {
    const r = v as { min?: unknown; max?: unknown } | null;
    return r === null
      ? null
      : typeof r?.min === 'number' && typeof r.max === 'number'
        ? { min: r.min, max: r.max }
        : undefined;
  };
  const kind = (['strength', 'stretch', 'hold'] as const).find(
    (k) => k === x.kind,
  );
  const more = {
    aliases: words(x.aliases),
    traits: words(x.traits),
    movement: typeof x.movement === 'string' ? x.movement : undefined,
    region: (REGIONS as readonly unknown[]).includes(x.region)
      ? (x.region as Region)
      : x.region === null
        ? null
        : undefined,
    perSide: typeof x.perSide === 'boolean' ? x.perSide : undefined,
    kind,
    sets:
      typeof x.sets === 'number' ? x.sets : x.sets === null ? null : undefined,
    seconds: 'seconds' in x ? span(x.seconds) : undefined,
    rir: Array.isArray(x.rirBySet)
      ? x.rirBySet.filter((n): n is number => typeof n === 'number')
      : undefined,
  };
  return Object.values(more).some((v) => v !== undefined) ? more : undefined;
}
/** Exercises a plan still uses after they left the library, or were joined with another. */
async function gone(
  session: Session,
  workspaceId: string,
  refs: ReadonlyMap<string, WorkoutExerciseReference>,
): Promise<StoredExercise[]> {
  const read = [...refs]
    .slice(0, 60)
    .map(async ([id, ref]): Promise<StoredExercise | null> => {
      const own = ref.source === 'workspace_private';
      const { data, error } = own
        ? await session.rpc('catalog_workspace_exercise_detail', {
            p_workspace_id: workspaceId,
            p_exercise_id: id,
          })
        : await session.rpc('catalog_exercise_detail', {
            p_exercise_id: id,
            p_workspace_id: workspaceId,
          });
      const row = rows(Array.isArray(data) ? data : data ? [data] : [])[0],
        payload = (row?.payload ?? null) as Row | null;
      if (error || !payload) return null;
      const x = storedExercise({
        id,
        scope: own ? 'workspace' : 'global',
        version: ref.version,
        overrideVersion: 0,
        nameEn: payload.name_en,
        nameAr: payload.name_ar,
        primary: payload.primary_muscle_code,
        secondary: payload.secondary_muscle_codes,
        equipment: payload.equipment_codes,
      });
      return x && { ...x, gone: true };
    });
  return (await Promise.all(read)).filter(
    (x): x is StoredExercise => x !== null,
  );
}

/** What the plans use and the library does not have. */
function strangersIn(
  library: readonly StoredExercise[],
  documents: readonly WorkoutDocumentV1[],
) {
  const have = new Set(library.map((x) => x.id)),
    missing = new Map<string, WorkoutExerciseReference>();
  for (const item of documents.flatMap((d) => d.days.flatMap((x) => x.items)))
    for (const ref of [
      item.exercise,
      ...(item.alternatives as unknown[]),
    ] as WorkoutExerciseReference[])
      if (!have.has(ref.identity_id)) missing.set(ref.identity_id, ref);
  return missing;
}

async function facts(
  session: Session,
  workspaceId: string,
  clientId: string,
): Promise<IntakeFacts | null> {
  const actor = await getActor();
  if (!actor || !authorize(actor, 'read_form_answers', workspaceId))
    return null;
  /* One recorded read of the newest form, the same one the Nutrition Lab uses. */
  const { data, error } = await session.rpc('read_client_nutrition_profile', {
    p_workspace_id: workspaceId,
    p_client_id: clientId,
  });
  if (error) return null;
  const d = (data ?? {}) as Row;
  return readIntake(
    d.answers,
    d.versionSnapshot,
    masterIntake.questions,
    typeof d.submittedAt === 'string' ? d.submittedAt : null,
  );
}

/** One row, for the person and not for a workspace; the database gives nobody another one's. */
async function ownThings(session: Session): Promise<LiveData['own']> {
  const { data, error } = await session
    .from('coach_workout_lab_settings')
    .select('settings,version')
    .maybeSingle();
  return error
    ? null
    : { version: Number(data?.version) || 0, own: own(data?.settings) };
}

export async function readWorkoutLab(
  session: Session,
  target: { workspaceId: string; clientId: string },
): Promise<LiveData | null> {
  const { workspaceId, clientId } = target;
  const [roots, index, said, mine] = await Promise.all([
    session
      .from('plan_roots')
      .select('id,created_at')
      .eq('workspace_id', workspaceId)
      .eq('client_id', clientId)
      .eq('plan_kind', 'workout')
      .is('discarded_at', null)
      .order('created_at', { ascending: false })
      .order('id')
      .limit(50),
    session.rpc('workspace_exercise_index', { p_workspace_id: workspaceId }),
    facts(session, workspaceId, clientId).catch(() => null),
    ownThings(session).catch(() => null),
  ]);
  if (roots.error || !roots.data || index.error) return null;
  const ids = roots.data.map((r) => r.id as string);
  const of = (table: string, columns: string) =>
    session
      .from(table)
      .select(columns)
      .eq('workspace_id', workspaceId)
      .in('plan_id', ids);
  const [drafts, revisions, labels] = ids.length
    ? await Promise.all([
        of('plan_drafts', 'plan_id,content,draft_version,updated_at'),
        of(
          'plan_revisions',
          'id,plan_id,revision_number,published_at,title,content',
        )
          .order('revision_number', { ascending: false })
          .limit(200),
        of(
          'workout_plan_labels',
          'plan_id,title,position,archived_at,removed_at',
        ),
      ])
    : [
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
      ];
  if (drafts.error || revisions.error || labels.error) return null;
  const library = rows(index.data)
    .map(storedExercise)
    .filter((x): x is StoredExercise => x !== null);
  const plans = roots.data.flatMap((root): LivePlan[] => {
    const draft = rows(drafts.data).find((r) => r.plan_id === root.id),
      label = rows(labels.data).find((r) => r.plan_id === root.id);
    const document = draft && parsed(draft.content);
    /* A draft that cannot be read is left out, never shown empty and written over. */
    if (!draft || !document || label?.removed_at) return [];
    return [
      {
        id: root.id as string,
        name: String(label?.title ?? ''),
        position: typeof label?.position === 'number' ? label.position : null,
        archived: Boolean(label?.archived_at),
        editedAt: String(draft.updated_at),
        version: Number(draft.draft_version),
        document,
        revisions: rows(revisions.data)
          .filter((r) => r.plan_id === root.id)
          .slice(0, KEPT_VERSIONS)
          .flatMap((r) => {
            const content = parsed(r.content);
            return content
              ? [
                  {
                    id: String(r.id),
                    number: Number(r.revision_number),
                    at: String(r.published_at),
                    name: String(r.title ?? ''),
                    document: content,
                  },
                ]
              : [];
          }),
      },
    ];
  });
  const missing = strangersIn(
    library,
    plans.flatMap((p) => [p.document, ...p.revisions.map((r) => r.document)]),
  );
  return {
    library: [
      ...library,
      ...(missing.size ? await gone(session, workspaceId, missing) : []),
    ],
    plans,
    facts: said,
    own: mine,
  };
}

/** The workspace's library, with whatever these documents still use after it left. null: it could not be read. */
export async function readLibrary(
  session: Session,
  workspaceId: string,
  documents: readonly WorkoutDocumentV1[],
): Promise<StoredExercise[] | null> {
  const index = await session.rpc('workspace_exercise_index', {
    p_workspace_id: workspaceId,
  });
  if (index.error) return null;
  const library = rows(index.data)
    .map(storedExercise)
    .filter((x): x is StoredExercise => x !== null);
  const missing = strangersIn(library, documents);
  return [
    ...library,
    ...(missing.size ? await gone(session, workspaceId, missing) : []),
  ];
}

export type TemplateData = {
  library: StoredExercise[];
  /** null: a new one. */
  open: {
    id: string;
    name: string;
    version: number;
    document: WorkoutDocumentV1;
    /** The newest first, and the open one is the first of them. */
    versions: LivePlan['revisions'];
  } | null;
  others: {
    id: string;
    name: string;
    version: number;
    at: string;
    document: WorkoutDocumentV1;
  }[];
  own: LiveData['own'];
};
/** One template with its saved versions, and the others to start from. `id` null opens a new one. */
export async function readWorkoutLabTemplate(
  session: Session,
  workspaceId: string,
  id: string | null,
  saved: readonly TemplateRecord[],
): Promise<TemplateData | null> {
  const [index, versions, mine] = await Promise.all([
    session.rpc('workspace_exercise_index', { p_workspace_id: workspaceId }),
    id
      ? session
          .from('workout_workspace_template_versions')
          .select('version,title,document,created_at')
          .eq('workspace_id', workspaceId)
          .eq('template_id', id)
          .order('version', { ascending: false })
          .limit(KEPT_VERSIONS)
      : null,
    ownThings(session).catch(() => null),
  ]);
  const now = saved.find((x) => x.id === id);
  if (index.error || versions?.error || (id && !now)) return null;
  const library = rows(index.data)
    .map(storedExercise)
    .filter((x): x is StoredExercise => x !== null);
  const kept = rows(versions?.data).flatMap((v) => {
    const document = parsed(v.document);
    return document
      ? [
          {
            id: `${id}:${String(v.version)}`,
            number: Number(v.version),
            at: String(v.created_at),
            name: String(v.title ?? ''),
            document,
          },
        ]
      : [];
  });
  const others = saved
    .filter((x) => x.id !== id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((x) => ({
      id: x.id,
      name: x.title,
      version: x.version,
      at: x.updatedAt,
      document: x.document,
    }));
  const missing = strangersIn(
    library,
    [now, ...kept, ...others].flatMap((x) => (x ? [x.document] : [])),
  );
  return {
    library: [
      ...library,
      ...(missing.size ? await gone(session, workspaceId, missing) : []),
    ],
    open: now
      ? {
          id: now.id,
          name: now.title,
          version: now.version,
          document: now.document,
          versions: kept,
        }
      : null,
    others,
    own: mine,
  };
}
